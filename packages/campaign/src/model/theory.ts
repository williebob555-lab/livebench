import { evaluate, type Formula, parseFormula } from './formula.ts';
import type { Challenge, Goal, Prediction, Sum, TheoryStep } from './types.ts';

/** The formula that a step calculates with. */
export function formulaOf(step: Pick<TheoryStep, 'id' | 'law'>, sum: Sum): Formula {
  const source = sum.formula ?? step.law?.formula;
  if (!source) throw new Error(`The step ${step.id} has nothing to calculate with`);
  return parseFormula(source);
}

/** The values that a challenge starts with. */
export const valuesOf = (sum: Sum): Record<string, number> =>
  Object.fromEntries(Object.entries(sum.known).map(([name, [value]]) => [name, value]));

export const calculate = (
  step: Pick<TheoryStep, 'id' | 'law'>,
  sum: Sum,
  values = valuesOf(sum),
): number => evaluate(formulaOf(step, sum).expression, values);

/** The goal that measures what a step predicts. */
export function goalOf(
  challenge: Challenge,
  { goal, bonus }: Prediction,
): Omit<Goal, 'text'> | undefined {
  const goals = bonus ? challenge.bonuses.find(({ id }) => id === bonus)?.goals : challenge.goals;
  return goals?.find(({ id }) => id === goal);
}
