import type { MeterLimits } from '@livebench/catalog';

export type MeterUnit = 'V' | 'A' | 'Ω';

/** Prefixes and their powers of ten, largest first. */
const PREFIXES: Record<MeterUnit, readonly (readonly [prefix: string, exponent: number])[]> = {
  V: [
    ['', 0],
    ['m', -3],
  ],
  A: [
    ['', 0],
    ['m', -3],
    ['µ', -6],
  ],
  Ω: [
    ['M', 6],
    ['k', 3],
    ['', 0],
  ],
};

/** The smallest step the meter can show: its lowest ranges are some 10 mV, 100 µA and 100 Ω. */
export function meterResolution({ digits }: MeterLimits, unit: MeterUnit): number {
  if (unit === 'Ω') return 10 ** -Math.max(1, digits - 3);
  return 10 ** -(unit === 'V' ? digits + 1 : digits + 3);
}

/** What the display shows for a value in volts, amperes or ohms. OL stands for overload. */
export function meterReading(
  value: number,
  limits: MeterLimits,
  partId: string,
  unit: MeterUnit,
): { digits: string; prefix: string } {
  if (Number.isNaN(value)) return { digits: '----', prefix: '' };
  const { digits, accuracy, maxOhms } = limits;
  if (unit === 'Ω' && value > maxOhms) return { digits: 'OL', prefix: 'M' };
  const shown = value * (1 + accuracy * errorOf(partId));
  const size = Math.abs(shown);
  const resolution = meterResolution(limits, unit);
  if (size < resolution / 2) {
    const places = unit === 'Ω' ? -Math.round(Math.log10(resolution)) : digits - 1;
    return { digits: (0).toFixed(places), prefix: '' };
  }
  const ranges = PREFIXES[unit];
  const [prefix, exponent] =
    ranges.find(([, e]) => size >= 0.9995 * 10 ** e) ?? (ranges.at(-1) as (typeof ranges)[number]);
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
