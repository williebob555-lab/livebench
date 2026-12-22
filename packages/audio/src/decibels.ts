import { SILENT_DB } from '@livebench/protocol';

const MINUS = '\u2212';
const THIN_SPACE = '\u202f';

/** Linear level to dB. Silence is minus infinity. */
export const toDecibels = (level: number): number => 20 * Math.log10(Math.max(0, level));

/** Where a level lies on the scale that the meters and the volume share: 0 is silent, 1 is full. */
export const scalePosition = (decibels: number): number =>
  Math.min(1, Math.max(0, 1 - decibels / SILENT_DB));

export function formatDecibels(decibels: number): string {
  if (decibels <= SILENT_DB) return 'Silent';
  const rounded = Math.round(decibels * 10) / 10;
  const sign = rounded < 0 ? MINUS : rounded > 0 ? '+' : '';
  return `${sign}${Math.abs(rounded).toFixed(1)}${THIN_SPACE}dB`;
}
