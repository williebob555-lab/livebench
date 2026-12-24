import { type Fraction, fraction, plus, raised, times, toNumber } from './fraction.ts';

/**
 * A number with its unit, as powers of volt, ampere and second. `null` stands for a value written
 * without its unit, such as '4k7': what it is multiplied with cannot be named either.
 */
export interface Quantity {
  value: number;
  unit: Unit | null;
  /** The same value without rounding, as long as it is a fraction. */
  exact?: Fraction | null;
}
export type Unit = readonly [volt: number, ampere: number, second: number];

export class CalculationError extends Error {
  /** Short enough to stand beside the line, where a question mark says too little. */
  mark = '?';
}

const PURE: Unit = [0, 0, 0];

export const pure = (value: number): Quantity => ({
  value,
  unit: PURE,
  exact: Number.isSafeInteger(value) ? fraction(BigInt(value)) : null,
});

/** A value that is known exactly. */
export const precisely = (exact: Fraction, unit: Unit | null = PURE): Quantity => ({
  value: toNumber(exact),
  unit,
  exact,
});

/** Goes on exactly where both values allow it. */
function join(
  a: Quantity,
  b: Quantity,
  unit: Unit | null,
  calculate: (a: number, b: number) => number,
  exactly: (a: Fraction, b: Fraction) => Fraction | null,
): Quantity {
  const exact = a.exact && b.exact ? exactly(a.exact, b.exact) : null;
  return exact ? precisely(exact, unit) : { value: calculate(a.value, b.value), unit, exact };
}
export const isPure = ({ unit }: Quantity): boolean => unit !== null && sameUnit(unit, PURE);

export const sameUnit = (a: Unit, b: Unit): boolean =>
  a.every((power, index) => Math.abs(power - (b[index] ?? 0)) < 1e-9);

/** Units that can be typed, with other ways to write them. The first with a dimension names it. */
const UNITS: [name: string, unit: Unit, others?: string[]][] = [
  ['V', [1, 0, 0], ['v', 'volt', 'volts']],
  ['A', [0, 1, 0], ['a', 'amp', 'amps']],
  ['Ω', [1, -1, 0], ['\u2126', 'R', 'ohm', 'ohms']],
  ['W', [1, 1, 0], ['w', 'watt', 'watts']],
  ['F', [-1, 1, 1], ['farad', 'farads']],
  ['H', [1, -1, 1], ['h', 'henry', 'henries']],
  ['s', [0, 0, 1], ['sec', 'second', 'seconds']],
  ['Hz', [0, 0, -1], ['hz', 'hertz']],
  ['J', [1, 1, 1], ['joule', 'joules']],
  ['S', [-1, 1, 0], ['siemens']],
];
/** Charge has a name in results only, because C is what everyone calls a capacitor. */
const NAMED: [name: string, unit: Unit][] = [
  ...UNITS.map(([name, unit]): [string, Unit] => [name, unit]),
  ['C', [0, 1, 1]],
];
const SPELLINGS = new Map(
  UNITS.flatMap(([name, unit, others = []]) =>
    [name, ...others].map((spelling): [string, Unit] => [spelling, unit]),
  ),
);

const PREFIXES: Record<string, number> = {
  T: 12,
  G: 9,
  M: 6,
  meg: 6,
  Meg: 6,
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

export interface Suffix {
  exponent: number;
  /** Null for a lone prefix. */
  unit: Unit | null;
}

/** What stands behind a number: 'kΩ', 'mA', 'Hz' or only 'k'. Null if it is something else. */
export function readSuffix(text: string): Suffix | null {
  const alone = SPELLINGS.get(text);
  if (alone) return { exponent: 0, unit: alone };
  // The longest prefix first: 'meg' before 'm'.
  for (const length of [3, 1]) {
    const exponent = PREFIXES[text.slice(0, length)];
    if (exponent === undefined) continue;
    const rest = text.slice(length);
    if (rest === '') return { exponent, unit: null };
    // 'nf' is what many people type for nF, and nobody means femto by it.
    const unit = SPELLINGS.get(rest === 'f' ? 'F' : rest);
    if (unit) return { exponent, unit };
  }
  return null;
}

/** How a unit is written, or null if it has no name, as for V². */
export const nameOf = (unit: Unit): string | null =>
  sameUnit(unit, PURE) ? '' : (NAMED.find(([, named]) => sameUnit(named, unit))?.[0] ?? null);

const combine = (a: Unit | null, b: Unit | null): Unit | null =>
  a && b && [a[0] + b[0], a[1] + b[1], a[2] + b[2]];

export const multiply = (a: Quantity, b: Quantity): Quantity =>
  join(a, b, combine(a.unit, b.unit), (x, y) => x * y, times);

export const divide = (a: Quantity, b: Quantity): Quantity => multiply(a, power(b, pure(-1)));

/** The unit of a sum. A number without a unit takes the other's, as in '9V - 0.7'. */
function common(a: Quantity, b: Quantity): Unit | null {
  if (!a.unit || isPure(a)) return b.unit && !isPure(b) ? b.unit : a.unit && b.unit;
  if (!b.unit || isPure(b)) return a.unit;
  if (sameUnit(a.unit, b.unit)) return a.unit;
  const [first, second] = [nameOf(a.unit), nameOf(b.unit)];
  throw new CalculationError(
    first && second
      ? `${first} and ${second} cannot be added or compared.`
      : 'These are different kinds of values, which cannot be added.',
  );
}

export const add = (a: Quantity, b: Quantity): Quantity =>
  join(a, b, common(a, b), (x, y) => x + y, plus);

/** Two resistances side by side. */
export function parallel(a: Quantity, b: Quantity): Quantity {
  const sum = add(a, b);
  if (a.value === 0 && b.value === 0) return sum;
  return { ...divide(multiply(a, b), sum), unit: sum.unit };
}

export function power(base: Quantity, exponent: Quantity): Quantity {
  if (exponent.unit && !isPure(exponent)) {
    throw new CalculationError('An exponent has to be a plain number.');
  }
  const by = exponent.value;
  if (base.value === 0 && by < 0) throw new CalculationError('This divides by zero.');
  const { unit } = base;
  return join(
    base,
    exponent,
    unit && [unit[0] * by, unit[1] * by, unit[2] * by],
    (x, y) => x ** y,
    raised,
  );
}
