import type { ScopeScreen } from '@livebench/protocol';

/** What an input was during one column of the screen. */
export const LOW = 0;
export const HIGH = 1;
/** It changed at least once. */
export const CHANGES = 2;
export const UNKNOWN = 3;

/** Reduces the lowest and highest voltages in each column to high and low. */
export function toLevels(ranges: Float32Array, logicLevel: number): Uint8Array {
  const levels = new Uint8Array(ranges.length / 2);
  for (let i = 0; i < levels.length; i += 1) {
    const [min, max] = [ranges[2 * i] as number, ranges[2 * i + 1] as number];
    levels[i] = Number.isNaN(min)
      ? UNKNOWN
      : min >= logicLevel
        ? HIGH
        : max < logicLevel
          ? LOW
          : CHANGES;
  }
  return levels;
}

/** Share of the screen left empty where a new drawing has got to, so that it cannot look like an edge. */
const GAP = 0.012;

/**
 * The levels of every input. While a drawing is in progress it covers the one before it, unless
 * `finished` asks for a finished one alone.
 */
export function screenLevels(
  screen: ScopeScreen,
  logicLevel: number,
  finished = false,
): Uint8Array[] {
  const [newest, before] = screen.sweeps;
  const shown = finished && !newest?.complete && before ? before : newest;
  return (shown?.channels ?? []).map((ranges, index) => {
    const levels = toLevels(ranges, logicLevel);
    const covered = !shown?.complete && before?.channels[index];
    if (!covered) return levels;
    const older = toLevels(covered, logicLevel);
    let last = levels.length;
    while (last > 0 && levels[last - 1] === UNKNOWN) last -= 1;
    const next = last + Math.ceil(GAP * levels.length);
    levels.set(older.subarray(next), Math.min(next, levels.length));
    return levels;
  });
}

/** Several columns, from the first to just before the last, in which a number stays the same. */
export interface NumberRun {
  from: number;
  to: number;
  value: number;
}

/** Reads inputs together as a binary number, the lowest bit first. Leaves out where it changes. */
export function numberRuns(bits: Uint8Array[]): NumberRun[] {
  const runs: NumberRun[] = [];
  const columns = bits[0]?.length ?? 0;
  let going = false;
  for (let column = 0; column < columns; column += 1) {
    let value = 0;
    let settled = true;
    bits.forEach((levels, bit) => {
      const level = levels[column] ?? UNKNOWN;
      if (level > HIGH) settled = false;
      else value += level * 2 ** bit;
    });
    const last = runs.at(-1);
    if (settled && going && last?.value === value) last.to = column + 1;
    else if (settled) runs.push({ from: column, to: column + 1, value });
    going = settled;
  }
  return runs;
}

/** The time around a column during which an input stays the same, if both ends are on the screen. */
export interface Pulse {
  high: boolean;
  from: number;
  to: number;
  /** Where the next change after `to` is, which completes a cycle. Null if it is not visible. */
  next: number | null;
}

export function pulseAt(levels: Uint8Array, column: number): Pulse | null {
  const level = levels[column];
  if (level !== LOW && level !== HIGH) return null;
  let from = column;
  while (from > 0 && levels[from - 1] === level) from -= 1;
  let to = column;
  while (to + 1 < levels.length && levels[to + 1] === level) to += 1;
  const isEdge = (at: number) => at >= 0 && at < levels.length && levels[at] !== UNKNOWN;
  if (!isEdge(from - 1) || !isEdge(to + 1)) return null;
  // The change happened somewhere within its column.
  const edge = (at: number) => at + 0.5;
  const start = levels[to + 1] === CHANGES ? to + 2 : to + 1;
  let end = start;
  while (end < levels.length && levels[end] === 1 - level) end += 1;
  const complete = end > start && isEdge(end);
  return {
    high: level === HIGH,
    from: edge(from - 1),
    to: edge(to + 1),
    next: complete ? edge(end) : null,
  };
}
