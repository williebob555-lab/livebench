import {
  add,
  CalculationError,
  multiply,
  parallel,
  power,
  pure,
  type Quantity,
} from './quantity.ts';

/**
 * A calculation as a tree. A difference is a sum with a factor of -1 in it, and a quotient a
 * product with a power of -1, so that there are fewer cases to turn around.
 */
export type Expression =
  /** `isDecimal` for a number to be written with a decimal point, and not as a fraction. */
  | { kind: 'number'; quantity: Quantity; isDecimal?: boolean }
  | { kind: 'name'; name: string }
  | { kind: 'pi' }
  | { kind: 'sum'; terms: Expression[] }
  | { kind: 'product'; factors: Expression[] }
  | { kind: 'power'; base: Expression; exponent: Expression }
  | { kind: 'parallel'; a: Expression; b: Expression }
  | { kind: 'call'; function: string; argument: Expression };

export const number = (value: number): Expression => ({ kind: 'number', quantity: pure(value) });
export const sum = (...terms: Expression[]): Expression => ({ kind: 'sum', terms });
export const product = (...factors: Expression[]): Expression => ({ kind: 'product', factors });
export const raise = (base: Expression, by: number | Expression): Expression => ({
  kind: 'power',
  base,
  exponent: typeof by === 'number' ? number(by) : by,
});
export const minus = (a: Expression, b: Expression): Expression => sum(a, product(number(-1), b));
export const over = (a: Expression, b: Expression): Expression => product(a, raise(b, -1));
export const call = (name: string, argument: Expression): Expression => ({
  kind: 'call',
  function: name,
  argument,
});

const plain =
  (calculate: (value: number) => number) =>
  ({ value }: Quantity): Quantity =>
    pure(calculate(value));

export const FUNCTIONS: Record<string, (x: Quantity) => Quantity> = {
  abs: (x) => (x.value < 0 ? multiply(pure(-1), x) : x),
  ln: plain(Math.log),
  log: plain(Math.log10),
  exp: plain(Math.exp),
  sin: plain(Math.sin),
  cos: plain(Math.cos),
  tan: plain(Math.tan),
  atan: plain(Math.atan),
  /** The decibels of a ratio of voltages. */
  db: plain((ratio) => 20 * Math.log10(ratio)),
};

export type Names = ReadonlyMap<string, Quantity>;

/** Every name in it has to have a value. */
export function evaluate(expression: Expression, names: Names): Quantity {
  const of = (part: Expression) => evaluate(part, names);
  switch (expression.kind) {
    case 'number':
      return expression.quantity;
    case 'pi':
      return pure(Math.PI);
    case 'name': {
      const value = names.get(expression.name);
      if (!value) throw new CalculationError(`${expression.name} has no value.`);
      return value;
    }
    case 'sum':
      return expression.terms.map(of).reduce(add);
    case 'product':
      return expression.factors.map(of).reduce(multiply);
    case 'power':
      return power(of(expression.base), of(expression.exponent));
    case 'parallel':
      return parallel(of(expression.a), of(expression.b));
    case 'call':
      return (FUNCTIONS[expression.function] ?? ((x) => x))(of(expression.argument));
  }
}

export function partsOf(expression: Expression): Expression[] {
  switch (expression.kind) {
    case 'sum':
      return expression.terms;
    case 'product':
      return expression.factors;
    case 'power':
      return [expression.base, expression.exponent];
    case 'parallel':
      return [expression.a, expression.b];
    case 'call':
      return [expression.argument];
    default:
      return [];
  }
}

/** The same expression with every number in it replaced. */
export function withNumbers(
  expression: Expression,
  replace: (number: Extract<Expression, { kind: 'number' }>) => Expression,
): Expression {
  const of = (part: Expression) => withNumbers(part, replace);
  switch (expression.kind) {
    case 'number':
      return replace(expression);
    case 'sum':
      return sum(...expression.terms.map(of));
    case 'product':
      return product(...expression.factors.map(of));
    case 'power':
      return raise(of(expression.base), of(expression.exponent));
    case 'parallel':
      return { kind: 'parallel', a: of(expression.a), b: of(expression.b) };
    case 'call':
      return call(expression.function, of(expression.argument));
    default:
      return expression;
  }
}

/** Every name, as often as it occurs. */
export const namesIn = (expression: Expression): string[] =>
  expression.kind === 'name' ? [expression.name] : partsOf(expression).flatMap(namesIn);

export const has = (expression: Expression, name: string): boolean =>
  namesIn(expression).includes(name);
