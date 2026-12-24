import { call, type Expression, number, product, raise, sum, withNumbers } from './expression.ts';
import { type Fraction, ONE, plus, raised, times } from './fraction.ts';
import { isPure, precisely, type Quantity } from './quantity.ts';
import { write } from './write.ts';

/** A product with a plain number in front, and each other factor once, with its exponent. */
interface Term {
  coefficient: Fraction;
  factors: Map<string, { base: Expression; exponent: Fraction }>;
}

const ZERO: Fraction = { over: 0n, under: 1n };
const MINUS_ONE: Fraction = { over: -1n, under: 1n };

/** Numbers grow too large only in calculations that nobody would call simple. */
class TooLarge extends Error {}
function kept(value: Fraction | null): Fraction {
  if (!value) throw new TooLarge();
  return value;
}

/**
 * The same formula in its shortest usual form: numbers in front, equal letters and equal terms
 * together, common factors in front of a sum, and no fractions within fractions.
 */
export function simplify(expression: Expression): Expression {
  try {
    const short = build(asTerm(expression));
    if (!hasDecimals(expression)) return short;
    // Who writes 0.7 V does not want to read 7/10.
    return withNumbers(short, (part) => {
      if (hasEnd(part.quantity)) return { ...part, isDecimal: true };
      // t / 0.7 and not 10 t / 7.
      const { exact } = part.quantity;
      const inverse = exact && precisely(kept(raised(exact, MINUS_ONE)));
      return inverse && hasEnd(inverse)
        ? raise({ kind: 'number', quantity: inverse, isDecimal: true }, -1)
        : part;
    });
  } catch (error) {
    if (error instanceof TooLarge) return expression;
    throw error;
  }
}

function hasDecimals(expression: Expression): boolean {
  let found = false;
  withNumbers(expression, (part) => {
    if (part.isDecimal && !Number.isInteger(part.quantity.value)) found = true;
    return part;
  });
  return found;
}

/** Whether its decimals end: 7/10, but not 1/3. */
function hasEnd({ exact }: Quantity): boolean {
  if (!exact) return false;
  let { under } = exact;
  for (const divisor of [2n, 5n]) while (under % divisor === 0n) under /= divisor;
  return under === 1n;
}

const exactly = (value: Fraction): Expression => ({
  kind: 'number',
  quantity: precisely(value),
});

const constant = (coefficient: Fraction): Term => ({ coefficient, factors: new Map() });

function single(base: Expression, exponent = ONE): Term {
  return { coefficient: ONE, factors: new Map([[write(base), { base, exponent }]]) };
}

function asTerm(expression: Expression): Term {
  switch (expression.kind) {
    case 'number': {
      const { quantity } = expression;
      return quantity.exact && isPure(quantity) ? constant(quantity.exact) : single(expression);
    }
    case 'product':
      return expression.factors.map(asTerm).reduce(combined, constant(ONE));
    case 'sum':
      return collected(expression.terms.flatMap(termsOf));
    case 'power': {
      const exponent = asTerm(expression.exponent);
      const base = asTerm(expression.base);
      if (exponent.factors.size > 0) return single(raise(build(base), build(exponent)));
      return toPower(base, exponent.coefficient);
    }
    case 'parallel':
      return single({ kind: 'parallel', a: simplify(expression.a), b: simplify(expression.b) });
    case 'call':
      return single(call(expression.function, simplify(expression.argument)));
    default:
      return single(expression);
  }
}

const termsOf = (expression: Expression): Term[] =>
  expression.kind === 'sum' ? expression.terms.flatMap(termsOf) : [asTerm(expression)];

function combined(a: Term, b: Term): Term {
  const factors = new Map(a.factors);
  for (const [key, { base, exponent }] of b.factors) {
    const together = kept(plus(factors.get(key)?.exponent ?? ZERO, exponent));
    if (together.over === 0n) factors.delete(key);
    else factors.set(key, { base, exponent: together });
  }
  return { coefficient: kept(times(a.coefficient, b.coefficient)), factors };
}

function toPower(base: Term, exponent: Fraction): Term {
  const factors = new Map(
    [...base.factors].map(([key, factor]) => [
      key,
      { ...factor, exponent: kept(times(factor.exponent, exponent)) },
    ]),
  );
  const isOne = base.coefficient.over === base.coefficient.under;
  const coefficient = isOne ? ONE : raised(base.coefficient, exponent);
  if (coefficient) return { coefficient, factors };
  // √2 stays as it is.
  return combined({ coefficient: ONE, factors }, single(exactly(base.coefficient), exponent));
}

/** Adds terms with the same letters, and takes out what all of them share. */
function collected(terms: Term[]): Term {
  const alike = new Map<string, Term>();
  for (const term of terms) {
    const key = [...term.factors].map(
      ([name, { exponent }]) => `${name}^${exponent.over}/${exponent.under}`,
    );
    const id = key.sort().join('·');
    const coefficient = kept(plus(alike.get(id)?.coefficient ?? ZERO, term.coefficient));
    alike.set(id, { ...term, coefficient });
  }
  const left = [...alike.values()].filter(({ coefficient }) => coefficient.over !== 0n);
  const [first, ...others] = left;
  if (!first) return constant(ZERO);
  if (others.length === 0) return first;

  const shared = constant(ONE);
  for (const key of new Set(left.flatMap(({ factors }) => [...factors.keys()]))) {
    const found = left.map(({ factors }) => factors.get(key));
    const base = found.find(Boolean)?.base;
    const least = found.map((factor) => factor?.exponent ?? ZERO).reduce(smaller);
    if (base && least.over !== 0n) shared.factors.set(key, { base, exponent: least });
  }
  // V − Vled, and not −Vled + V.
  const allNegative = left.every(({ coefficient }) => coefficient.over < 0n);
  if (allNegative) shared.coefficient = MINUS_ONE;
  const inverse = toPower(shared, MINUS_ONE);
  const inside = left.map((term) => combined(term, inverse));
  const ordered = [
    ...inOrder(inside.filter(({ coefficient }) => coefficient.over > 0n)),
    ...inside.filter(({ coefficient }) => coefficient.over < 0n),
  ];
  return combined(shared, single(sum(...ordered.map(build))));
}

/** R1 + R2, whichever came first. Everything but names stays in its order. */
function inOrder(terms: Term[]): Term[] {
  const nameOf = (term: Term): string | null => {
    const built = build(term);
    return built.kind === 'name' ? built.name : null;
  };
  if (!terms.every(nameOf)) return terms;
  return terms.toSorted((a, b) =>
    (nameOf(a) ?? '').localeCompare(nameOf(b) ?? '', 'en', { numeric: true }),
  );
}

const smaller = (a: Fraction, b: Fraction): Fraction =>
  a.over * b.under <= b.over * a.under ? a : b;

function build(term: Term): Expression {
  const { coefficient, factors } = turned(underOneRoot(term));
  const parts = [...factors.values()].map(({ base, exponent }) =>
    exponent.over === exponent.under ? base : raise(base, exactly(exponent)),
  );
  // π belongs to the number in front of it, and R C ln(2) reads better than ln(2) R C.
  const place = (part: Expression) => (isPi(part) ? 0 : part.kind === 'call' ? 2 : 1);
  parts.sort((a, b) => place(a) - place(b));
  if (coefficient.over !== coefficient.under) parts.unshift(exactly(coefficient));
  const [only] = parts;
  return parts.length === 1 && only ? only : parts.length === 0 ? number(1) : product(...parts);
}

/** √P / √R is √(P / R). */
function underOneRoot(term: Term): Term {
  const roots = [...term.factors].filter(
    ([, { exponent }]) => exponent.under === 2n && exponent.over * exponent.over === 1n,
  );
  if (roots.length < 2) return term;
  const factors = new Map(term.factors);
  let inside = constant(ONE);
  for (const [key, { base, exponent }] of roots) {
    factors.delete(key);
    inside = combined(inside, asTerm(raise(base, Number(exponent.over))));
  }
  const root = single(build(inside), { over: 1n, under: 2n });
  return combined({ coefficient: term.coefficient, factors }, root);
}

const isPi = (part: Expression): boolean =>
  part.kind === 'pi' || (part.kind === 'power' && part.base.kind === 'pi');

/** −a / (b − c) is a / (c − b). */
function turned(term: Term): Term {
  if (term.coefficient.over > 0n) return term;
  for (const [key, { base, exponent }] of term.factors) {
    if (base.kind !== 'sum' || exponent.under !== 1n || exponent.over % 2n === 0n) continue;
    const terms = base.terms.map((part) => combined(constant(MINUS_ONE), asTerm(part)));
    if (!terms.some(({ coefficient }) => coefficient.over > 0n)) continue;
    const factors = new Map(term.factors);
    factors.delete(key);
    const flipped = collected(terms);
    return combined(
      { coefficient: kept(times(term.coefficient, MINUS_ONE)), factors },
      toPower(flipped, exponent),
    );
  }
  return term;
}
