import {
  type CoreArgs,
  type CoreCommandName,
  type CoreError,
  type CoreResult,
  decodeFrame,
  type Frame,
  type FromCore,
  type ToCore,
} from '@livebench/protocol';
import { Observable } from '@livebench/ui';

/** A command the core could not carry out, with the parts and nets that caused it. */
export class CoreCommandError extends Error {
  override name = 'CoreCommandError';
  readonly info: CoreError;

  constructor(info: CoreError) {
    super(info.message);
    this.info = info;
  }
}

/**
 * After this many equal frames with no command in between, everyone has seen the state, and further
 * ones would only make the screen draw the same picture again.
 */
const ENOUGH_EQUAL_FRAMES = 60;

export type CoreStatus = 'connecting' | 'ready' | 'restarting' | 'failed';

interface Pending {
  command: CoreCommandName;
  resolve(value: unknown): void;
  reject(error: Error): void;
}

/** The part of MessagePort that the client uses. */
export interface CorePort {
  postMessage(message: ToCore): void;
  onmessage: ((event: MessageEvent<FromCore>) => void) | null;
  close(): void;
}

/** The renderer's side of the connection to the simulation and audio process. */
export class CoreClient {
  readonly status = new Observable<CoreStatus>('connecting');
  /** The newest frame. Animation loops should read this instead of subscribing through React. */
  readonly frame = new Observable<Frame | null>(null);

  #port: CorePort | null = null;
  #nextId = 1;
  #framePending = false;
  #lastFrame: ArrayBuffer | null = null;
  #equalFrames = 0;
  readonly #pending = new Map<number, Pending>();

  /** Called for the first connection and again after every restart of the core. */
  connect(port: CorePort): void {
    this.disconnect('restarting');
    this.#port = port;
    port.onmessage = (event) => this.#receive(event.data);
    this.status.set('ready');
  }

  disconnect(status: 'restarting' | 'failed'): void {
    this.#port?.close();
    this.#port = null;
    this.#framePending = false;
    this.#lastFrame = null;
    this.frame.set(null);
    this.status.set(status);
    const error = new CoreCommandError({
      code: 'core-stopped',
      message: 'The simulation stopped unexpectedly.',
      devices: [],
      nets: [],
    });
    for (const pending of this.#pending.values()) pending.reject(error);
    this.#pending.clear();
  }

  request<C extends CoreCommandName>(command: C, args: CoreArgs<C>): Promise<CoreResult<C>> {
    const port = this.#port;
    if (!port) {
      return Promise.reject(
        new CoreCommandError({
          code: 'core-unavailable',
          message: 'The simulation is not running yet.',
          devices: [],
          nets: [],
        }),
      );
    }
    const id = this.#nextId++;
    if (canChangeFrames(command)) this.#equalFrames = 0;
    return new Promise<CoreResult<C>>((resolve, reject) => {
      this.#pending.set(id, { command, resolve: resolve as (value: unknown) => void, reject });
      port.postMessage({ kind: 'request', id, command, args });
    });
  }

  /** Asks for the newest frame unless one is already on its way. Call once per display refresh. */
  requestFrame(): void {
    if (this.#framePending || !this.#port) return;
    this.#framePending = true;
    this.#port.postMessage({ kind: 'frame' });
  }

  #receive(message: FromCore): void {
    if (message.kind === 'frame') {
      this.#framePending = false;
      const isEqual = isSameFrame(this.#lastFrame, message.data);
      this.#equalFrames = isEqual ? this.#equalFrames + 1 : 0;
      this.#lastFrame = message.data;
      if (this.#equalFrames > ENOUGH_EQUAL_FRAMES) return;
      this.frame.set(message.data && decodeFrame(message.data));
      return;
    }
    const pending = this.#pending.get(message.id);
    if (pending && canChangeFrames(pending.command)) this.#equalFrames = 0;
    this.#pending.delete(message.id);
    if (message.kind === 'result') pending?.resolve(message.value);
    else pending?.reject(new CoreCommandError(message.error));
  }
}

/** Sound has its own status, which is asked for all the time. */
const canChangeFrames = (command: CoreCommandName): boolean => !command.startsWith('audio.');

/** Every frame has another sequence number, which is the second of its words. */
function isSameFrame(a: ArrayBuffer | null, b: ArrayBuffer | null): boolean {
  if (!a || !b) return a === b;
  if (a.byteLength !== b.byteLength) return false;
  const [one, other] = [new Uint8Array(a), new Uint8Array(b)];
  for (let index = 8; index < one.length; index++) {
    if (one[index] !== other[index]) return false;
  }
  return true;
}
