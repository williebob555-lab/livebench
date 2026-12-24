import { catalog } from '@livebench/catalog';
import { describe, expect, test } from 'vitest';
import { namesIn, parseFormula } from '../../model/formula.ts';
import { sumOf, theoryOf, tokensOf } from '../../model/guide.ts';
import { calculate, formulaOf } from '../../model/theory.ts';
import type { Challenge, Goal, Skill, Solution, TerminalName } from '../../model/types.ts';
import { skillById } from '../index.ts';
import { guides } from './index.ts';

const partsOf = ({ solutions }: Challenge) =>
  [solutions.goals, solutions.bonuses]
    .filter((solution): solution is Solution => solution !== undefined)
    .flatMap(({ parts }) => Object.values(parts));

describe.for(Object.entries(guides))('%s', ([id, guide]) => {
  const skill = skillById.get(id) as Skill;
  const challenge = skill.challenge as Challenge;

  test('has short steps that can be told apart', () => {
    expect(new Set(guide.steps.map((step) => step.id)).size).toBe(guide.steps.length);
    for (const step of guide.steps) {
      expect(step.why.length, step.id).toBeLessThan(290);
      expect((step.act ?? '').length, step.id).toBeLessThan(230);
      expect(step.guess?.options[step.guess.right] ?? 'none asked', step.id).toBeTruthy();
      expect(step.guess ?? sumOf(skill, step) ?? step.take ?? step.act, step.id).toBeDefined();
    }
  });

  test('asks for numbers that have one place each', () => {
    const sums = guide.steps.flatMap((step) => {
      const sum = sumOf(skill, step);
      return sum ? [{ sum, formula: formulaOf(theoryOf(skill, step) ?? step, sum) }] : [];
    });
    const { sum, decoys } = guide.again;
    sums.push({ sum, formula: parseFormula(sum.formula ?? '') });
    for (const { sum, formula } of sums) {
      expect(Object.keys(sum.known).sort()).toEqual(namesIn(formula.expression).sort());
    }
    expect(calculate({ id: 'again' }, sum)).toBeGreaterThan(0);
    const keys = tokensOf(sum, decoys).map(({ value, unit }) => `${value} ${unit}`);
    expect(new Set(keys).size, 'a decoy that would be right').toBe(keys.length);
    expect(decoys.length).toBeGreaterThan(0);
    const units = Object.values(sum.known).map(([, unit]) => unit);
    for (const [, unit] of decoys) expect(units, 'a decoy that could be meant').toContain(unit);
  });

  test('the exercise names every number in its story', () => {
    const { story, sum, decoys } = guide.again;
    const numbers = [
      ...Object.values(sum.known).map(([value, unit]) => ({ value, unit })),
      ...decoys.map(([value, unit]) => ({ value, unit })),
    ];
    const prefixes: Record<string, number> = { m: 1e-3, µ: 1e-6, n: 1e-9, k: 1e3, M: 1e6 };
    const told = [...story.matchAll(/(\d+(?:\.\d+)?) ([mµnkM]?)([VAΩWF]|Hz|s)?(?![a-z])/gu)].map(
      ([, digits, prefix = '', unit = '']) => ({
        value: Number(digits) * (prefixes[prefix] ?? 1),
        unit,
      }),
    );
    for (const { value, unit } of numbers) {
      if (unit === '' || unit === '%') continue;
      const isTold = told.some((t) => t.unit === unit && Math.abs(t.value / value - 1) < 1e-6);
      expect(isTold, `${value} ${unit}`).toBe(true);
    }
  });

  test('hands out parts that the learner has and that solve the challenge', () => {
    const own = new Set(partsOf(challenge).map(({ type }) => type));
    for (const { type, preset, params } of guide.steps.flatMap(({ take = [] }) => take)) {
      const definition = catalog.get(type);
      expect(definition, type).toBeDefined();
      expect(own, type).toContain(type);
      if (preset) expect(definition?.presets?.map((p) => p.id)).toContain(preset);
      for (const name of Object.keys(params ?? {})) {
        expect(definition?.params?.map((p) => p.id)).toContain(name);
      }
    }
  });

  test('explains every goal that can be missed, on the side where it can be', () => {
    const goals: [string, Omit<Goal, 'text'>][] = [
      ...challenge.goals.map((goal): [string, Goal] => [goal.id, goal]),
      ...challenge.bonuses.flatMap((bonus) =>
        bonus.goals.map((goal): [string, Omit<Goal, 'text'>] => [`${bonus.id}/${goal.id}`, goal]),
      ),
    ];
    expect(Object.keys(guide.meaning).sort()).toEqual(goals.map(([key]) => key).sort());
    for (const [key, { min, max }] of goals) {
      const { low, high } = guide.meaning[key] ?? {};
      expect(low !== undefined, `${key} too low`).toBe(min !== undefined);
      expect(high !== undefined, `${key} too high`).toBe(max !== undefined);
    }
  });

  test('watches places that are on the bench from the start', () => {
    const exists = (name: TerminalName) => {
      const [part, terminal] = name.split('.');
      const type = challenge.given.find((given) => given.id === part)?.type ?? '';
      return catalog.get(type)?.terminals.some((t) => t.id === terminal) ?? false;
    };
    for (const { watch } of guide.steps) {
      if (watch?.signal.kind === 'voltage') {
        expect(exists(watch.signal.plus) && exists(watch.signal.minus)).toBe(true);
      } else if (watch) expect(exists(watch.signal.into)).toBe(true);
    }
  });
});
