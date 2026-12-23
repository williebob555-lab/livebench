const PREFIXES: [symbol: string, exponent: number][] = [
  ['T', 12],
  ['G', 9],
  ['M', 6],
  ['k', 3],
  ['', 0],
  ['m', -3],
  ['µ', -6],
  ['n', -9],
  ['p', -12],
  ['f', -15],
];

const THIN_SPACE = '\u202f';
const MINUS = '\u2212';

/** Formats an SI value the way it is written on a schematic: 4700 and 'Ω' give '4.7 kΩ'. */
export function formatQuantity(value: number, unit: string, digits = 3): string {
  if (Number.isNaN(value)) return '–';
  const sign = value < 0 ? MINUS : '';
  const size = Math.abs(value);
  if (size === Number.POSITIVE_INFINITY) return `${sign}∞${unit && THIN_SPACE}${unit}`;
  if (size === 0) return `0${unit && THIN_SPACE}${unit}`;

  // Round first, so that 999.96 becomes 1 k and not 1000.
  const rounded = Number(size.toPrecision(digits));
  // A ratio reads better as 0.25 than as 250 m.
  if (!unit && rounded >= 1e-3 && rounded < 1e6) return `${sign}${rounded}`;
  // Capacitors are printed and sold in µF, also from 1000 µF on.
  const usual = unit === 'F' ? PREFIXES.filter(([, exponent]) => exponent <= -6) : PREFIXES;
  const prefix =
    usual.find(([, exponent]) => rounded >= 10 ** exponent * (1 - 1e-12)) ??
    (PREFIXES.at(-1) as [string, number]);
  const scaled = Number((rounded / 10 ** prefix[1]).toPrecision(digits));
  const suffix = prefix[0] + unit;
  return `${sign}${scaled}${suffix && THIN_SPACE}${suffix}`;
}

const EXPONENTS: Record<string, number> = {
  T: 12,
  G: 9,
  M: 6,
  k: 3,
  K: 3,
  m: -3,
  µ: -6,
  μ: -6,
  u: -6,
  n: -9,
  p: -12,
  f: -15,
};

/** '1,000' is a thousand, but '4,7' and '0,001' have a decimal comma. */
export const plainDigits = (digits: string): string =>
  /^[1-9]\d{0,2}(,\d{3})+(\.\d*)?$/.test(digits)
    ? digits.replaceAll(',', '')
    : digits.replace(',', '.');

/**
 * Reads what people type for component values: '4.7k', '4k7', '4,7 kΩ', '100n', '2R2', '1e-6',
 * '10 kohm'. Returns null if it is not a value.
 *
 * With unit F, a lone 'F' is farads and 'f' is femto. 'M' is always mega and 'm' always milli,
 * except the common 'meg'.
 */
export function parseQuantity(text: string, unit: string): number | null {
  let input = text
    .trim()
    .replaceAll(MINUS, '-')
    .replace(/\s+/g, '')
    .replace(/[\d.,]+/, plainDigits);
  if (unit) {
    const names = [unit, ...(UNIT_NAMES[unit] ?? [])];
    const name = names.find((candidate) => input.toLowerCase().endsWith(candidate.toLowerCase()));
    const isFemto = unit === 'F' && input.endsWith('f');
    if (name && !isFemto) input = input.slice(0, -name.length);
  }
  input = input.replace(/meg$/i, 'M');

  // 4k7 and 2R2: the letter stands where the decimal point would be.
  const infix = /^([+-]?\d+)([TGMkKmµμunpfRr])(\d+)$/.exec(input);
  if (infix) {
    const [, whole, letter = '', fraction] = infix;
    return scale(Number(`${whole}.${fraction}`), /r/i.test(letter) ? 0 : EXPONENTS[letter]);
  }
  const plain = /^([+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?)([TGMkKmµμunpfRr]?)$/.exec(input);
  if (!plain) return null;
  const [, number, letter = ''] = plain;
  return scale(Number(number), letter === '' || /r/i.test(letter) ? 0 : EXPONENTS[letter]);
}

const UNIT_NAMES: Record<string, string[]> = {
  Ω: ['\u2126', 'ohms', 'ohm'],
  F: ['farads', 'farad'],
  H: ['henries', 'henry'],
  V: ['volts', 'volt'],
  A: ['amps', 'amp'],
  Hz: ['hertz'],
  W: ['watts', 'watt'],
};

function scale(value: number, exponent: number | undefined): number | null {
  if (exponent === undefined || !Number.isFinite(value)) return null;
  // Through a decimal string, so that 4.7k is exactly 4700.
  const [digits, own = '0'] = String(value).split('e');
  return Number(`${digits}e${Number(own) + exponent}`);
}
