/**
 * Formulas are written once, as 'f = 1 / (2 * π * R * C)', and used for everything: they are set in
 * type, filled in with values and calculated. So what a learner reads is what the app works out.
 *
 * Names are letters, with an index after '_', as in V_LED. π is known, and so are the functions
 * sqrt, exp, ln, log and sin. log is the logarithm to base 10, and sin takes radians.
 */
export type Expression =
  | { kind: 'number'; value: number }
  | { kind: 'name'; name: string }
  | { kind: 'negative'; of: Expression }
  | { kind: 'call'; name: FunctionName; of: Expression }
  | { kind: 'binary'; operator: Operator; left: Expression; right: Expression };

export type Operator = '+' | '-' | '*' | '/' | '^';

const functions = {
  sqrt: Math.sqrt,
  exp: Math.exp,
  ln: Math.log,
  log: Math.log10,
  sin: Math.sin,
};
export type FunctionName = keyof typeof functions;

export interface Formula {
  /** The name on the left of the equals sign. */
  result: string;
  expression: Expression;
}

const TOKEN = /\s*(\d+(?:\.\d+)?|[\p{L}][\p{L}\d]*(?:_[\p{L}\d]+)?|[-+*/^()=])/uy;

function tokenize(source: string): string[] {
  const tokens: string[] = [];
  TOKEN.lastIndex = 0;
  while (TOKEN.lastIndex < source.trimEnd().length) {
    const at = TOKEN.lastIndex;
    const match = TOKEN.exec(source);
    if (!match?.[1]) throw new Error(`Cannot read "${source.slice(at)}" in "${source}"`);
    tokens.push(match[1]);
  }
  return tokens;
}

export function parseFormula(source: string): Formula {
  const tokens = tokenize(source);
  let position = 0;
  const peek = () => tokens[position];
  const take = (expected?: string): string => {
    const token = tokens[position];
    if (token === undefined || (expected !== undefined && token !== expected)) {
      throw new Error(`Expected ${expected ?? 'more'} but found ${token ?? 'the end'}: ${source}`);
    }
    position += 1;
    return token;
  };

  const chain = (operators: Operator[], next: () => Expression) => (): Expression => {
    let left = next();
    for (let token = peek(); operators.includes(token as Operator); token = peek()) {
      const operator = take() as Operator;
      left = { kind: 'binary', operator, left, right: next() };
    }
    return left;
  };
  const atom = (): Expression => {
    const token = take();
    if (token === '(') {
      const inner = sum();
      take(')');
      return inner;
    }
    if (/^\d/.test(token)) return { kind: 'number', value: Number(token) };
    if (!/^\p{L}/u.test(token)) throw new Error(`Unexpected ${token}: ${source}`);
    if (peek() !== '(') return { kind: 'name', name: token };
    if (!(token in functions)) throw new Error(`Unknown function ${token}: ${source}`);
    take('(');
    const of = sum();
    take(')');
    return { kind: 'call', name: token as FunctionName, of };
  };
  const power = (): Expression => {
    const left = atom();
    if (peek() !== '^') return left;
    take('^');
    return { kind: 'binary', operator: '^', left, right: unary() };
  };
  const unary = (): Expression => {
    if (peek() !== '-') return power();
    take('-');
    return { kind: 'negative', of: unary() };
  };
  const product = chain(['*', '/'], unary);
  const sum = chain(['+', '-'], product);

  const result = take();
  take('=');
  const expression = sum();
  if (peek() !== undefined) throw new Error(`Unexpected ${peek()}: ${source}`);
  return { result, expression };
}

export function evaluate(expression: Expression, values: Readonly<Record<string, number>>): number {
  switch (expression.kind) {
    case 'number':
      return expression.value;
    case 'name': {
      if (expression.name === 'π') return Math.PI;
      const value = values[expression.name];
      if (value === undefined) throw new Error(`${expression.name} has no value`);
      return value;
    }
    case 'negative':
      return -evaluate(expression.of, values);
    case 'call':
      return functions[expression.name](evaluate(expression.of, values));
    case 'binary': {
      const left = evaluate(expression.left, values);
      const right = evaluate(expression.right, values);
      switch (expression.operator) {
        case '+':
          return left + right;
        case '-':
          return left - right;
        case '*':
          return left * right;
        case '/':
          return left / right;
        case '^':
          return left ** right;
      }
    }
  }
}

/** The names that need a value, each once, in the order in which they appear. */
export function namesIn(expression: Expression): string[] {
  const names = new Set<string>();
  const visit = (e: Expression) => {
    if (e.kind === 'name' && e.name !== 'π') names.add(e.name);
    if (e.kind === 'negative' || e.kind === 'call') visit(e.of);
    if (e.kind === 'binary') {
      visit(e.left);
      visit(e.right);
    }
  };
  visit(expression);
  return [...names];
}

export type Verdict = 'right' | 'wrong-prefix' | 'wrong-sign' | 'wrong';

/** Judges an answer. People round on the way, so 5 % off is still right. */
export function judge(answer: number, result: number): Verdict {
  if (Math.abs(answer - result) <= Math.abs(result) * 0.05) return 'right';
  const ratio = answer / result;
  if (!Number.isFinite(ratio) || ratio === 0) return 'wrong';
  if (Math.abs(ratio + 1) <= 0.05) return 'wrong-sign';
  const thousands = Math.log10(Math.abs(ratio)) / 3;
  const whole = Math.round(thousands);
  return ratio > 0 && whole !== 0 && Math.abs(thousands - whole) < 0.01 ? 'wrong-prefix' : 'wrong';
}
