import type { CoreClient, LiveCircuit, Notice } from '@livebench/module';
import type { Direction, StepUnit } from '@livebench/protocol';
import { formatQuantity, Observable, type Readable } from '@livebench/ui';

export const SLOWEST = 1e-9;

/** 1, 2 and 5 in every decade, slowest first. */
export const SPEEDS: readonly number[] = [
  ...[-9, -8, -7, -6, -5, -4, -3, -2, -1].flatMap((decade) =>
    [1, 2, 5].map((digit) => Number(`${digit}e${decade}`)),
  ),
  1,
];

/** How much slower than reality time passes, for example '5,000× slower'. */
export function describeSpeed(speed: number): string {
  if (speed === 1) return 'real time';
  const factor = Number((1 / speed).toPrecision(2));
  const [size, name] =
    factor >= 1e9 ? [1e9, ' billion'] : factor >= 1e6 ? [1e6, ' million'] : [1, ''];
  return `${(factor / size).toLocaleString('en')}${name}× slower`;
}

export interface StepChoice {
  id: string;
  label: string;
  /** The marks of the ruler get closer when it is zoomed, so only the timeline knows that step. */
  unit: StepUnit | 'mark';
}

const durations = [1e-9, 1e-8, 1e-7, 1e-6, 1e-5, 1e-4, 1e-3, 1e-2, 1e-1];

export const stepChoices: StepChoice[] = [
  { id: 'mark', label: 'One mark', unit: 'mark' },
  { id: 'event', label: 'Next event', unit: { kind: 'event' } },
  { id: 'solver', label: 'Smallest', unit: { kind: 'solver' } },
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
  readonly #mark: Readable<number>;
  readonly #restart: () => Promise<void>;
  /** Where the last seek goes, until a frame shows that moment. */
  #heading: number | null = null;
  #seekTarget: number | null = null;
  #seeking = false;
  #held = false;
  /** How time runs, or will run once the core has carried out what was asked last. */
  #motion: Direction | null = null;
  #asked = 0;
  /** How time ran when it was grabbed. */
  #heldMotion: Direction | null = null;
  #steps = 0;

  constructor(options: {
    core: CoreClient;
    live: Readable<LiveCircuit | null>;
    /** Seconds between two marks of the timeline. */
    mark: Readable<number>;
    /** Loads the circuit again as if nothing had happened to it. */
    restart: () => Promise<void>;
    notify: (notice: Notice) => void;
  }) {
    this.#core = options.core;
    this.#live = options.live;
    this.#mark = options.mark;
    this.#restart = options.restart;
    this.#notify = options.notify;
  }

  get heading(): number | null {
    return this.#heading;
  }

  start(): void {
    const refresh = () => {
      if (this.#live.get()) this.#core.requestFrame();
      requestAnimationFrame(refresh);
    };
    requestAnimationFrame(refresh);
    this.#core.frame.subscribe(() => {
      if (!this.#seeking && !this.#held) this.#heading = null;
      // Frames made before the latest request do not know about it yet.
      if (this.#asked > 0) return;
      const frame = this.#core.frame.get();
      this.#motion = frame?.playing ? (frame.backward ? 'backward' : 'forward') : null;
    });
  }

  readonly available = (): boolean => this.#live.get() !== null;

  play(direction: Direction): void {
    this.#motion = direction;
    this.#run(this.#core.request('transport.play', { direction, speed: this.speed.get() }));
  }

  pause(): void {
    this.#motion = null;
    this.#run(this.#core.request('transport.pause', {}));
  }

  toggle(): void {
    if (this.#motion) this.pause();
    else this.play('forward');
  }

  /** Holding the key repeats this. Steps that the computer cannot keep up with are left out. */
  stepOnce(direction: Direction): void {
    if (this.#steps >= 2) return;
    this.#motion = null;
    this.#steps += 1;
    const chosen = this.step.get().unit;
    const unit: StepUnit = chosen === 'mark' ? { kind: 'mark', spacing: this.#mark.get() } : chosen;
    this.#run(
      this.#core.request('transport.step', { direction, unit }).finally(() => {
        this.#steps -= 1;
      }),
    );
  }

  /**
   * Back to 0 s with nothing charged, nothing warm and nothing broken. If time was running, it
   * runs from there.
   */
  async startOver(): Promise<void> {
    const wasRunning = this.#motion === 'forward';
    this.#motion = null;
    await this.#restart();
    if (wasRunning) this.play('forward');
  }

  /** As after a power switch: everything begins at time 0, and runs. */
  async runFromStart(): Promise<void> {
    this.#motion = null;
    await this.#restart();
    this.play('forward');
  }

  goToOldest(): void {
    this.goTo(Number.NEGATIVE_INFINITY);
  }

  goToNewest(): void {
    this.goTo(Number.POSITIVE_INFINITY);
  }

  /** Stops at a moment, or at the nearest one that is recorded. */
  goTo(time: number): void {
    const frame = this.#core.frame.get();
    if (!frame) return;
    if (this.#motion) this.pause();
    this.seek(Math.min(frame.historyEnd, Math.max(frame.historyStart, time)));
  }

  /** Time stands still while the timeline is held, and goes on afterwards as it did before. */
  grab(): void {
    this.#held = true;
    this.#heldMotion = this.#motion;
    if (this.#heldMotion) this.pause();
  }

  letGo(): void {
    const motion = this.#heldMotion;
    this.#heldMotion = null;
    this.#held = false;
    if (motion) this.play(motion);
  }

  setSpeed(speed: number): void {
    this.speed.set(Math.min(1, Math.max(SLOWEST, speed)));
    if (this.#motion) this.play(this.#motion);
  }

  /** Safe to call for every pointer movement: only the newest target is sent. */
  async seek(time: number): Promise<void> {
    this.#seekTarget = time;
    this.#heading = time;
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
    this.#asked += 1;
    request
      .catch((error) => this.#report(error))
      .finally(() => {
        this.#asked -= 1;
      });
  }

  #report(error: unknown): void {
    this.#notify({
      tone: 'problem',
      title: 'The simulation could not do that',
      detail: error instanceof Error ? error.message : String(error),
    });
  }
}
