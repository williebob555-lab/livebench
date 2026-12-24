import type { Frame } from '@livebench/protocol';
import { type Reading, swingOf } from './readings.ts';

/** Display scales, shown in the legend. Colour is full at `voltage`, motion fastest at `current`. */
export interface Scales {
  voltage: number;
  current: number;
  /** Some voltages are far above the scale, such as mains beside a 5 V supply. */
  isExceeded?: boolean;
}

/** Grid units per second at full scale. */
const TOP_SPEED = 7;
/** Currents this many times smaller than full scale stand still. */
const RANGE = 1000;
/** How far and how often charge swings for a current that alternates faster than the eye follows. */
const SWING = 0.32;
const SWING_RATE = 2.2;
/** Seconds of motion shown for one press of a step button. */
const STEP_MOTION = 0.12;

/** From 0 to 1, logarithmic, so that a base current stays visible next to a collector current. */
export function flowLevel(current: number, scale: number): number {
  const ratio = (Math.abs(current) / scale) * RANGE;
  return ratio <= 1 ? 0 : Math.min(1, Math.log10(ratio) / Math.log10(RANGE));
}

/** Rounds up to 1, 2 or 5 times a power of ten. */
export function niceScale(value: number): number {
  const power = 10 ** Math.floor(Math.log10(value));
  const digit = value / power;
  return (digit <= 1.0001 ? 1 : digit <= 2.0001 ? 2 : digit <= 5.0001 ? 5 : 10) * power;
}

/** Follows peaks at once and lets go slowly, so that the scale does not flicker. */
export class ScaleTracker {
  #peak = 0;
  readonly #floor: number;

  constructor(floor: number) {
    this.#floor = floor;
  }

  update(peak: number, seconds: number): number {
    this.#peak = Math.max(peak, this.#peak * Math.exp(-seconds / 3));
    return niceScale(Math.max(this.#peak, this.#floor));
  }

  reset(): void {
    this.#peak = 0;
  }
}

/** Voltages from here on may be left out of the scale, so that the rest keeps its colors. */
const HIGH_VOLTAGE = 60;
/** How many times lower the rest has to be for that, and to stay so. */
const APART = 6;
const STILL_APART = 4;
/** With less than this, the rest is not worth a scale of its own. */
const WORTH_SEEING = 1;

/** Follows the voltage of every net, and finds the scale that shows most of them. */
export class VoltageScale {
  #peaks = new Float32Array();
  #isExceeded = false;
  readonly #floor: number;

  constructor(floor: number) {
    this.#floor = floor;
  }

  /** Takes the voltages of all nets, always in the same order. */
  update(nets: ArrayLike<number>, seconds: number): { voltage: number; isExceeded: boolean } {
    if (nets.length !== this.#peaks.length) this.#peaks = new Float32Array(nets.length);
    const kept = Math.exp(-seconds / 3);
    for (let net = 0; net < nets.length; net += 1) {
      this.#peaks[net] = Math.max(nets[net] ?? 0, (this.#peaks[net] ?? 0) * kept);
    }
    const sorted = this.#peaks.slice().sort().reverse();
    const highest = sorted[0] ?? 0;
    const factor = this.#isExceeded ? STILL_APART : APART;
    const rest = sorted.find((peak, index) => {
      const above = sorted[index - 1] ?? 0;
      return above >= HIGH_VOLTAGE && peak >= WORTH_SEEING && above >= peak * factor;
    });
    this.#isExceeded = rest !== undefined;
    return {
      voltage: niceScale(Math.max(rest ?? highest, this.#floor)),
      isExceeded: this.#isExceeded,
    };
  }

  reset(): void {
    this.#peaks.fill(0);
    this.#isExceeded = false;
  }
}

/** What the wire shader needs to know about the current in one wire. */
export interface Motion {
  /** Offset of the moving marks along the wire, in grid units. */
  phase: number;
  /** Signed strength of the net flow, from -1 to 1. */
  flow: number;
  /** Strength of the alternating part, from 0 to 1. */
  swing: number;
}

/** Turns the passing of simulated time into visible motion, whatever the speed of the simulation. */
export class FlowClock {
  #lastTime: number | null = null;
  #swingTime = 0;
  /** Signed display seconds since the previous frame. */
  elapsed = 0;

  tick(frame: Frame, seconds: number, moving: boolean): void {
    const jumped = this.#lastTime === null ? 0 : frame.time - this.#lastTime;
    this.#lastTime = frame.time;
    this.elapsed = !moving
      ? 0
      : frame.playing
        ? seconds * (frame.backward ? -1 : 1)
        : Math.sign(jumped) * STEP_MOTION;
    this.#swingTime += this.elapsed;
  }

  advance(motion: Motion, current: Reading, scale: number, sense: 1 | -1): void {
    const level = flowLevel(current.mean, scale);
    motion.flow = level * Math.sign(current.mean) * sense;
    motion.swing = flowLevel(swingOf(current), scale);
    motion.phase += motion.flow * TOP_SPEED * this.elapsed;
  }

  /** Displacement to add to the phase of a wire that carries alternating current. */
  swingOffset(motion: Motion): number {
    return motion.swing * SWING * Math.sin(2 * Math.PI * SWING_RATE * this.#swingTime);
  }
}
