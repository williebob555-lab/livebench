import { catalog } from '@livebench/catalog';
import { type CircuitDocument, compileNetlist, type DocumentStore } from '@livebench/document';
import { type CoreClient, CoreCommandError, type LiveCircuit } from '@livebench/module';
import type { CoreError, Netlist, NetlistDevice } from '@livebench/protocol';
import { Observable, type Readable } from '@livebench/ui';
import { replaceName } from './circuit-status.ts';

/** Keeps the core simulating the newest version of the open circuit that can be simulated. */
export class CircuitSync {
  readonly live = new Observable<LiveCircuit | null>(null);
  readonly error = new Observable<CoreError | null>(null);

  readonly #core: CoreClient;
  readonly #circuit: Readable<DocumentStore | null>;
  readonly #isSilent: (circuit: DocumentStore) => boolean;
  #store: DocumentStore | null = null;
  #stopWatching: () => void = () => {};
  #updating: Promise<void> | null = null;
  #stale = false;
  #restart = false;
  /** The circuit in the core belongs to `#store`, so its state is worth keeping. */
  #sameCircuit = false;

  /** The speakers of circuits that are silent are not heard, and the computer's stay closed. */
  constructor(
    core: CoreClient,
    circuit: Readable<DocumentStore | null>,
    isSilent: (circuit: DocumentStore) => boolean = () => false,
  ) {
    this.#core = core;
    this.#isSilent = isSilent;
    this.#circuit = circuit;
  }

  /** The running circuit, but only while it is the one that `source` has. */
  liveOf(source: Readable<DocumentStore | null>): Readable<LiveCircuit | null> {
    return {
      get: () => {
        const live = this.live.get();
        return live && live.document.id === source.get()?.get().id ? live : null;
      },
      subscribe: (listener) => {
        const stops = [this.live.subscribe(listener), source.subscribe(listener)];
        return () => {
          for (const stop of stops) stop();
        };
      },
    };
  }

  start(): void {
    this.#circuit.subscribe(() => this.#watch());
    this.#core.status.subscribe(() => {
      this.#forget();
      this.#update();
    });
    this.#watch();
  }

  /**
   * Begins again at time 0 with the circuit as it is now: nothing charged, nothing warm, nothing
   * broken. Resolves when that has happened.
   */
  restart(): Promise<void> {
    this.#restart = true;
    return this.#update();
  }

  #watch(): void {
    this.#stopWatching();
    this.#store = this.#circuit.get();
    this.#sameCircuit = false;
    // What is still shown belongs to the circuit before.
    this.#core.frame.set(null);
    this.#stopWatching = this.#store?.subscribe(() => this.#update()) ?? (() => {});
    this.#update();
  }

  #forget(): void {
    this.#sameCircuit = false;
    this.live.set(null);
  }

  /** One update runs at a time. Edits made meanwhile are combined into the next one. */
  #update(): Promise<void> {
    this.#stale = true;
    this.#updating ??= this.#run();
    return this.#updating;
  }

  async #run(): Promise<void> {
    try {
      while (this.#stale) {
        this.#stale = false;
        await this.#send();
      }
    } finally {
      this.#updating = null;
    }
  }

  async #send(): Promise<void> {
    const restart = this.#restart;
    this.#restart = false;
    if (this.#core.status.get() !== 'ready') return;
    const store = this.#store;
    const document = store?.get();
    const live = this.live.get();
    if (document && live?.document === document && !restart) return;
    if (restart) this.#sameCircuit = false;
    try {
      const compiled = document && compileNetlist(document, catalog);
      if (!document || !compiled || compiled.netlist.devices.length === 0) {
        this.#forget();
        this.error.set(null);
        await this.#core.request('circuit.unload', {});
        this.#core.frame.set(null);
        return;
      }

      if (store && this.#isSilent(store)) compiled.netlist = silenced(compiled.netlist);

      const changes =
        this.#sameCircuit && live ? changedParams(live.compiled.netlist, compiled.netlist) : null;
      let readings = live?.readings ?? [];
      if (changes) {
        for (const change of changes) await this.#core.request('circuit.setParam', change);
      } else {
        const loaded = await this.#core.request('circuit.load', {
          netlist: compiled.netlist,
          keepState: this.#sameCircuit,
        });
        readings = loaded.deviceReadings;
      }
      // Another file may have been opened while waiting. Then this result is about the old one.
      if (store !== this.#store) return;
      this.#sameCircuit = true;
      this.error.set(null);
      this.live.set({ document, compiled, readings });
    } catch (error) {
      if (!(error instanceof CoreCommandError)) throw error;
      if (store === this.#store) this.error.set(withNames(error.info, document));
    }
  }
}

const SOUND_OUTPUTS = ['speaker', 'audio_output'];

function silenced(netlist: Netlist): Netlist {
  const devices = netlist.devices.map((device) =>
    SOUND_OUTPUTS.includes(device.model)
      ? { ...device, sound: { kind: 'output', side: 'both', muted: true } as const }
      : device,
  );
  return { ...netlist, devices };
}

/** The core calls parts by their ids. People know them by name. */
export function withNames(error: CoreError, document: CircuitDocument | undefined): CoreError {
  let { message } = error;
  for (const device of error.devices) {
    const name = document?.parts[device.split(':')[0] ?? device]?.name;
    if (name) message = replaceName(message, device, name);
  }
  return { ...error, message };
}

export interface ParamChange {
  device: string;
  param: string;
  value: number | string | boolean;
}

/** The parameters that differ, or null if the circuits differ in more than parameter values. */
export function changedParams(before: Netlist, after: Netlist): ParamChange[] | null {
  if (before.devices.length !== after.devices.length) return null;
  const changes: ParamChange[] = [];
  for (const [index, device] of after.devices.entries()) {
    const old = before.devices[index];
    if (!old || !sameStructure(old, device)) return null;
    for (const [param, value] of Object.entries(device.params)) {
      if (old.params[param] !== value) changes.push({ device: device.id, param, value });
    }
  }
  return changes;
}

function sameStructure(a: NetlistDevice, b: NetlistDevice): boolean {
  return (
    a.id === b.id &&
    a.model === b.model &&
    a.preset === b.preset &&
    JSON.stringify(a.sound) === JSON.stringify(b.sound) &&
    a.nets.length === b.nets.length &&
    a.nets.every((net, index) => net === b.nets[index]) &&
    // A value that was removed falls back to the preset or default, which needs a reload.
    Object.keys(a.params).every((param) => param in b.params)
  );
}
