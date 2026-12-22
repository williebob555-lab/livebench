import type { CoreClient, LiveCircuit, Notice } from '@livebench/module';
import type { Direction, StepUnit } from '@livebench/protocol';
import { formatQuantity, Observable, type Readable } from '@livebench/ui';

export const SLOWEST = 1e-9;

export interface StepChoice {
  id: string;
  label: string;
  unit: StepUnit;
}

const durations = [1e-9, 1e-8, 1e-7, 1e-6, 1e-5, 1e-4, 1e-3, 1e-2, 1e-1];

export const stepChoices: StepChoice[] = [
  { id: 'solver', label: 'One solver step', unit: { kind: 'solver' } },
  { id: 'event', label: 'Next event', unit: { kind: 'event' } },
  ...durations.map((seconds) => ({
    id: String(seconds),
    label: formatQuantity(seconds, 's'),
    unit: { kind: 'duration' as const, seconds },
  })),
];

/** The controls of time: play, reverse, pause, step, speed and seeking through history. */
export class Transport {
  /** Simulated seconds per real second. */
  readonly speed = new Observable(1);
  readonly step = new Observable<StepChoice>(stepChoices[0] as StepChoice);

  readonly #core: CoreClient;
  readonly #live: Readable<LiveCircuit | null>;
  readonly #notify: (notice: Notice) => void;
  #seekTarget: number | null = null;
  #seeking = false;

  constructor(
    core: CoreClient,
    live: Readable<LiveCircuit | null>,
    notify: (notice: Notice) => void,
  ) {
    this.#core = core;
    this.#live = live;
    this.#notify = notify;
  }

  start(): void {
    const refresh = () => {
      if (this.#live.get()) this.#core.requestFrame();
      requestAnimationFrame(refresh);
    };
    requestAnimationFrame(refresh);
  }

  readonly available = (): boolean => this.#live.get() !== null;

  play(direction: Direction): void {
    this.#run(this.#core.request('transport.play', { direction, speed: this.speed.get() }));
  }

  pause(): void {
    this.#run(this.#core.request('transport.pause', {}));
  }

  toggle(): void {
    if (this.#core.frame.get()?.playing) this.pause();
    else this.play('forward');
  }

  stepOnce(direction: Direction): void {
    this.#run(this.#core.request('transport.step', { direction, unit: this.step.get().unit }));
  }

  setSpeed(speed: number): void {
    this.speed.set(Math.min(1, Math.max(SLOWEST, speed)));
    const frame = this.#core.frame.get();
    if (frame?.playing) this.play(frame.backward ? 'backward' : 'forward');
  }

  /** Safe to call for every pointer movement: only the newest target is sent. */
  async seek(time: number): Promise<void> {
    this.#seekTarget = time;
    if (this.#seeking) return;
    this.#seeking = true;
    try {
      while (this.#seekTarget !== null) {
        const target = this.#seekTarget;
        this.#seekTarget = null;
        await this.#core.request('transport.seek', { time: target });
      }
    } catch (error) {
      this.#report(error);
    } finally {
      this.#seeking = false;
    }
  }

  #run(request: Promise<unknown>): void {
    request.catch((error) => this.#report(error));
  }

  #report(error: unknown): void {
    this.#notify({
      tone: 'problem',
      title: 'The simulation could not do that',
      detail: error instanceof Error ? error.message : String(error),
    });
  }
}
