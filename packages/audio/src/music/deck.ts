import type { Track } from './library.ts';

const STEPS = 64;

/** One track that is playing. Its loudness only ever changes gradually. */
export class Deck {
  readonly track: Track;
  readonly #element: HTMLAudioElement;
  readonly #gain: GainNode;
  readonly #context: AudioContext;
  #ending: ReturnType<typeof setTimeout> | undefined;
  #closed = false;

  /** `overlap` is how long before its end a track calls `onEnd`, in seconds. */
  constructor(
    context: AudioContext,
    output: AudioNode,
    track: Track,
    from: number,
    { overlap, onEnd, onError }: { overlap: number; onEnd(): void; onError(): void },
  ) {
    this.track = track;
    this.#context = context;
    const element = new Audio();
    this.#element = element;
    element.crossOrigin = 'anonymous';
    element.src = track.url;
    this.#gain = new GainNode(context, { gain: 0 });
    context.createMediaElementSource(element).connect(this.#gain).connect(output);

    let told = false;
    const end = () => {
      if (told || this.#closed) return;
      told = true;
      onEnd();
    };
    element.addEventListener('timeupdate', () => {
      const { currentTime, duration } = element;
      // Short tracks overlap less, so that most of them is heard alone.
      if (duration - currentTime < Math.min(overlap, duration / 4)) end();
    });
    element.addEventListener('ended', end);
    element.addEventListener('error', () => {
      if (!this.#closed) onError();
    });
    if (from > 0) element.currentTime = from;
  }

  get position(): number {
    return this.#element.currentTime;
  }

  async play(fade: number): Promise<void> {
    try {
      await this.#element.play();
    } catch {
      // Closed while it was loading, or damaged. The second is reported by the element.
      return;
    }
    if (!this.#closed) this.#glide(1, fade);
  }

  /** Fades out, then lets go of the file. */
  close(fade: number, done: () => void): void {
    if (this.#closed) return;
    this.#closed = true;
    this.#glide(0, fade);
    this.#ending = setTimeout(
      () => {
        clearTimeout(this.#ending);
        this.#element.pause();
        this.#element.removeAttribute('src');
        this.#element.load();
        this.#gain.disconnect();
        done();
      },
      fade * 1000 + 50,
    );
  }

  /** Two tracks that cross like this are together as loud as one. */
  #glide(target: number, seconds: number): void {
    const { gain } = this.#gain;
    const now = this.#context.currentTime;
    const start = gain.value;
    const curve = Float32Array.from({ length: STEPS + 1 }, (_, step) => {
      const angle = (step / STEPS) * (Math.PI / 2);
      return target > start
        ? start + (target - start) * Math.sin(angle)
        : target + (start - target) * Math.cos(angle);
    });
    gain.cancelScheduledValues(0);
    gain.setValueCurveAtTime(curve, now, seconds);
  }
}
