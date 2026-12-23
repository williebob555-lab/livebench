import type { ParamValue } from '@livebench/catalog';
import type { Setting } from '@livebench/module';
import type { ScopeSweep } from '@livebench/protocol';

/** Setups that a scope remembers. */
export const SETUP_SLOTS = 5;

type Setup = Record<string, ParamValue>;

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/** By slot, from 1. Shared by all scopes on this computer, so a setup works in every circuit. */
export const setupsSetting: Setting<Record<string, Setup>> = {
  key: 'instruments.scopeSetups',
  default: {},
  accepts: (value): value is Record<string, Setup> =>
    isObject(value) && Object.values(value).every(isObject),
};

/** What is true of the probes and the mains, not of the way the scope is set. */
const NOT_IN_A_SETUP = ['power', 'ch1ProbeSwitch', 'ch2ProbeSwitch'];

export const toSetup = (values: Setup): Setup =>
  Object.fromEntries(Object.entries(values).filter(([id]) => !NOT_IN_A_SETUP.includes(id)));

/** A trace that stays on the screen, to compare later ones with. */
export interface KeptTrace {
  /** Seconds from the trigger. */
  from: number;
  to: number;
  /** Per input, (lowest, highest) voltage of each column, or null for one that was off. */
  channels: ((number | null)[] | null)[];
}

export interface KeptState {
  trace: KeptTrace | null;
  shown: boolean;
}

export const keptSetting: Setting<KeptState> = {
  key: 'instruments.scopeKeptTrace',
  default: { trace: null, shown: false },
  accepts: (value): value is KeptState =>
    isObject(value) &&
    typeof value.shown === 'boolean' &&
    (value.trace === null || (isObject(value.trace) && Array.isArray(value.trace.channels))),
};

/** As many columns as the real display has are enough, and keep the settings file small. */
const MOST_COLUMNS = 770;

/** `triggerPosition` says where time 0 is in a sweep that had no trigger. */
export function keepSweep(sweep: ScopeSweep, inputs: number, triggerPosition: number): KeptTrace {
  const zero = sweep.trigger ?? sweep.from + triggerPosition * (sweep.to - sweep.from);
  return {
    from: sweep.from - zero,
    to: sweep.to - zero,
    channels: sweep.channels.slice(0, inputs).map((ranges) => {
      const columns = ranges.length / 2;
      const count = Math.min(MOST_COLUMNS, columns);
      const kept = Array.from({ length: count }, (_, i) =>
        extent(ranges, (i * columns) / count, ((i + 1) * columns) / count),
      );
      if (kept.every((range) => range === null)) return null;
      return kept.flatMap((range) =>
        range ? range.map((v) => Number(v.toPrecision(5))) : [null, null],
      );
    }),
  };
}

/** Fits a kept trace to a screen that shows `from` to `to`, in seconds from the trigger. */
export function fitTrace(
  { from: start, to: end, channels }: KeptTrace,
  channel: number,
  from: number,
  to: number,
  columns: number,
): Float32Array | null {
  const ranges = channels[channel];
  if (!ranges) return null;
  const values = Float32Array.from(ranges, (value) => value ?? Number.NaN);
  const count = values.length / 2;
  const place = (i: number) =>
    ((from + ((to - from) * i) / columns - start) / (end - start)) * count;
  const out = new Float32Array(2 * columns).fill(Number.NaN);
  for (let i = 0; i < columns; i++) {
    const [a, b] = [place(i), place(i + 1)];
    if (a < -1e-6 || b > count + 1e-6) continue;
    // Magnified, neighbours are joined by a line. Otherwise they are gathered into one column.
    const range =
      b - a < 1
        ? [middleAt(values, a), middleAt(values, b)].sort((x, y) => x - y)
        : extent(values, a, b);
    if (range) out.set(range, 2 * i);
  }
  return out;
}

/** The lowest and highest value in some columns, of which the first and last may be partial. */
function extent(ranges: Float32Array, from: number, to: number): [number, number] | null {
  let [low, high] = [Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY];
  const last = Math.min(ranges.length / 2, Math.ceil(to - 1e-6));
  for (let i = Math.max(0, Math.floor(from + 1e-6)); i < last; i++) {
    const [min = Number.NaN, max = Number.NaN] = ranges.subarray(2 * i, 2 * i + 2);
    if (min < low) low = min;
    if (max > high) high = max;
  }
  return low <= high ? [low, high] : null;
}

/** The trace between the centres of two columns. */
function middleAt(ranges: Float32Array, at: number): number {
  const last = ranges.length / 2 - 1;
  const position = Math.min(last, Math.max(0, at - 0.5));
  const left = Math.floor(position);
  const middle = (i: number) =>
    ((ranges[2 * i] ?? Number.NaN) + (ranges[2 * i + 1] ?? Number.NaN)) / 2;
  const here = middle(left);
  return left === last ? here : here + (middle(left + 1) - here) * (position - left);
}
