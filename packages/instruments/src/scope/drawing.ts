import { WAVE_POINTS } from '@livebench/catalog';
import type { ScopeScreen } from '@livebench/protocol';

/** Waveforms to begin a drawing with, for each phase from 0 to 1. */
export const STARTS: { name: string; help: string; shape(phase: number): number }[] = [
  { name: 'Sine', help: 'A pure tone.', shape: (p) => Math.sin(2 * Math.PI * p) },
  { name: 'Square', help: 'Hollow, like a clarinet.', shape: (p) => (p < 0.5 ? 1 : -1) },
  { name: 'Saw', help: 'Bright, with every overtone.', shape: (p) => 2 * p - 1 },
  {
    name: 'Organ',
    help: 'A tone with its octaves and fifths mixed in, like the drawbars of an organ.',
    shape: (p) =>
      [1, 0.8, 0.6, 0.45, 0, 0.3, 0, 0.2].reduce(
        (sum, level, i) => sum + level * Math.sin(2 * Math.PI * (i + 1) * p),
        0,
      ),
  },
];

export const startFrom = (shape: (phase: number) => number): number[] =>
  fullHeight(Array.from({ length: WAVE_POINTS }, (_, i) => shape(i / WAVE_POINTS)));

/** Centres a waveform and makes it as tall as possible. The amplitude is set by its own knob. */
export function fullHeight(points: number[]): number[] {
  const [low, high] = [Math.min(...points), Math.max(...points)];
  if (high - low < 1e-9) return points.map(() => 0);
  return points.map((value) => (2 * (value - low)) / (high - low) - 1);
}

/** Moves the points between two places of the pointer onto the line between them. */
export function strokeOn(
  points: number[],
  from: { x: number; y: number },
  to: { x: number; y: number },
): number[] {
  const [left, right] = from.x <= to.x ? [from, to] : [to, from];
  const first = Math.max(0, Math.round(left.x));
  const last = Math.min(WAVE_POINTS - 1, Math.round(right.x));
  return points.map((value, i) => {
    if (i < first || i > last) return value;
    const share = right.x > left.x ? (i - left.x) / (right.x - left.x) : 1;
    const y = left.y + (right.y - left.y) * Math.min(1, Math.max(0, share));
    return Math.min(1, Math.max(-1, y));
  });
}

/** Takes the edge off: every point moves towards its neighbours. */
export const smoothed = (points: number[]): number[] =>
  points.map((value, i) => {
    const [before, after] = [points.at(i - 1) ?? value, points[(i + 1) % points.length] ?? value];
    return 0.25 * before + 0.5 * value + 0.25 * after;
  });

/** Fewer columns than this say too little about the shape of a cycle. */
const FEWEST_COLUMNS = 24;

/** A signal that crosses its middle more than twice in a cycle is measured as this much too fast. */
const MOST_CROSSINGS = 8;
/** Of its height. More difference than this between two cycles, and they are not the same. */
const SAME = 0.04;

interface Cycle {
  points: number[];
  frequency: number;
  /** From the lowest to the highest point. */
  height: number;
}

/** One cycle of a trace, or why there is none to take. */
export function cycleOf(screen: ScopeScreen | null, channel: number): Cycle | { problem: string } {
  const sweep = screen?.sweeps.find(({ complete }) => complete);
  const columns = sweep?.channels[channel];
  const measured = screen?.measurements[channel];
  if (!sweep || !columns || !measured) return { problem: 'It has no trace on the screen.' };
  if (!(measured.period > 0)) {
    return { problem: 'No repeating signal is visible. Show at least two cycles of it.' };
  }
  const count = columns.length / 2;
  const perColumn = (sweep.to - sweep.from) / count;
  const middle = (column: number) => {
    const i = Math.min(count - 1, Math.max(0, column));
    return ((columns[2 * i] ?? 0) + (columns[2 * i + 1] ?? 0)) / 2;
  };
  const take = (from: number, across: number) =>
    Array.from({ length: WAVE_POINTS }, (_, i) => {
      const at = from + (i / WAVE_POINTS) * across - 0.5;
      const column = Math.floor(at);
      return middle(column) + (middle(column + 1) - middle(column)) * (at - column);
    });
  const height = measured.max - measured.min;
  const repeats = (across: number) => {
    const [one, next] = [take(0, across), take(across, across)];
    const square = one.reduce((sum, value, i) => sum + (value - (next[i] ?? 0)) ** 2, 0);
    return Math.sqrt(square / WAVE_POINTS) < SAME * height;
  };
  const once = measured.period / perColumn;
  const candidates = Array.from({ length: MOST_CROSSINGS }, (_, i) => once * (i + 1));
  const across = candidates.find((width) => 2 * width <= count && repeats(width)) ?? once;
  if (across < FEWEST_COLUMNS) {
    return {
      problem: 'Its cycles are too narrow. Turn the time base so that only a few are visible.',
    };
  }
  // From the trigger, so that the drawing starts where the trace does.
  const start = ((sweep.trigger ?? sweep.from) - sweep.from) / perColumn;
  const points = take(Math.max(0, Math.min(start, count - across)), across);
  if (points.some(Number.isNaN)) return { problem: 'Its trace has a gap.' };
  return { points: fullHeight(points), frequency: 1 / (across * perColumn), height };
}
