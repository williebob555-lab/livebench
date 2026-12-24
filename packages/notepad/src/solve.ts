import {
  call,
  type Expression,
  evaluate,
  has,
  minus,
  type Names,
  namesIn,
  number,
  over,
  product,
  raise,
  sum,
  withNumbers,
} from './expression.ts';
import { HALF } from './parse.ts';
import { pure, type Quantity } from './quantity.ts';
import { simplify } from './simplify.ts';

export interface Equation {
  left: Expression;
  right: Expression;
}

/**
 * What a name has to be for both sides to be equal. There can be several answers, and some may not
 * hold: `holds` tells. Null if it cannot be found by turning the equation around.
 */
export function solve({ left, right }: Equation, name: string): Expression[] | null {
  const times = [...namesIn(left), ...namesIn(right)].filter((found) => found === name).length;
  if (times === 0) return null;
  if (times === 1) {
    return has(left, name) ? isolate(left, right, name) : isolate(right, left, name);
  }
  return gather(minus(left, right), name);
}

/** Undoes what is done to the name, from the outside in, on both sides. */
function isolate(side: Expression, other: Expression, name: string): Expression[] | null {
  switch (side.kind) {
    case 'name':
      return [other];
    case 'sum': {
      const inner = side.terms.find((term) => has(term, name));
      const rest = side.terms.filter((term) => term !== inner);
      return inner ? isolate(inner, rest.reduce(minus, other), name) : null;
    }
    case 'product': {
      const inner = side.factors.find((factor) => has(factor, name));
      const rest = side.factors.filter((factor) => factor !== inner);
      return inner ? isolate(inner, rest.reduce(over, other), name) : null;
    }
    case 'parallel': {
      const [inner, rest] = has(side.a, name) ? [side.a, side.b] : [side.b, side.a];
      return isolate(inner, raise(minus(raise(other, -1), raise(rest, -1)), -1), name);
    }
    case 'power': {
      const { base, exponent } = side;
      if (has(exponent, name)) {
        return isolate(exponent, over(call('ln', other), call('ln', base)), name);
      }
      const root = raise(other, simplify(raise(exponent, -1)));
      const found = isolate(base, root, name);
      const power = exponent.kind === 'number' ? exponent.quantity.value : 0;
      if (Math.abs(power) > 1 && Math.abs(power % 2) === 1) {
        // The cube root of a negative number, which only works on the positive one.
        const opposite = product(
          number(-1),
          raise(product(number(-1), other), simplify(raise(exponent, -1))),
        );
        const second = isolate(base, opposite, name);
        return found && second && [...found, ...second];
      }
      const isEven =
        exponent.kind === 'number' &&
        exponent.quantity.exact?.under === 1n &&
        exponent.quantity.exact.over % 2n === 0n;
      if (!isEven) return found;
      const negative = isolate(base, product(number(-1), root), name);
      return found && negative && [...found, ...negative];
    }
    case 'call': {
      const undone = undo(side.function, other);
      return undone && isolate(side.argument, undone, name);
    }
    default:
      return null;
  }
}

function undo(name: string, value: Expression): Expression | null {
  switch (name) {
    case 'ln':
      return call('exp', value);
    case 'exp':
      return call('ln', value);
    case 'log':
      return raise(number(10), value);
    case 'db':
      return raise(number(10), over(value, number(20)));
    case 'atan':
      return call('tan', value);
    case 'tan':
      return call('atan', value);
    default:
      return null;
  }
}

/** A quotient of two polynomials in one name. Each list starts with the part without it. */
interface Ratio {
  above: Expression[];
  below: Expression[];
}

/** Brings a name that occurs several times together, if that gives x or x². */
function gather(difference: Expression, name: string): Expression[] | null {
  const parts = ratio(difference, name)?.above.map(simplify);
  while (parts?.length && isZero(parts.at(-1))) parts.pop();
  const [c, b, a, ...higher] = parts ?? [];
  if (!c || !b || higher.length > 0) return null;
  if (!a) return [over(product(number(-1), c), b)];
  if (isZero(c)) return [over(product(number(-1), b), a), number(0)];
  const root = raise(minus(raise(b, 2), product(number(4), a, c)), HALF);
  const twice = product(number(2), a);
  return [over(minus(root, b), twice), over(product(number(-1), sum(b, root)), twice)];
}

const isZero = (part: Expression | undefined): boolean =>
  part?.kind === 'number' && part.quantity.value === 0;

function ratio(expression: Expression, name: string): Ratio | null {
  if (!has(expression, name)) return { above: [expression], below: [number(1)] };
  switch (expression.kind) {
    case 'name':
      return { above: [number(0), number(1)], below: [number(1)] };
    case 'sum':
      return every(expression.terms, name)?.reduce(addRatios) ?? null;
    case 'product':
      return every(expression.factors, name)?.reduce(multiplyRatios) ?? null;
    case 'parallel': {
      const { a, b } = expression;
      return ratio(over(product(a, b), sum(a, b)), name);
    }
    case 'power': {
      const { exponent } = expression;
      const by = exponent.kind === 'number' ? exponent.quantity.value : Number.NaN;
      const base = ratio(expression.base, name);
      if (!base || !Number.isInteger(by) || by === 0 || Math.abs(by) > 4) return null;
      const upright = by > 0 ? base : { above: base.below, below: base.above };
      return Array.from({ length: Math.abs(by) }, () => upright).reduce(multiplyRatios);
    }
    default:
      return null;
  }
}

function every(parts: Expression[], name: string): Ratio[] | null {
  const ratios = parts.map((part) => ratio(part, name));
  return ratios.every((found) => found !== null) ? ratios : null;
}

const multiplyRatios = (a: Ratio, b: Ratio): Ratio => ({
  above: multiplied(a.above, b.above),
  below: multiplied(a.below, b.below),
});

const addRatios = (a: Ratio, b: Ratio): Ratio => ({
  above: added(multiplied(a.above, b.below), multiplied(b.above, a.below)),
  below: multiplied(a.below, b.below),
});

const added = (a: Expression[], b: Expression[]): Expression[] =>
  Array.from({ length: Math.max(a.length, b.length) }, (_, power) => {
    const [first, second] = [a[power], b[power]];
    return first && second ? sum(first, second) : (first ?? second ?? number(0));
  });

function multiplied(a: Expression[], b: Expression[]): Expression[] {
  const result: Expression[] = [];
  for (const [i, first] of a.entries()) {
    for (const [j, second] of b.entries()) {
      if (isZero(first) || isZero(second)) continue;
      const term = product(first, second);
      const before = result[i + j];
      result[i + j] = before ? sum(before, term) : term;
    }
  }
  return Array.from(result, (part) => part ?? number(0));
}

/** Whether both sides are equal with this value. Units do not matter here. */
export function holds({ left, right }: Equation, name: string, value: number, names: Names) {
  const bare = new Map<string, Quantity>(
    [...names].map(([known, { value }]) => [known, pure(value)]),
  );
  bare.set(name, pure(value));
  const [a, b] = [left, right].map((side) => evaluate(withoutUnits(side), bare).value);
  if (a === undefined || b === undefined) return false;
  // Zero on one side has no size to compare with, but the value itself does.
  return isClose(a, b) || (a * b === 0 && Math.abs(a - b) <= 1e-9 * Math.abs(value));
}

export const isClose = (a: number, b: number): boolean =>
  Math.abs(a - b) <= 1e-9 * Math.max(Math.abs(a), Math.abs(b));

export const withoutUnits = (expression: Expression): Expression =>
  withNumbers(expression, ({ quantity }) => ({
    kind: 'number',
    quantity: { ...quantity, unit: pure(1).unit },
  }));
