/** Makes short sounds from their physics: things that ring, noise, and soft tones. */

export const SAMPLE_RATE = 48_000;

/** Random numbers from 0 to 1 that are the same for the same seed. */
export type Random = () => number;

export function randomFrom(seed: number): Random {
  let state = (seed * 0x9e3779b9) >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let x = state;
    x = Math.imul(x ^ (x >>> 15), x | 1);
    x ^= x + Math.imul(x ^ (x >>> 7), x | 61);
    return ((x ^ (x >>> 14)) >>> 0) / 0x1_0000_0000;
  };
}

/** One way in which a struck thing rings: pitch in Hz, time to fade by 60 dB, and strength. */
export type Ring = readonly [hz: number, seconds: number, gain: number];

interface Strike {
  at?: number;
  gain?: number;
  /** How long the two things touch, in seconds. A soft thing touches longer and sounds duller. */
  contact?: number;
}

interface Noise {
  at?: number;
  gain?: number;
  attack?: number;
  /** Time to fade by 60 dB. */
  seconds: number;
  /** The range that passes, in Hz. With two values it moves from the first to the second. */
  above?: number;
  below: number | readonly [number, number];
}

interface Tone {
  at?: number;
  gain?: number;
  attack?: number;
  seconds: number;
  hz: number;
  /** Slides to this pitch, most of it at the start. */
  to?: number;
  /** Strength of the overtones, from the second on. */
  overtones?: readonly number[];
}

/** A sound in the making. Everything is a little different each time, as in the real world. */
export class Sketch {
  readonly #samples: Float32Array;
  readonly #random: Random;
  /** How much larger than usual this one is. Shared by all of its parts, so it stays one object. */
  readonly #size: number;

  constructor(seconds: number, random: Random) {
    this.#samples = new Float32Array(Math.ceil(seconds * SAMPLE_RATE));
    this.#random = random;
    this.#size = this.#around(1, 0.035);
  }

  #around(value: number, spread: number): number {
    return value * (1 + (this.#random() * 2 - 1) * spread);
  }

  /** Something is struck and rings. */
  strike(rings: readonly Ring[], { at = 0, gain = 1, contact = 0.0006 }: Strike = {}): this {
    const start = Math.round(at * SAMPLE_RATE);
    // A force that lasts longer than half a swing hardly excites that swing.
    const push = Math.max(1, Math.round(this.#around(contact, 0.15) * SAMPLE_RATE));
    for (const [pitch, seconds, strength] of rings) {
      const hz = this.#around(pitch, 0.012) / this.#size;
      const level = gain * this.#around(strength, 0.25);
      const decay = Math.exp(-6.91 / (seconds * SAMPLE_RATE));
      const angle = (2 * Math.PI * hz) / SAMPLE_RATE;
      const [a, b] = [2 * decay * Math.cos(angle), decay * decay];
      // Scaled so that `strength` is the level for a very short strike.
      const scale = (level * Math.sin(angle) * 2) / push;
      let [last, older] = [0, 0];
      const length = Math.min(this.#samples.length - start, push + seconds * 1.2 * SAMPLE_RATE);
      for (let n = 0; n < length; n++) {
        const force = n < push ? Math.sin((Math.PI * (n + 0.5)) / push) ** 2 * scale : 0;
        const next = force + a * last - b * older;
        older = last;
        last = next;
        this.#samples[start + n] = (this.#samples[start + n] ?? 0) + next;
      }
    }
    return this;
  }

  noise({ at = 0, gain = 1, attack = 0.001, seconds, above = 0, below }: Noise): this {
    const start = Math.round(at * SAMPLE_RATE);
    const [from, to] = typeof below === 'number' ? [below, below] : below;
    const size = this.#size;
    const high = smoothing(above / size);
    const level = gain * this.#around(1, 0.12);
    let [low1, low2, floor1, floor2] = [0, 0, 0, 0];
    const length = Math.min(this.#samples.length - start, (attack + seconds) * SAMPLE_RATE);
    for (let n = 0; n < length; n++) {
      const time = n / SAMPLE_RATE;
      const low = smoothing((from * (to / from) ** Math.min(1, (2 * time) / seconds)) / size);
      const x = this.#random() * 2 - 1;
      low1 += (x - low1) * low;
      low2 += (low1 - low2) * low;
      floor1 += (low2 - floor1) * high;
      floor2 += (low2 - floor1 - floor2) * high;
      const passed = above > 0 ? low2 - floor1 - floor2 : low2;
      const envelope = Math.min(1, time / attack) * Math.exp((-6.91 * time) / seconds);
      this.#samples[start + n] = (this.#samples[start + n] ?? 0) + passed * envelope * level;
    }
    return this;
  }

  tone(tone: Tone): this {
    const { at = 0, gain = 1, attack = 0.004, seconds, hz, to = hz, overtones = [] } = tone;
    const start = Math.round(at * SAMPLE_RATE);
    // Notes are in tune with each other, so they vary far less than things do.
    const tuning = this.#around(1, 0.002);
    let phase = 0;
    const length = Math.min(this.#samples.length - start, (attack + seconds) * SAMPLE_RATE);
    for (let n = 0; n < length; n++) {
      const time = n / SAMPLE_RATE;
      const pitch = (to + (hz - to) * Math.exp((-8 * time) / seconds)) * tuning;
      phase += (2 * Math.PI * pitch) / SAMPLE_RATE;
      let x = Math.sin(phase) * Math.exp((-6.91 * time) / seconds);
      for (const [index, strength] of overtones.entries()) {
        // Higher overtones fade sooner.
        const fade = Math.exp((-6.91 * time * (index + 2)) / seconds);
        x += Math.sin(phase * (index + 2)) * strength * fade;
      }
      const rise = Math.min(1, time / attack);
      this.#samples[start + n] = (this.#samples[start + n] ?? 0) + x * rise * rise * gain;
    }
    return this;
  }

  /** Tiny strikes at random moments, ever fewer: sizzling, or crumbs that fall. */
  crackle(options: {
    at?: number;
    seconds: number;
    count: number;
    rings: readonly Ring[];
    gain?: number;
    contact?: number;
  }): this {
    const { at = 0, seconds, count, rings, gain = 1, contact } = options;
    for (let n = 0; n < count; n++) {
      const moment = this.#random() ** 2;
      const pitch = 0.7 + this.#random() * 0.7;
      this.strike(
        rings.map(([hz, length, strength]) => [hz * pitch, length, strength]),
        {
          at: at + moment * seconds,
          gain: gain * (0.2 + 0.8 * this.#random() ** 2) * (1 - 0.7 * moment),
          ...(contact === undefined ? {} : { contact }),
        },
      );
    }
    return this;
  }

  /** The finished sound at a certain loudness, so that no version wins by being louder. */
  finish(loudnessDb: number): Float32Array {
    const samples = this.#samples;
    const scale = 10 ** ((loudnessDb - loudness(samples)) / 20);
    // The end always fades to silence.
    const fade = Math.min(samples.length, 0.01 * SAMPLE_RATE);
    return samples.map((x, n) => {
      const end = Math.min(1, (samples.length - 1 - n) / fade);
      // Rounds off peaks like a speaker would, instead of clipping them.
      return MAX_PEAK * Math.tanh((x * scale) / MAX_PEAK) * end;
    });
  }
}

const MAX_PEAK = 0.7;

const smoothing = (hz: number): number =>
  1 - Math.exp((-2 * Math.PI * Math.min(hz, SAMPLE_RATE / 2)) / SAMPLE_RATE);

/**
 * How loud a short sound seems, in dB. The ear adds up sound for about a tenth of a second, and
 * hears little of what is low. Small speakers do not play that either.
 */
export function loudness(samples: Float32Array): number {
  const cut = smoothing(250);
  const blend = 1 - Math.exp(-1 / (0.1 * SAMPLE_RATE));
  let [low, power, most] = [0, 0, 0];
  for (const x of samples) {
    low += (x - low) * cut;
    power += ((x - low) ** 2 - power) * blend;
    most = Math.max(most, power);
  }
  return 10 * Math.log10(most + 1e-12);
}
