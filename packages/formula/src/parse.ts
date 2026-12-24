import { plainDigits } from '@livebench/ui/quantity';
import {
  call,
  type Expression,
  FUNCTIONS,
  minus,
  number,
  over,
  product,
  raise,
  sum,
} from './expression.ts';
import { decimal, fraction } from './fraction.ts';
import {
  CalculationError,
  precisely,
  pure,
  type Quantity,
  readSuffix,
  type Suffix,
  type Unit,
} from './quantity.ts';
import { REFERENCE } from './reference.ts';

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
  /^(_\w+|\d+|in|out|max|min|ref|load|led|bat|peak|rms|pp|th|cc|dd|ee|ss|be|ce|gs|ds|[abcdefgsz])?$/i;

/** The unit that a name stands for by itself: 'R1' is in ohms. Null for names such as 'gain'. */
export function unitOf(name: string): Unit | null {
  const letter = LETTERS[name.slice(0, 1)];
  return letter && INDEX.test(name.slice(1)) ? letter : null;
}

/** Products that everyone writes without a sign: V=IR, P=IV, 2πRC, 2πfC. */
const PRODUCTS = /^(IR|RI|IV|VI|UI|IU|CR|CL|CV|CU|LI|IRt|VIt|IVt|[fω]?(RC|LC)|[fω][RLC])$/;

/** Not a calculation, but a note, or one that is still being typed. */
export class NotACalculation extends Error {}

const NAME = /^[\p{L}_][\p{L}\d_]*/u;
/** A word behind a number that goes on with a dot is a part, as in '2 R.V', and no unit. */
const BEHIND = /^(\s*)(\p{L}[\p{L}\d_]*)(?!\.\p{L}|[\p{L}\d_])/u;

export interface Reading {
  expression: Expression;
  /** Whether it has any sign of a calculation, and not only one word or number. */
  hasOperator: boolean;
  /** Whether it reads like words in a row. */
  isSentence: boolean;
  hasDivision: boolean;
}

export interface Context {
  /** Names that have a value anywhere on the page. */
  known: { has(name: string): boolean };
  /** Those that have it from a line above. */
  above?: { has(name: string): boolean };
  /** Letters that are names here, also behind a number where they could be a unit. */
  letters?: ReadonlySet<string>;
  /** All of the calculation that is being read. */
  source?: string;
}

type Token =
  | { kind: 'number'; quantity: Quantity; isFraction?: boolean }
  | { kind: 'name'; name: string }
  | { kind: 'symbol'; symbol: string };

const SYMBOLS: Record<string, string> = {
  '×': '*',
  '·': '*',
  '÷': '/',
  '⁄': '/',
  '−': '-',
  '–': '-',
  '∥': '||',
  '[': '(',
  ']': ')',
};

export function parse(source: string, context: Context): Reading {
  return new Parser(tokenize(source, { ...context, source }), context).run();
}

/** '1½' becomes '1 1/2'. */
const spellFractions = (source: string): string =>
  source.replace(/(\d?)([¼-¾⅓-⅞])/gu, (_, whole: string, sign: string) => {
    const spelled = sign.normalize('NFKD').replace('\u2044', '/');
    return `${whole && `${whole} `}${spelled} `;
  });

function tokenize(source: string, context: Context): Token[] {
  const { known } = context;
  const tokens: Token[] = [];
  let rest = spellFractions(source).trimStart();
  const take = (length: number) => {
    rest = rest.slice(length).trimStart();
  };
  while (rest) {
    const before = tokens.at(-1);
    const sign = before?.kind === 'symbol' ? before.symbol : '';
    const ratio = sign === '^' || sign === '/' ? null : readFraction(rest, context);
    const found = ratio ?? readNumber(rest, context, sign === '^');
    const reference = REFERENCE.exec(rest)?.[0];
    const name = NAME.exec(rest)?.[0];
    if (found) {
      // Two numbers in a row are not a calculation: '2N3904', '100 uF 25 V'.
      if (before?.kind === 'number') throw new NotACalculation();
      tokens.push({ kind: 'number', quantity: found.quantity, isFraction: ratio !== null });
      take(found.length);
    } else if (reference) {
      tokens.push({ kind: 'name', name: reference });
      take(reference.length);
    } else if (name) {
      // '2πRC' is written without a space.
      const first = name.length > 1 && name.startsWith('π') ? 'π' : name;
      const letters = [...first];
      const isProduct =
        letters.length > 1 &&
        !known.has(first) &&
        (PRODUCTS.test(first) || letters.every((letter) => known.has(letter)));
      if (isProduct) {
        const names = letters.map((letter) => ({ kind: 'name' as const, name: letter }));
        // √LC is the root of both, but in ½CV² only V is squared.
        const isTogether = !/^\s*[\^²³]/.test(rest.slice(first.length));
        if (isTogether) tokens.push({ kind: 'symbol', symbol: '(' });
        tokens.push(...names);
        if (isTogether) tokens.push({ kind: 'symbol', symbol: ')' });
      } else tokens.push({ kind: 'name', name: first });
      take(first.length);
    } else {
      const symbol = /^(\|\||[-+*/^()²³%√×·÷⁄−–∥[\]])/.exec(rest)?.[0];
      if (!symbol) throw new NotACalculation();
      tokens.push({ kind: 'symbol', symbol: SYMBOLS[symbol] ?? symbol });
      take(symbol.length);
    }
  }
  return tokens;
}

type Found = { quantity: Quantity; length: number };

/**
 * '3/4', '1 1/2' and '1/4 W': one number, if it is written closely and stands apart from what
 * follows. So '1/2 C V²' is half of C V², and '1/2πRC' still one divided by all of it.
 */
function readFraction(text: string, context: Context): Found | null {
  const written = /^(?:(\d+)\s+)?(\d+)[/⁄](\d+)(?![\d.,/⁄(\p{L}]|\s*[\^²³])/u.exec(text);
  if (!written) return null;
  const [all, whole = '0', top = '', bottom = ''] = written;
  const under = BigInt(bottom);
  const value = fraction(BigInt(whole) * under + BigInt(top), under);
  if (!value) return null;
  const [spaced = '', space, word = ''] = BEHIND.exec(text.slice(all.length)) ?? [];
  const suffix = space && word ? readSuffix(word) : null;
  if (!suffix?.unit || meansName(word, suffix, text.slice(all.length), context)) {
    return { quantity: precisely(value), length: all.length };
  }
  // Nobody means a fraction of a hertz by '1/50 Hz', but the time of one cycle.
  if (/hz$/i.test(word)) return null;
  const scale = decimal('1', suffix.exponent);
  const exact = scale && fraction(value.over * scale.over, value.under * scale.under);
  return exact && { quantity: precisely(exact, suffix.unit), length: all.length + spaced.length };
}

function readNumber(text: string, context: Context, isExponent: boolean): Found | null {
  // 4k7, 2R2 and 3V3: the letter stands where the decimal point would be.
  const infix = /^(\d+)([TGMkKmµμunpRV])(\d{1,2})(?![\d.])(\p{L}*)/u.exec(text);
  if (infix) {
    const [all, whole, letter = '', part, tail = ''] = infix;
    const suffix = readSuffix(letter + tail) ?? (letter === 'R' ? readSuffix(tail) : null);
    if (suffix) return { quantity: scaled(`${whole}.${part}`, 0, suffix), length: all.length };
  }
  const plain =
    /^([1-9]\d{0,2}(?:,\d{3})+(?!\d)(?:\.\d+)?|\d+(?:[.,]\d+)?\.?|[.,]\d+)(?:[eE]([+-]?\d+))?/.exec(
      text,
    );
  if (!plain) return null;
  const [all, digits = '', exponent = '0'] = plain;
  const [spaced = '', , word = ''] = BEHIND.exec(text.slice(all.length)) ?? [];
  const suffix = word === '' ? null : readSuffix(word);
  // An exponent has no unit: 'I^2 R' is I² times R.
  const isUnit = suffix && !isExponent && !meansName(word, suffix, text.slice(all.length), context);
  return {
    quantity: scaled(
      plainDigits(digits),
      Number(exponent),
      isUnit ? suffix : { exponent: 0, unit: pure(1).unit },
    ),
    length: all.length + (isUnit ? spaced.length : 0),
  };
}

/** Letters that are a quantity in most formulas, and also a unit or a prefix. */
const TWO_MEANINGS = new Set(['R', 'V', 'f', 'T']);

/**
 * Whether the word after a number is a name from another line, and not a unit. `rest` begins with
 * the word, or with the space before it. Throws where it could be either, because a wrong guess
 * would look like a good result.
 */
function meansName(
  word: string,
  suffix: Suffix,
  rest: string,
  { known, above, letters, source = '' }: Context,
): boolean {
  if (letters?.has(word)) return true;
  const isApart = /^\s/.test(rest);
  const after = rest.trimStart().slice(word.length);
  // '2 V²' and '0.7 R C' are formulas. '3 A R' can only be a current times R.
  const isFactor = /^\s*[\^²³√(\p{L}]/u.test(after);
  if (isApart && isFactor && (TWO_MEANINGS.has(word) || !suffix.unit)) return true;
  // Nobody means femto by it, but a frequency.
  if (word === 'f') return true;
  if (word === 'T' && known.has(word)) return true;
  if (word === 'R') {
    // '2 R * I' is a formula, and '47R * I' a value times I. '2R I' could be either.
    if (isApart && /^\s*\*\s*[\p{L}(]/u.test(after)) return true;
    if (!isApart && isFactor) throw new CalculationError(twoMeanings(word));
  }
  // In 'Vbat = 9 V' the V is a unit, even if a line below is about some V.
  const isWhole = VALUE_ONLY.test(source);
  const isName = isWhole
    ? above?.has(word)
    : known.has(word) || (isApart && standsAlone(word, source));
  // '47R' is a resistance, and '2 R' two times R.
  if (word === 'R' && isApart) return isName || known.has(word);
  // '5V' and '20m' are values, whatever else has that name.
  if ((word !== 'R' && !isApart) || !isName) return false;
  throw new CalculationError(twoMeanings(word));
}

const twoMeanings = (word: string): string =>
  `${word} could be a unit or a name here. Write * before it to multiply${
    word === 'R' ? ', or Ω for ohms' : ', or no space for the unit'
  }.`;

const VALUE_ONLY = /^\s*[-+−]?[\d.,/\s]+\p{L}+\s*$/u;

/** Whether the word is also in the formula without a number before it. */
const standsAlone = (word: string, source: string): boolean =>
  [...source.matchAll(/(\d\s*)?(?<![\p{L}\d_.])[\p{L}_][\p{L}\d_]*/gu)].some(
    ([found, number]) => number === undefined && found === word,
  );

function scaled(digits: string, exponent: number, suffix: Suffix): Quantity {
  const power = exponent + suffix.exponent;
  const exact = decimal(digits, power);
  // Through a decimal string, so that 4.7k is exactly 4700.
  return { value: Number(`${digits}e${power}`), unit: suffix.unit, exact };
}

/** Whether a name looks like one in a formula: 'x', 'R1', 'Vout', but not 'battery'. */
const isSymbolic = (name: string): boolean =>
  name.length === 1 || /[\d_]/.test(name) || unitOf(name) !== null;

/**
 * From loose to tight: + −, × ÷, ||, factors without a sign between them, powers. So 1/2πRC is
 * 1/(2πRC), as it is meant in print.
 */
class Parser {
  readonly #tokens: Token[];
  readonly #known: Context['known'];
  #at = 0;
  #hasOperator = false;
  #isSentence = false;
  readonly #percentages = new Set<Expression>();

  constructor(tokens: Token[], { known }: Context) {
    this.#tokens = tokens;
    this.#known = known;
  }

  run(): Reading {
    const expression = this.#sum();
    if (this.#at < this.#tokens.length) throw new NotACalculation();
    return {
      expression,
      hasOperator: this.#hasOperator,
      isSentence: this.#isSentence,
      hasDivision: this.#tokens.some((token) =>
        token.kind === 'number' ? token.isFraction : 'symbol' in token && token.symbol === '/',
      ),
    };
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

  #sum(): Expression {
    let left = this.#product();
    for (let sign = this.#operator('+', '-'); sign; sign = this.#operator('+', '-')) {
      const right = this.#product();
      if (this.#percentages.has(right)) {
        // '9V - 10%' takes a tenth of the 9 V away, as on every calculator.
        const share = sign === '+' ? sum(number(1), right) : minus(number(1), right);
        left = product(left, share);
      } else left = sign === '+' ? sum(left, right) : minus(left, right);
    }
    return left;
  }

  #product(): Expression {
    let left = this.#parallel();
    for (let sign = this.#operator('*', '/'); sign; sign = this.#operator('*', '/')) {
      const right = this.#parallel();
      left = sign === '*' ? product(left, right) : over(left, right);
    }
    return left;
  }

  #parallel(): Expression {
    let left = this.#factors();
    while (this.#operator('||')) left = { kind: 'parallel', a: left, b: this.#factors() };
    return left;
  }

  #factors(): Expression {
    if (this.#accept('-')) return product(number(-1), this.#factors());
    if (this.#accept('+')) return this.#factors();
    const factors = [this.#power()];
    while (this.#startsFactor()) factors.push(this.#power());
    const [only] = factors;
    if (only && factors.length === 1) return only;
    if (factors.some((factor) => factor.kind === 'name' && this.#isWord(factor.name))) {
      this.#isSentence = true;
    }
    return product(...factors);
  }

  #isWord = (name: string): boolean => !this.#known.has(name) && !isSymbolic(name);

  #startsFactor(): boolean {
    const token = this.#tokens[this.#at];
    if (!token) return false;
    return token.kind !== 'symbol' || token.symbol === '(' || token.symbol === '√';
  }

  #power(): Expression {
    let base = this.#value();
    for (let sign = this.#accept('²', '³', '%'); sign; sign = this.#accept('²', '³', '%')) {
      base = sign === '%' ? over(base, number(100)) : raise(base, sign === '²' ? 2 : 3);
      if (sign === '%') this.#percentages.add(base);
    }
    if (!this.#operator('^')) return base;
    return raise(base, this.#accept('-') ? product(number(-1), this.#power()) : this.#power());
  }

  #value(): Expression {
    if (this.#accept('√')) return raise(this.#value(), HALF);
    if (this.#accept('(')) {
      const inside = this.#sum();
      // The end of the line closes what is still open, so results show while typing.
      if (!this.#accept(')') && this.#at < this.#tokens.length) throw new NotACalculation();
      return inside;
    }
    const token = this.#tokens[this.#at];
    if (!token || token.kind === 'symbol') throw new NotACalculation();
    this.#at++;
    if (token.kind === 'number') {
      return { kind: 'number', quantity: token.quantity, isDecimal: !token.isFraction };
    }
    return this.#named(token.name);
  }

  #named(name: string): Expression {
    if (this.#known.has(name)) return { kind: 'name', name };
    const word = name.toLowerCase();
    if (name === 'π' || word === 'pi') return { kind: 'pi' };
    const next = this.#tokens[this.#at];
    const isApplied = next?.kind === 'symbol' && next.symbol === '(';
    if (isApplied && word === 'sqrt') return raise(this.#value(), HALF);
    if (isApplied && word in FUNCTIONS) return call(word, this.#value());
    // '0.7 R C ln 2'
    if (next?.kind === 'number' && (word === 'ln' || word === 'log')) {
      return call(word, this.#value());
    }
    return { kind: 'name', name };
  }
}

export const HALF: Expression = {
  kind: 'number',
  quantity: precisely({ over: 1n, under: 2n }),
};
