import { describe, expect, test } from 'vitest';
import { namesIn, parseFormula } from '../../model/formula.ts';
import { calculate, formulaOf } from '../../model/theory.ts';
import type { Challenge, Solution } from '../../model/types.ts';
import { skillById, skills } from '../index.ts';
import { theory } from './index.ts';

test('every challenge without a lesson has steps, and no step lacks a challenge', () => {
  const written = skills
    .filter(({ challenge }) => challenge && !challenge.recall)
    .map(({ id }) => id);
  expect(Object.keys(theory).sort()).toEqual(written.sort());
});

const valuesIn = ({ goals, bonuses }: Challenge['solutions']): unknown[] =>
  [goals, bonuses]
    .filter((solution): solution is Solution => solution !== undefined)
    .flatMap(({ parts }) => Object.values(parts).flatMap((p) => Object.values(p.params ?? {})));

describe.for(Object.entries(theory))('%s', ([id, steps]) => {
  const challenge = skillById.get(id)?.challenge as Challenge;

  test('has steps that can be told apart', () => {
    expect(new Set(steps.map((step) => step.id)).size).toBe(steps.length);
  });

  test('can be read and calculated', () => {
    for (const step of steps) {
      if (step.law) parseFormula(step.law.formula);
      for (const row of step.table?.rows ?? [])
        expect(row).toHaveLength(step.table?.head.length ?? 0);
      if (!step.sum) continue;
      const names = namesIn(formulaOf(step, step.sum).expression);
      expect(Object.keys(step.sum.known).sort(), step.id).toEqual(names.sort());
      expect(calculate(step, step.sum), step.id).not.toBeNaN();
    }
  });

  test('recommends standard values that solve the challenge', () => {
    for (const { sum, ...step } of steps) {
      if (sum?.choose === undefined) continue;
      expect(valuesIn(challenge.solutions), step.id).toContain(sum.choose);
      const error = sum.choose / calculate(step, sum) - 1;
      expect(Math.abs(error), `${step.id}: ${calculate(step, sum)}`).toBeLessThan(0.1);
    }
  });

  test('predicts goals that exist, in their unit', () => {
    for (const { sum, ...step } of steps) {
      if (!sum?.measuredBy) continue;
      const { goal: id, bonus } = sum.measuredBy;
      const extra = challenge.bonuses.find((each) => each.id === bonus);
      const goal = (bonus ? extra?.goals : challenge.goals)?.find((each) => each.id === id);
      expect(goal, step.id).toBeDefined();
      expect(sum.gives[1], step.id).toBe(goal?.unit);
    }
  });
});
