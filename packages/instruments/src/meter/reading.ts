import type { MeterLimits } from '@livebench/catalog';

const PREFIXES = [
  ['', 0],
  ['m', -3],
  ['µ', -6],
] as const;

export type MeterUnit = 'V' | 'A';

/** The smallest step the meter can show: its lowest ranges are some 10 mV and some 100 µA. */
export function meterResolution({ digits }: MeterLimits, unit: MeterUnit): number {
  return 10 ** -(unit === 'V' ? digits + 1 : digits + 3);
}

/** What the display shows for a value in volts or amperes. */
export function meterReading(
  value: number,
  limits: MeterLimits,
  partId: string,
  unit: MeterUnit,
): { digits: string; prefix: string } {
  if (Number.isNaN(value)) return { digits: '----', prefix: '' };
  const { digits, accuracy } = limits;
  const shown = value * (1 + accuracy * errorOf(partId));
  const size = Math.abs(shown);
  const resolution = meterResolution(limits, unit);
  if (size < resolution / 2) return { digits: (0).toFixed(digits - 1), prefix: '' };
  const ranges = unit === 'V' ? PREFIXES.slice(0, 2) : PREFIXES;
  const [prefix, exponent] =
    ranges.find(([, e]) => size >= 0.9995 * 10 ** e) ??
    (ranges.at(-1) as (typeof PREFIXES)[number]);
  const scaled = size / 10 ** exponent;
  const whole = Math.max(1, Math.floor(Math.log10(Math.max(scaled, 1))) + 1);
  const finest = Math.max(0, exponent - Math.round(Math.log10(resolution)));
  const text = scaled.toFixed(Math.min(Math.max(0, digits - whole), finest));
  return { digits: `${shown < 0 ? '\u2212' : ''}${text}`, prefix };
}

/** From -1 to 1. Each meter is off by its own amount, always the same. */
function errorOf(partId: string): number {
  let hash = 2166136261;
  for (const char of partId) hash = Math.imul(hash ^ char.charCodeAt(0), 16777619);
  return ((hash >>> 0) / 0xffffffff) * 2 - 1;
}
