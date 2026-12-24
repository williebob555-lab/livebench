import {
  add,
  CalculationError,
  type Context,
  type Equation,
  type Expression,
  evaluate,
  formatResult,
  holds,
  isClose,
  isPure,
  isReference,
  NotACalculation,
  nameOf,
  namesIn,
  parse,
  partsOf,
  pure,
  type Quantity,
  type Reading,
  sameUnit,
  simplify,
  solve,
  unitOf,
  withoutUnits,
  write,
} from '@livebench/formula';

/** Where references such as 'LED1.V' get their values. */
export interface PartValues {
  /** The value, or why there is none. Null if it is not about a part at all, but only text. */
  read(name: string): { quantity: Quantity } | { problem: string } | null;
}

export type LineResult =
  /** Only text, or a calculation that is still being typed. */
  | { kind: 'note' }
  | ValueResult
  /** A formula turned around: 'I = V / R'. */
  | { kind: 'formula'; text: string; others?: string[] }
  /** A formula without values, which can be turned around for any of these names. */
  | { kind: 'choice'; names: string[] }
  /** An equation in which everything is known. */
  | { kind: 'check'; isEqual: boolean; text: string }
  /** `mark` is short enough to stand beside the line. */
  | { kind: 'problem'; mark: string; text: string };

export interface ValueResult {
  kind: 'value';
  quantity: Quantity;
  /** What an equation was solved for. */
  name?: string;
  /** Other values that solve it too. */
  others?: Quantity[];
  /** The calculation as the notepad understood it. */
  reading?: string;
  /** For a result that is better known as a fraction. */
  isFraction?: boolean;
}

interface Definition {
  line: number;
  name: string;
  quantity: Quantity;
  /** Found by solving an equation, and not written down as a value. */
  isSolved: boolean;
}

const NOTE: LineResult = { kind: 'note' };
const NAME = /^[\p{L}_][\p{L}\d_]*$/u;
/** Each pass lets values travel one formula further up the page. */
const MOST_PASSES = 40;

/**
 * Calculates a page. A line can use every name that another line gives a value: the nearest one
 * above it, or if there is none, the first one below. So a formula can stand before its values.
 * Lines without an empty one in between belong together, and their values go before all others, so
 * that several problems on one page can use the same letters.
 */
export function calculate(text: string, parts: PartValues = { read: () => null }): LineResult[] {
  const lines = text.split('\n');
  let block = 0;
  const blocks = lines.map((line) => (line.trim() ? block : ++block));
  let known: Definition[] = [];
  let results: LineResult[] = [];
  for (let pass = 0; pass < MOST_PASSES; pass++) {
    const found: Definition[] = [];
    results = lines.map((line, index) => {
      const scope = new Scope(
        found,
        known.filter((definition) => definition.line > index),
        ({ line }) => blocks[line] === blocks[index],
        parts,
      );
      const { result, defines } = readLine(line, scope);
      if (defines) found.push({ line: index, ...defines });
      return result;
    });
    if (isSame(found, known)) return results;
    const before = known;
    known = found;
    // Lines that need each other's results never come to an end.
    if (pass === MOST_PASSES - 1) {
      for (const definition of found) {
        if (before.some((other) => isSame([other], [definition]))) continue;
        results[definition.line] = {
          kind: 'problem',
          mark: '?',
          text: `${definition.name} depends on itself through other lines.`,
        };
      }
    }
  }
  return results;
}

const isSame = (a: Definition[], b: Definition[]): boolean =>
  a.length === b.length &&
  a.every(({ line, name, quantity }, index) => {
    const other = b[index];
    return line === other?.line && name === other.name && quantity.value === other.quantity.value;
  });

/** The names that one line can use. */
class Scope {
  readonly above = new Map<string, Definition>();
  readonly all = new Map<string, Definition>();
  readonly values = new Map<string, Quantity>();

  /** Names with a value that is written down among the lines around it. */
  readonly #near = new Set<string>();
  readonly #parts: PartValues;

  constructor(
    above: Definition[],
    below: Definition[],
    isNear: (definition: Definition) => boolean,
    parts: PartValues,
  ) {
    this.#parts = parts;
    const isFar = (definition: Definition) => !isNear(definition);
    // The later ones replace the earlier ones.
    const order = [
      ...below.filter(isFar).reverse(),
      ...above.filter(isFar),
      ...below.filter(isNear).reverse(),
      ...above.filter(isNear),
    ];
    for (const definition of order) this.all.set(definition.name, definition);
    for (const definition of above) this.above.set(definition.name, definition);
    for (const [name, { quantity }] of this.all) this.values.set(name, quantity);
    for (const { name, isSolved } of [...above, ...below].filter(isNear)) {
      if (!isSolved) this.#near.add(name);
    }
  }

  isGivenNear(name: string): boolean {
    return this.#near.has(name) || (isReference(name) && this.values.has(name));
  }

  /** Looks up what the calculation takes from parts. Says so if there is nothing to be had. */
  readParts(...expressions: Expression[]): void {
    for (const name of unique(expressions.flatMap(namesIn))) {
      const found = isReference(name) && !this.values.has(name) ? this.#parts.read(name) : null;
      if (!found) continue;
      if ('quantity' in found) {
        this.values.set(name, found.quantity);
        continue;
      }
      const error = new CalculationError(found.problem);
      error.mark = `${name}?`;
      throw error;
    }
  }

  context(letters?: ReadonlySet<string>): Context {
    const known = {
      has: (name: string) =>
        this.values.has(name) || (isReference(name) && this.#parts.read(name) !== null),
    };
    return { known, above: this.above, ...(letters && { letters }) };
  }
}

interface Read {
  result: LineResult;
  defines?: Omit<Definition, 'line'>;
}

function readLine(line: string, scope: Scope): Read {
  // 'Cut-off: 1/(…)' has its label before the colon.
  const source = line.replace(/^[^:=]*\p{L}[^:=]*:/u, '').replace(/^\s*solve\s+/i, '');
  try {
    const sides = source.replace(/=\s*$/, '').split('=');
    const [left = '', right] = sides;
    if (sides.length > 2) return { result: NOTE };
    return right === undefined
      ? { result: calculated(left, scope) }
      : readEquation(left, right, scope);
  } catch (error) {
    if (error instanceof CalculationError) {
      return { result: { kind: 'problem', mark: error.mark, text: error.message } };
    }
    if (error instanceof NotACalculation) return { result: NOTE };
    throw error;
  }
}

function calculated(source: string, scope: Scope): LineResult {
  const reading = parse(source, scope.context());
  if (!reading.isSentence) scope.readParts(reading.expression);
  const [unknown] = unknownIn(reading.expression, scope);
  if (unknown === undefined) return resultOf(reading, scope);
  if (reading.isSentence || !reading.hasOperator) return NOTE;
  return {
    kind: 'problem',
    mark: `${unknown}?`,
    text: `No line gives ${unknown} a value. Write one, such as ${unknown} = 10k.`,
  };
}

function resultOf({ expression, hasOperator, hasDivision }: Reading, scope: Scope): ValueResult {
  const quantity = finite(evaluate(expression, scope.values));
  const { exact } = quantity;
  const isFraction =
    hasDivision && isPure(quantity) && exact != null && exact.under > 1n && exact.under < 10_000n;
  return {
    kind: 'value',
    quantity,
    ...(hasOperator && { reading: write(expression) }),
    ...(isFraction && { isFraction }),
  };
}

function finite(quantity: Quantity): Quantity {
  if (Number.isFinite(quantity.value)) return quantity;
  throw new CalculationError('The result is not a number, or it is too large.');
}

const unique = (names: string[]): string[] => [...new Set(names)];

const unknownIn = (expression: Expression, scope: Scope): string[] =>
  unique(namesIn(expression)).filter((name) => !scope.values.has(name));

function readEquation(leftSource: string, rightSource: string, scope: Scope): Read {
  const asked = /^(.*\S)\s+for\s+([\p{L}_][\p{L}\d_]*)\s*$/u.exec(rightSource);
  const wanted = asked?.[2];
  const source = asked?.[1] ?? rightSource;
  const read = (letters?: ReadonlySet<string>) => {
    const context = scope.context(letters);
    const [left, right] = [parse(leftSource, context), parse(source, context)];
    return { left, right };
  };
  // '2 R' is only 2 Ω where nothing says that R is a name.
  let { left, right } = read(wanted ? new Set([wanted]) : undefined);
  if (left.isSentence || right.isSentence) return { result: NOTE };
  scope.readParts(left.expression, right.expression);
  const target = NAME.test(leftSource.trim()) ? leftSource.trim() : null;

  // Where the lines around it give all but one, that one is asked for, whatever it is elsewhere.
  const sides = toEquation(left, right);
  const open = unique([...namesIn(sides.left), ...namesIn(sides.right)]).filter(
    (name) => !scope.isGivenNear(name),
  );
  const [missing] = open;
  if (
    wanted === undefined &&
    target &&
    scope.isGivenNear(target) &&
    open.length === 1 &&
    missing !== undefined
  ) {
    return solveFor(missing, sides, scope);
  }

  if (wanted === undefined && target) {
    const unknown = unknownIn(right.expression, scope);
    if (unknown.length === 0) {
      const given = scope.all.get(target);
      const solved = solvedIn(right.expression, scope);
      const [only] = solved;
      // 'V = IR' above 'V = 5': the value is written down, so the formula is there for the rest.
      const isGiven = given && !given.isSolved && !scope.above.has(target);
      if (!isGiven || solved.length !== 1 || only === undefined)
        return assign(target, right, scope);
      return solveFor(only, toEquation(left, right), scope);
    }
    // 'R = red' and 'Q1 = BC547' are notes.
    if (right.expression.kind === 'name') return { result: NOTE };
  }

  const equation = toEquation(left, right);
  const names = unique([...namesIn(equation.left), ...namesIn(equation.right)]);
  if (wanted !== undefined) {
    if (names.includes(wanted)) return solveFor(wanted, equation, scope);
    throw new CalculationError(`${wanted} is not in this equation.`);
  }
  const unknown = names.filter((name) => !scope.values.has(name));
  if (unknown.length > 1) {
    return { result: { kind: 'choice', names: unknown.filter((name) => name !== target) } };
  }
  const solved = [...solvedIn(equation.left, scope), ...solvedIn(equation.right, scope)];
  // What a part says cannot be asked for, only compared with.
  const own = names.filter((name) => !isReference(name));
  const candidates = [unknown, unique(solved), own].find(({ length }) => length > 0) ?? [];
  const [only] = candidates;
  if (candidates.length === 1 && only !== undefined) return solveFor(only, equation, scope);
  if (names.length === 0) {
    // '5 = 2R' has only units, unless one of them is meant as a name.
    for (const letter of ['R', 'V', 'f']) {
      ({ left, right } = read(new Set([letter])));
      const again = toEquation(left, right);
      const found = [...namesIn(again.left), ...namesIn(again.right)];
      if (found.length === 1) return solveFor(letter, again, scope);
    }
  }
  return { result: compare(equation, scope) };
}

const toEquation = (left: Reading, right: Reading): Equation => ({
  left: left.expression,
  right: right.expression,
});

const solvedIn = (expression: Expression, scope: Scope): string[] =>
  unique(namesIn(expression)).filter((name) => scope.all.get(name)?.isSolved);

/** 'R1 = 10k' means ohms. Other names, such as 'gain', leave the value as it is. */
function assign(name: string, right: Reading, scope: Scope): Read {
  const result = resultOf(right, scope);
  const { quantity } = result;
  const unit = (!quantity.unit || isPure(quantity)) && unitOf(name);
  const named = unit ? { ...quantity, unit } : quantity;
  return {
    result: { ...result, quantity: named, isFraction: result.isFraction === true && !unit },
    defines: { name, quantity: named, isSolved: false },
  };
}

function compare({ left, right }: Equation, scope: Scope): LineResult {
  const [a, b] = [evaluate(left, scope.values), evaluate(right, scope.values)];
  // Only to say so if they cannot be compared.
  add(a, b);
  const isEqual = isClose(a.value, b.value);
  return {
    kind: 'check',
    isEqual,
    text: isEqual
      ? `Both sides are ${formatResult(a)}.`
      : `The left side is ${formatResult(a)}, and the right side ${formatResult(b)}.`,
  };
}

function solveFor(name: string, equation: Equation, scope: Scope): Read {
  const found = solve(equation, name);
  if (!found) {
    throw new CalculationError(`${name} stands in too many places here to bring it to one side.`);
  }
  const others = unique([...namesIn(equation.left), ...namesIn(equation.right)]).filter(
    (other) => other !== name,
  );
  return others.every((other) => scope.values.has(other))
    ? solvedValue(name, equation, found, scope)
    : { result: turnedAround(name, equation, found) };
}

function solvedValue(name: string, equation: Equation, found: Expression[], scope: Scope): Read {
  const solutions: { quantity: Quantity; reading: string }[] = [];
  let problem: CalculationError | null = null;
  for (const expression of found) {
    try {
      const plain = finite(evaluate(expression, scope.values));
      if (!holds(equation, name, plain.value, scope.values)) continue;
      const quantity = withUnitOf(name, plain, equation, scope);
      if (solutions.some((other) => isClose(other.quantity.value, quantity.value))) continue;
      solutions.push({ quantity, reading: `${name} = ${write(expression)}` });
    } catch (error) {
      if (!(error instanceof CalculationError)) throw error;
      problem ??= error;
    }
  }
  // A voltage or resistance below zero is seldom what was asked for.
  solutions.sort((a, b) => Number(b.quantity.value > 0) - Number(a.quantity.value > 0));
  const [first, ...rest] = solutions;
  if (!first) {
    throw problem ?? new CalculationError(`No value of ${name} makes both sides equal.`);
  }
  const { quantity, reading } = first;
  return {
    result: {
      kind: 'value',
      name,
      quantity,
      reading,
      ...(rest.length > 0 && { others: rest.map((other) => other.quantity) }),
      ...(isPure(quantity) &&
        quantity.exact &&
        quantity.exact.under > 1n &&
        quantity.exact.under < 1000n && { isFraction: true }),
    },
    defines: { name, quantity, isSolved: true },
  };
}

/** In '5 = I(10)' nothing has a unit, but I is a current. */
function withUnitOf(name: string, found: Quantity, equation: Equation, scope: Scope): Quantity {
  const own = unitOf(name);
  if (!own || (found.unit && sameUnit(found.unit, own))) return found;
  const isLoose = [equation.left, equation.right].some((side) => hasLooseNumber(side, scope));
  if (isLoose) return { ...found, unit: own };
  const [unit, expected] = [found.unit && nameOf(found.unit), nameOf(own)];
  throw new CalculationError(
    `${name} should be in ${expected}, but the units here ${unit ? `give ${unit}` : 'do not give that'}.`,
  );
}

/** Whether it contains a value that was written without its unit. */
function hasLooseNumber(expression: Expression, scope: Scope): boolean {
  const isLoose = (quantity: Quantity) => !quantity.unit || isPure(quantity);
  if (expression.kind === 'number') return isLoose(expression.quantity);
  if (expression.kind === 'name') {
    const value = scope.values.get(expression.name);
    return value !== undefined && isLoose(value);
  }
  const parts = expression.kind === 'power' ? [expression.base] : partsOf(expression);
  return parts.some((part) => hasLooseNumber(part, scope));
}

function turnedAround(name: string, equation: Equation, found: Expression[]): LineResult {
  const right = unique(
    found.flatMap((expression) =>
      [simplify(expression), expression]
        .filter((candidate) => isRight(name, equation, candidate))
        .map(write)
        .filter((text) => isRight(name, equation, readBack(text, equation, name)))
        .slice(0, 1),
    ),
  );
  // Of the two roots of a square, the positive one is meant.
  const text = right.find((candidate) => !candidate.startsWith('−')) ?? right[0];
  if (text) {
    // The negative root is the other one's mirror image, and seldom meant.
    const others = right.filter((other) => other !== text && other !== `−${text}`);
    return {
      kind: 'formula',
      text: `${name} = ${text}`,
      ...(others.length > 0 && { others: others.map((other) => `${name} = ${other}`) }),
    };
  }
  throw new CalculationError(
    `This cannot be turned around for ${name}. With values for the other letters it may work.`,
  );
}

/** What the written formula says, in case it does not say what was meant. */
function readBack(text: string, { left, right }: Equation, name: string): Expression {
  const letters = new Set([...namesIn(left), ...namesIn(right), name]);
  return parse(text, { known: letters, letters }).expression;
}

/** Tries a formula with a few numbers, so that a wrong one is never shown. */
function isRight(name: string, equation: Equation, expression: Expression): boolean {
  const others = unique([equation.left, equation.right, expression].flatMap(namesIn));
  let confirmed = 0;
  for (let trial = 1; trial <= 12; trial++) {
    const values = new Map(
      others.map((other, index) => [other, pure(1 + ((trial * 7 + index * 5) % 11) / 3)]),
    );
    try {
      const bare = evaluate(withoutUnits(expression), values).value;
      if (!Number.isFinite(bare)) continue;
      if (!holds(equation, name, bare, values)) return false;
      confirmed++;
    } catch (error) {
      if (!(error instanceof CalculationError)) throw error;
    }
  }
  return confirmed > 0;
}
