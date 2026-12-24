/**
 * Formulas are written once, as 'f = 1 / (2 * π * R * C)', and used for everything: they are set in
 * type, filled in with values and calculated. So what a learner reads is what the app works out.
 *
 * Names are letters, with an index after '_', as in V_LED. π is known, and so are the functions
 * sqrt, exp, ln, log and sin. log is the logarithm to base 10, and sin takes radians.
 */
export type Expression =
  | {
      kind: 'number';
      value: number;
    }
  | {
      kind: 'name';
      name: string;
    }
  | {
      kind: 'negative';
      of: Expression;
    }
  | {
      kind: 'call';
      name: FunctionName;
      of: Expression;
    }
  | {
      kind: 'binary';
      operator: Operator;
      left: Expression;
      right: Expression;
    };
export type Operator = '+' | '-' | '*' | '/' | '^';
declare const functions: {
  sqrt: (x: number) => number;
  exp: (x: number) => number;
  ln: (x: number) => number;
  log: (x: number) => number;
  sin: (x: number) => number;
};
export type FunctionName = keyof typeof functions;
export interface Formula {
  /** The name on the left of the equals sign. */
  result: string;
  expression: Expression;
}
export declare function parseFormula(source: string): Formula;
export declare function evaluate(
  expression: Expression,
  values: Readonly<Record<string, number>>,
): number;
/** The names that need a value, each once, in the order in which they appear. */
export declare function namesIn(expression: Expression): string[];
export type Verdict = 'right' | 'wrong-prefix' | 'wrong-sign' | 'wrong';
/** Judges an answer. People round on the way, so 5 % off is still right. */
export declare function judge(answer: number, result: number): Verdict;
