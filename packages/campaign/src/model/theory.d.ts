import { type Formula } from './formula.ts';
import type { Challenge, Goal, Prediction, Sum, TheoryStep } from './types.ts';
/** The formula that a step calculates with. */
export declare function formulaOf(step: Pick<TheoryStep, 'id' | 'law'>, sum: Sum): Formula;
/** The values that a challenge starts with. */
export declare const valuesOf: (sum: Sum) => Record<string, number>;
export declare const calculate: (
  step: Pick<TheoryStep, 'id' | 'law'>,
  sum: Sum,
  values?: Record<string, number>,
) => number;
/** The goal that measures what a step predicts. */
export declare function goalOf(
  challenge: Challenge,
  { goal, bonus }: Prediction,
): Omit<Goal, 'text'> | undefined;
