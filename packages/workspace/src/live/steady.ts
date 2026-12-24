import { formatQuantity } from '@livebench/ui';
import { type Reading, swingOf } from './readings.ts';

type Unit = 'V' | 'A' | 'W' | '°C';

/** Smaller than this is what is left over from calculating, or too little to learn from. */
const FLOOR: Record<Unit, number> = { V: 1e-5, A: 1e-9, W: 1e-9, '°C': 0 };
export const DIGITS = 3;
/** Part of the last digit by which a value has to move before the number changes. */
const HOLD = 0.7;
/** How much of a small change is taken over at each look. */
const EASE = 0.35;
/** Looks without a change after which the number is rounded exactly. */
const REST = 4;
/** A change of this part of the value is a real one and is shown at once. */
const JUMP = 0.1;
/** Looks for which a value has to swing. A single step, as from a slider, is not a swing. */
const SWINGS = 5;
/** An alternating part smaller than this, compared to the mean, is not worth a line. */
const RIPPLE = 0.02;

/** Always the same number of digits, so that a number does not change its width: 3.30 and not 3.3. */
export function formatFixed(value: number, unit: Unit): string {
  if (unit === '°C') return `${value.toFixed(0)}\u202f°C`;
  const text = formatQuantity(value, unit, DIGITS);
  const [number = '', ...rest] = text.split('\u202f');
  const digits = number.replace(/\D/g, '').replace(/^0+/, '').length;
  if (digits === 0 || digits >= DIGITS) return text;
  const filled = `${number}${number.includes('.') ? '' : '.'}${'0'.repeat(DIGITS - digits)}`;
  return [filled, ...rest].join('\u202f');
}

/** One number on a display that a person can read while the value behind it moves. */
export class SteadyNumber {
  #average: number | undefined;
  #shown = 0;
  #rested = 0;

  show(value: number, unit: Unit): string {
    return formatFixed(this.hold(value, unit), unit);
  }

  /** The number that is shown, before it is rounded. */
  hold(value: number, unit: Unit): number {
    const clean = Math.abs(value) < FLOOR[unit] ? 0 : value;
    const before = this.#average;
    const isNew =
      before === undefined || clean === 0 || Math.abs(clean - before) > JUMP * Math.abs(before);
    this.#average = isNew ? clean : before + (clean - before) * EASE;
    const digit = lastDigit(this.#shown, unit);
    this.#rested = Math.abs(clean - this.#average) < 0.05 * digit ? this.#rested + 1 : 0;
    const hasSettled = this.#rested >= REST;
    if (isNew || hasSettled || Math.abs(this.#average - this.#shown) > HOLD * digit) {
      this.#shown = this.#average;
    }
    return this.#shown;
  }
}

/** What the last digit that is shown is worth. */
const lastDigit = (value: number, unit: Unit): number =>
  unit === '°C' || value === 0 ? 1 : 10 ** (Math.floor(Math.log10(Math.abs(value))) - DIGITS + 1);

export interface SteadyReading {
  mean: string;
  /** The alternating part. Once there was one it stays, so that the line does not come and go. */
  swing?: string;
}

/** Remembers what a group of displays shows. Every display has a name. */
export class SteadyReadings {
  readonly #numbers = new Map<string, SteadyNumber>();
  /** For how many looks each value has been swinging. */
  readonly #swinging = new Map<string, number>();

  number(name: string, value: number, unit: Unit): string {
    const known = this.#numbers.get(name) ?? new SteadyNumber();
    this.#numbers.set(name, known);
    return known.show(value, unit);
  }

  reading(name: string, reading: Reading, unit: Unit): SteadyReading {
    const swing = swingOf(reading);
    const swings = this.keepsSwinging(
      name,
      swing > FLOOR[unit] && swing > RIPPLE * Math.abs(reading.mean),
    );
    // Beside a large signal, a small mean is only what is left of an unfinished period.
    const mean = Math.abs(reading.mean) < RIPPLE * swing ? 0 : reading.mean;
    return {
      mean: this.number(name, mean, unit),
      ...(swings && {
        swing: `~${this.number(`${name}~`, swing, unit)}`,
      }),
    };
  }

  /**
   * Whether a value has a line for its alternating part. Call it at every look, with whether the
   * value swings in it.
   */
  keepsSwinging(name: string, swings: boolean): boolean {
    const known = this.#swinging.get(name) ?? 0;
    if (known >= SWINGS) return true;
    const looks = swings ? known + 1 : 0;
    this.#swinging.set(name, looks);
    return looks >= SWINGS;
  }

  /** In one line, for places without room for two. */
  line(name: string, reading: Reading, unit: Unit): string {
    const { mean, swing } = this.reading(name, reading, unit);
    if (swing === undefined) return mean;
    return Number.parseFloat(mean) === 0 ? swing : `${mean} ${swing}`;
  }

  /** Call this when the circuit was changed. What moves right after that does not swing. */
  disturb(): void {
    for (const [name, looks] of this.#swinging) if (looks < SWINGS) this.#swinging.set(name, 0);
  }

  clear(): void {
    this.#numbers.clear();
    this.#swinging.clear();
  }
}
