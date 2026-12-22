import type { ScopeMeasurements, ScopeScreen, Span } from '@livebench/protocol';
import { formatQuantity } from '@livebench/ui';

interface Readout {
  /** What the number means, for someone who has not met it before. */
  help: string;
  text(m: ScopeMeasurements, screen: ScopeScreen): string;
  /** The stretch of waveform the number comes from. */
  span?(m: ScopeMeasurements): Span | null;
  /** The voltages the number comes from. */
  levels?(m: ScopeMeasurements): number[];
}

/** Always the same number of digits, so that a changing value does not jump about. */
export function steady(value: number, unit: string, digits = 4): string {
  const text = formatQuantity(value, unit, digits);
  return text.replace(/\d+(\.\d+)?/, (number) => Number(number).toPrecision(digits));
}

const volts = (value: number) => steady(value, 'V');
const seconds = (value: number) => steady(value, 's');
const percent = (value: number) =>
  Number.isNaN(value) ? '–' : `${(100 * value).toFixed(1)}\u202f%`;

export const READOUTS: Record<string, Readout> = {
  frequency: {
    help: 'Cycles per second. For sound, this is the pitch.',
    text: (m) => steady(m.frequency, 'Hz', 5),
    span: (m) => m.cyclesSpan,
  },
  period: {
    help: 'The time one full cycle takes.',
    text: (m) => seconds(m.period),
    span: (m) => m.periodSpan,
  },
  mean: {
    help: 'The average voltage: the steady (DC) part of the signal.',
    text: (m) => volts(m.mean),
    levels: (m) => [m.mean],
  },
  peakToPeak: {
    help: 'From the lowest to the highest point.',
    text: (m) => volts(m.max - m.min),
    levels: (m) => [m.min, m.max],
  },
  rms: {
    help: 'The steady voltage that would heat a resistor just as much. It includes any DC.',
    text: (m) => volts(m.rms),
    levels: (m) => [m.rms],
  },
  acRms: {
    help: 'RMS of the changing part alone. Audio levels are given this way.',
    text: (m) => volts(m.acRms),
    levels: (m) => [m.mean - m.acRms, m.mean + m.acRms],
  },
  min: { help: 'The lowest point.', text: (m) => volts(m.min), levels: (m) => [m.min] },
  max: { help: 'The highest point.', text: (m) => volts(m.max), levels: (m) => [m.max] },
  riseTime: {
    help: 'How long the signal takes from 10 % to 90 % on its way up.',
    text: (m) => seconds(m.riseTime),
    span: (m) => m.riseSpan,
  },
  fallTime: {
    help: 'How long the signal takes from 90 % to 10 % on its way down.',
    text: (m) => seconds(m.fallTime),
    span: (m) => m.fallSpan,
  },
  positiveWidth: {
    help: 'How long the signal stays high in each cycle.',
    text: (m) => seconds(m.duty * m.period),
    span: (m) => m.periodSpan,
  },
  negativeWidth: {
    help: 'How long the signal stays low in each cycle.',
    text: (m) => seconds((1 - m.duty) * m.period),
    span: (m) => m.periodSpan,
  },
  duty: {
    help: 'The share of each cycle that the signal is high.',
    text: (m) => percent(m.duty),
    span: (m) => m.periodSpan,
  },
  base: {
    help: 'The level the signal settles at when low, without undershoot.',
    text: (m) => volts(m.base),
    levels: (m) => [m.base],
  },
  top: {
    help: 'The level the signal settles at when high, without overshoot.',
    text: (m) => volts(m.top),
    levels: (m) => [m.top],
  },
  amplitude: {
    help: 'The difference between the settled high and low levels.',
    text: (m) => volts(m.top - m.base),
    levels: (m) => [m.base, m.top],
  },
  overshoot: {
    help: 'How far the signal shoots past its settled high level before it calms down.',
    text: (m) => percent(m.overshoot),
    levels: (m) => [m.top, m.max],
  },
  phase: {
    help: 'How far CH2 is ahead of CH1. One full cycle is 360°, and minus means behind.',
    text: (_, screen) =>
      Number.isNaN(screen.phase) ? '–' : `${screen.phase.toFixed(1).replace('-', '\u2212')}°`,
    span: (m) => m.periodSpan,
  },
};
