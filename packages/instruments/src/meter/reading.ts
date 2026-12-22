import type { MeterLimits } from '@livebench/catalog';

const PREFIXES = [
  ['', 0],
  ['m', -3],
  ['µ', -6],
] as const;

/** What the display shows for a value in volts or amperes. */
export function meterReading(
  value: number,
  { digits, accuracy }: MeterLimits,
  partId: string,
): { digits: string; prefix: string } {
  if (Number.isNaN(value)) return { digits: '----', prefix: '' };
  const shown = value * (1 + accuracy * errorOf(partId));
  const size = Math.abs(shown);
  // Small readings use a finer range, down to where only rounding of the simulation is left.
  const [prefix, exponent] =
    PREFIXES.find(([, e]) => size >= 0.9995 * 10 ** e) ?? (size < 1e-8 ? PREFIXES[0] : PREFIXES[2]);
  const scaled = size < 1e-8 ? 0 : size / 10 ** exponent;
  const whole = Math.max(1, Math.floor(Math.log10(Math.max(scaled, 1))) + 1);
  const text = scaled.toFixed(Math.max(0, digits - whole));
  return { digits: `${shown < 0 && Number(text) !== 0 ? '\u2212' : ''}${text}`, prefix };
}

/** From -1 to 1. Each meter is off by its own amount, always the same. */
function errorOf(partId: string): number {
  let hash = 2166136261;
  for (const char of partId) hash = Math.imul(hash ^ char.charCodeAt(0), 16777619);
  return ((hash >>> 0) / 0xffffffff) * 2 - 1;
}
