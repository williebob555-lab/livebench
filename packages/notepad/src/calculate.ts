import { plainDigits } from '@livebench/ui/quantity';
import {
  add,
  CalculationError,
  divide,
  isPure,
  multiply,
  negate,
  parallel,
  power,
  pure,
  type Quantity,
  readSuffix,
  type Unit,
} from './quantity.ts';

export type LineResult =
  /** Only text, or a calculation that is still being typed. */
  | { kind: 'note' }
  | { kind: 'value'; quantity: Quantity }
  /** `mark` is short enough to stand beside the line. */
  | { kind: 'problem'; mark: string; text: string };

type Names = Map<string, Quantity>;

const NOTE: LineResult = { kind: 'note' };
const NAME = /^[\p{L}_][\p{L}\d_]*/u;

/** Calculates a page line by line. A line can use every name that a line above it gave a value. */
export function calculate(text: string): LineResult[] {
  const names: Names = new Map();
  return text.split('\n').map((line) => calculateLine(line, names));
}

function calculateLine(line: string, names: Names): LineResult {
  const assignment = /^\s*([\p{L}_][\p{L}\d_]*)\s*=(.*)$/u.exec(line);
  const [, name, assigned] = assignment ?? [];
  // 'Cut-off: 1/(…)' has its label before the colon.
  const source = assigned ?? line.replace(/^[^:]*\p{L}[^:]*:/u, '');
  try {
    const parser = new Parser(tokenize(source.replace(/=\s*$/, ''), names), names);
    const result = parser.run();
    if (!Number.isFinite(result.value)) {
      throw new CalculationError('The result is not a number, or it is too large.');
    }
    if (!name) return { kind: 'value', quantity: result };
    const quantity = {
      ...result,
      unit: result.unit && !isPure(result) ? result.unit : unitFor(name, result),
    };
    names.set(name, quantity);
    return { kind: 'value', quantity };
  } catch (error) {
    if (error instanceof UnknownName) {
      return {
        kind: 'problem',
        mark: `${error.name}?`,
        text: `No line above gives ${error.name} a value. Write one, such as ${error.name} = 10k.`,
      };
    }
    if (error instanceof CalculationError) {
      return { kind: 'problem', mark: '?', text: error.message };
    }
    if (error instanceof NotACalculation) return NOTE;
    throw error;
  }
}

/** The letters that everyone uses for these quantities. */
const LETTERS: Record<string, Unit> = {
  R: [1, -1, 0],
  C: [-1, 1, 1],
  L: [1, -1, 1],
  V: [1, 0, 0],
  U: [1, 0, 0],
  I: [0, 1, 0],
  P: [1, 1, 0],
  f: [0, 0, -1],
  t: [0, 0, 1],
};
const INDEX =
  /^(_\w+|\d+|in|out|max|min|ref|load|peak|rms|pp|th|cc|dd|ee|ss|be|ce|gs|ds|[abcdefgsz])?$/i;

/** 'R1 = 10k' means ohms. Other names, such as 'gain', leave the value as it is. */
function unitFor(name: string, { unit }: Quantity): Unit | null {
  const letter = LETTERS[name.slice(0, 1)];
  return letter && INDEX.test(name.slice(1)) ? letter : unit;
}

class NotACalculation extends Error {}
class UnknownName extends Error {
  constructor(name: string) {
    super();
    this.name = name;
  }
}

type Token =
  | { kind: 'number'; quantity: Quantity }
  | { kind: 'name'; name: string }
  | { kind: 'symbol'; symbol: string };

const SYMBOLS: Record<string, string> = {
  '×': '*',
  '·': '*',
  '÷': '/',
  '−': '-',
  '–': '-',
  '∥': '||',
  '[': '(',
  ']': ')',
};

function tokenize(source: string, names: Names): Token[] {
  const tokens: Token[] = [];
  let rest = source.trimStart();
  const take = (length: number) => {
    rest = rest.slice(length).trimStart();
  };
  while (rest) {
    const before = tokens.at(-1);
    const isExponent = before?.kind === 'symbol' && before.symbol === '^';
    const number = readNumber(rest, names, isExponent);
    const name = NAME.exec(rest)?.[0];
    if (number) {
      // Two numbers in a row are not a calculation: '2N3904', '100 uF 25 V'.
      if (tokens.at(-1)?.kind === 'number') throw new NotACalculation();
      tokens.push({ kind: 'number', quantity: number.quantity });
      take(number.length);
    } else if (name) {
      // '2πRC' is written without a space.
      const first = name.length > 1 && name.startsWith('π') ? 'π' : name;
      const factors = names.has(first) ? [] : [...first];
      // 'RC' is R times C, if both have a value. As one factor, so that √LC is what it looks like.
      if (factors.length > 1 && factors.every((letter) => names.has(letter))) {
        tokens.push({ kind: 'symbol', symbol: '(' });
        tokens.push(...factors.map((letter) => ({ kind: 'name' as const, name: letter })));
        tokens.push({ kind: 'symbol', symbol: ')' });
      } else tokens.push({ kind: 'name', name: first });
      take(first.length);
    } else {
      const found = /^(\|\||[-+*/^()²³%√×·÷−–∥[\]])/.exec(rest)?.[0];
      if (!found) throw new NotACalculation();
      tokens.push({ kind: 'symbol', symbol: SYMBOLS[found] ?? found });
      take(found.length);
    }
  }
  return tokens;
}

function readNumber(
  text: string,
  names: Names,
  isExponent: boolean,
): { quantity: Quantity; length: number } | null {
  // 4k7, 2R2 and 3V3: the letter stands where the decimal point would be.
  const infix = /^(\d+)([TGMkKmµμunpRV])(\d{1,2})(?![\d.])(\p{L}*)/u.exec(text);
  if (infix) {
    const [all, whole, letter = '', fraction, tail = ''] = infix;
    const suffix = readSuffix(letter + tail) ?? (letter === 'R' ? readSuffix(tail) : null);
    if (suffix) return { quantity: scaled(`${whole}.${fraction}`, suffix), length: all.length };
  }
  const plain =
    /^([1-9]\d{0,2}(?:,\d{3})+(?!\d)(?:\.\d+)?|\d+(?:[.,]\d+)?\.?|[.,]\d+)(?:[eE]([+-]?\d+))?/.exec(
      text,
    );
  if (!plain) return null;
  const [all, digits = '', exponent = '0'] = plain;
  const number = `${plainDigits(digits)}e${exponent}`;
  const [spaced = '', word = ''] = /^\s*([\p{L}][\p{L}\d_]*)/u.exec(text.slice(all.length)) ?? [];
  const suffix = word === '' ? null : readSuffix(word);
  // An exponent has no unit: 'I^2 R' is I² times R.
  if (!suffix || isExponent || meansName(word, spaced !== word, names))
    return { quantity: pure(Number(number)), length: all.length };
  return { quantity: scaled(number, suffix), length: all.length + spaced.length };
}

/**
 * Whether the word after a number is a name from a line above, and not a unit. Throws where it
 * could be either, because a wrong guess would look like a good result.
 */
function meansName(word: string, isApart: boolean, names: Names): boolean {
  if (!names.has(word)) return false;
  // Rarely meant as a prefix, but the usual names of a frequency and a period.
  if (word === 'f' || word === 'T') return true;
  // '47R' is a resistance, and '2 R' two times R.
  if (word === 'R' && isApart) return true;
  // '5V' and '20m' are values, whatever else has that name.
  if (word !== 'R' && !isApart) return false;
  throw new CalculationError(
    `${word} is a unit here and also a name from above. Write * before it to multiply${
      word === 'R' ? ', or Ω for ohms' : ', or no space for the unit'
    }.`,
  );
}

/** Through a decimal string, so that 4.7k is exactly 4700. */
function scaled(number: string, { exponent, unit }: { exponent: number; unit: Unit | null }) {
  const [digits, own = '0'] = number.split('e');
  return { value: Number(`${digits}e${Number(own) + exponent}`), unit };
}

const plain =
  (calculateValue: (value: number) => number) =>
  ({ value }: Quantity): Quantity =>
    pure(calculateValue(value));

const FUNCTIONS: Record<string, (x: Quantity) => Quantity> = {
  sqrt: (x) => power(x, pure(0.5)),
  abs: ({ value, unit }) => ({ value: Math.abs(value), unit }),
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

/**
 * From loose to tight: + −, × ÷, ||, factors without a sign between them, powers. So 1/2πRC is
 * 1/(2πRC), as it is meant in print.
 */
class Parser {
  readonly #tokens: Token[];
  readonly #names: Names;
  #at = 0;
  readonly #unknown: string[] = [];
  /** Whether an unknown name stands beside another word or number, as in a sentence. */
  #isSentence = false;
  #hasOperator = false;

  constructor(tokens: Token[], names: Names) {
    this.#tokens = tokens;
    this.#names = names;
  }

  run(): Quantity {
    let result: Quantity;
    try {
      result = this.#sum();
    } catch (error) {
      // With an unknown value in it, a complaint about units or zeros would be misleading.
      if (!(error instanceof CalculationError) || this.#unknown.length === 0) throw error;
      result = pure(Number.NaN);
      this.#at = this.#tokens.length;
    }
    if (this.#at < this.#tokens.length) throw new NotACalculation();
    const [unknown] = this.#unknown;
    if (unknown === undefined) return result;
    const hasParenthesis = this.#tokens.some((token) => 'symbol' in token && token.symbol === '(');
    if ((this.#isSentence && !hasParenthesis) || !this.#hasOperator) throw new NotACalculation();
    throw new UnknownName(unknown);
  }

  #accept(...symbols: string[]): string | null {
    const token = this.#tokens[this.#at];
    if (token?.kind !== 'symbol' || !symbols.includes(token.symbol)) return null;
    this.#at++;
    return token.symbol;
  }

  #operator(...symbols: string[]): string | null {
    const found = this.#accept(...symbols);
    if (found) this.#hasOperator = true;
    return found;
  }

  #sum(): Quantity {
    let left = this.#product();
    for (let sign = this.#operator('+', '-'); sign; sign = this.#operator('+', '-')) {
      const right = this.#product();
      left = add(left, sign === '+' ? right : negate(right));
    }
    return left;
  }

  #product(): Quantity {
    let left = this.#parallel();
    for (let sign = this.#operator('*', '/'); sign; sign = this.#operator('*', '/')) {
      const right = this.#parallel();
      left = sign === '*' ? multiply(left, right) : divide(left, right);
    }
    return left;
  }

  #parallel(): Quantity {
    let left = this.#factors();
    while (this.#operator('||')) left = parallel(left, this.#factors());
    return left;
  }

  #factors(): Quantity {
    if (this.#accept('-')) return negate(this.#factors());
    if (this.#accept('+')) return this.#factors();
    const unknownBefore = this.#unknown.length;
    let left = this.#power();
    let count = 1;
    while (this.#startsFactor()) {
      left = multiply(left, this.#power());
      count++;
    }
    if (count > 1 && this.#unknown.length > unknownBefore) this.#isSentence = true;
    return left;
  }

  #startsFactor(): boolean {
    const token = this.#tokens[this.#at];
    if (!token) return false;
    return token.kind !== 'symbol' || token.symbol === '(' || token.symbol === '√';
  }

  #power(): Quantity {
    let base = this.#value();
    for (let sign = this.#accept('²', '³', '%'); sign; sign = this.#accept('²', '³', '%')) {
      base = sign === '%' ? divide(base, pure(100)) : power(base, pure(sign === '²' ? 2 : 3));
    }
    if (!this.#operator('^')) return base;
    return power(base, this.#accept('-') ? negate(this.#power()) : this.#power());
  }

  #value(): Quantity {
    if (this.#accept('√')) return power(this.#value(), pure(0.5));
    if (this.#accept('(')) {
      const inside = this.#sum();
      // The end of the line closes what is still open, so results show while typing.
      if (!this.#accept(')') && this.#at < this.#tokens.length) throw new NotACalculation();
      return inside;
    }
    const token = this.#tokens[this.#at];
    if (!token || token.kind === 'symbol') throw new NotACalculation();
    this.#at++;
    return token.kind === 'number' ? token.quantity : this.#named(token.name);
  }

  #named(name: string): Quantity {
    const own = this.#names.get(name);
    if (own) return own;
    if (name === 'π' || name.toLowerCase() === 'pi') return pure(Math.PI);
    const next = this.#tokens[this.#at];
    const apply = FUNCTIONS[name.toLowerCase()];
    if (apply && next?.kind === 'symbol' && next.symbol === '(') return apply(this.#value());
    this.#unknown.push(name);
    return pure(1);
  }
}
