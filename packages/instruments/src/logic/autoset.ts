import type { ParamValue } from '@livebench/catalog';
import type { ScopeMeasurements } from '@livebench/protocol';
import { ceil125, middle } from '../scope/scales.ts';
import { COLUMNS_ACROSS, INPUTS, type InputId, inputIndex } from './params.ts';

/** Less than this is noise and not a signal. */
const SMALLEST_SWING = 0.3;

export const moves = (m: ScopeMeasurements | null | undefined): boolean =>
  !!m && m.max - m.min >= SMALLEST_SWING;

/** A level that tells high from low on every input that moves, or null if none does. */
export function fittingLevel(measured: (ScopeMeasurements | null)[]): number | null {
  const signals = measured.filter((m) => m !== null).filter(moves);
  if (signals.length === 0) return null;
  const low = Math.max(...signals.map(({ min }) => min));
  const high = Math.min(...signals.map(({ max }) => max));
  // Signals from circuits with different supplies may share no level. The strongest then decides.
  if (low < high) return middle(low, high);
  const strongest = signals.reduce((a, b) => (b.max - b.min > a.max - a.min ? b : a));
  return middle(strongest.min, strongest.max);
}

/** Settings that show whatever is connected, from measurements over a long stretch of it. */
export function autoset(measured: (ScopeMeasurements | null)[]): Record<string, ParamValue> | null {
  const logicLevel = fittingLevel(measured);
  if (logicLevel === null) return null;
  const rhythm = INPUTS.flatMap((id): { id: InputId; period: number }[] => {
    const m = measured[inputIndex(id)];
    return m && moves(m) && m.period > 0 ? [{ id, period: m.period }] : [];
  }).sort((a, b) => b.period - a.period);
  const [slowest, fastest] = [rhythm[0], rhythm.at(-1)];
  const source = slowest?.id ?? INPUTS.find((id) => moves(measured[inputIndex(id)])) ?? 'd0';
  const changes = {
    logicLevel,
    triggerType: 'edge',
    triggerSource: source,
    triggerSlope: 'rising',
    triggerMode: 'auto',
    timeOffset: 0,
  };
  if (!slowest || !fastest) return changes;
  // Two cycles of the slowest input, unless the fastest would then be a blur.
  const width = Math.min(2 * slowest.period, MOST_CYCLES * fastest.period);
  return { ...changes, secondsPerDiv: ceil125(width / COLUMNS_ACROSS, 10e-9, 10) };
}

const MOST_CYCLES = 80;
