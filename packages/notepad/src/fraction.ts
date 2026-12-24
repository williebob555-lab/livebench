/** An exact number, always in lowest terms and with a positive denominator. */
export interface Fraction {
  over: bigint;
  under: bigint;
}

/** Beyond this, exact digits help nobody and only take time. */
const LARGEST = 10n ** 40n;

const size = (value: bigint): bigint => (value < 0n ? -value : value);

export function fraction(over: bigint, under = 1n): Fraction | null {
  if (under === 0n) return null;
  let [a, b] = [size(over), size(under)];
  while (b > 0n) [a, b] = [b, a % b];
  const divisor = under < 0n ? -a : a;
  const reduced = { over: over / divisor, under: under / divisor };
  return size(reduced.over) > LARGEST || reduced.under > LARGEST ? null : reduced;
}

export const ONE: Fraction = { over: 1n, under: 1n };

/** Reads decimal digits and a power of ten: ('4.7', 3) is 4700. */
export function decimal(digits: string, exponent: number): Fraction | null {
  if (Math.abs(exponent) > 40) return null;
  const [whole = '', part = ''] = digits.split('.');
  const shift = exponent - part.length;
  const value = BigInt(whole + part || '0');
  return shift >= 0
    ? fraction(value * 10n ** BigInt(shift))
    : fraction(value, 10n ** BigInt(-shift));
}

export const toNumber = ({ over, under }: Fraction): number => Number(over) / Number(under);

export const plus = (a: Fraction, b: Fraction): Fraction | null =>
  fraction(a.over * b.under + b.over * a.under, a.under * b.under);

export const times = (a: Fraction, b: Fraction): Fraction | null =>
  fraction(a.over * b.over, a.under * b.under);

/** Null where the result is not a fraction, as for most roots. */
export function raised(base: Fraction, exponent: Fraction): Fraction | null {
  if (exponent.under === 2n) {
    const [over, under] = [root(base.over), root(base.under)];
    if (over === null || under === null) return null;
    return raised({ over, under }, { over: exponent.over, under: 1n });
  }
  if (exponent.under !== 1n || size(exponent.over) > 64n) return null;
  const by = size(exponent.over);
  return exponent.over < 0n
    ? fraction(base.under ** by, base.over ** by)
    : fraction(base.over ** by, base.under ** by);
}

function root(value: bigint): bigint | null {
  if (value < 0n) return null;
  const near = BigInt(Math.round(Math.sqrt(Number(value))));
  return near * near === value ? near : null;
}
