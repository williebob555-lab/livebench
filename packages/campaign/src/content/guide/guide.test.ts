import { catalog, type PartDefinition } from '@livebench/catalog';
import {
  addPart,
  addWire,
  type CircuitDocument,
  compileNetlist,
  terminalKey,
} from '@livebench/document';
import type { Assembly, PinOfPart } from '@livebench/module';
import { describe, expect, test } from 'vitest';
import { startingCircuit } from '../../model/check.ts';
import { namesIn, parseFormula } from '../../model/formula.ts';
import { sumOf, theoryOf, tokensOf } from '../../model/guide.ts';
import { applyChange, helpWith, isDone } from '../../model/helping.ts';
import { calculate, formulaOf } from '../../model/theory.ts';
import type {
  Challenge,
  Exercise,
  Goal,
  Guide,
  GuideStep,
  Skill,
  TerminalName,
} from '../../model/types.ts';
import { skillById, skills } from '../index.ts';
import { guides } from './index.ts';

test('leads through every challenge', () => {
  const written = skills.filter(({ challenge }) => challenge).map(({ id }) => id);
  expect(Object.keys(guides).toSorted()).toEqual(written.toSorted());
});

test('a challenge that has a lesson only brings it back', () => {
  for (const { id, challenge } of skills) {
    if (!challenge) continue;
    const { recall, lesson } = challenge;
    expect(lesson === undefined, id).toBe(recall !== undefined);
    expect(guides[id]?.steps.length === 0, id).toBe(recall !== undefined);
    expect(guides[id]?.again === undefined, id).toBe(recall !== undefined);
    if (recall) expect(recall.text.length, id).toBeLessThan(230);
  }
});

const isLed = ([, { steps }]: [string, Guide]) => steps.length > 0;

describe.for(Object.entries(guides).filter(isLed))('%s, step by step', ([id, guide]) => {
  const skill = skillById.get(id) as Skill;
  const challenge = skill.challenge as Challenge;
  const again = guide.again as Exercise;

  test('has short steps that can be told apart', () => {
    expect(new Set(guide.steps.map((step) => step.id)).size).toBe(guide.steps.length);
    for (const step of guide.steps) {
      expect(step.why.length, step.id).toBeLessThan(290);
      expect((step.act ?? '').length, step.id).toBeLessThan(230);
      expect(
        step.take ?? step.change ?? step.act ?? step.watch ?? step.yours,
        step.id,
      ).toBeDefined();
    }
  });

  test('names a part only once it is there', () => {
    const own = /\bR(?:\d|[A-Z]\d?|slope|top|bottom|bias)\b/;
    const named = new Map(
      guide.steps.flatMap(({ take = [] }) => take).map(({ part, name }) => [part, name]),
    );
    const used = (text = '') => [...text.matchAll(/\{(\w+)\}/g)].map(([, part = '']) => part);
    const there = new Set<string>();
    expect(challenge.brief).not.toMatch(own);
    for (const step of guide.steps) {
      const { why, act, yours, watch, take = [] } = step;
      const question = sumOf(skill, step)?.question;
      for (const part of [...used(why), ...used(question)]) expect(there, step.id).toContain(part);
      for (const { part } of take) there.add(part);
      const later = [act, yours?.ask, yours?.because, watch?.far, watch?.near];
      for (const part of later.flatMap(used)) {
        expect(there, step.id).toContain(part);
        expect(named.get(part), `${part} has no name of its own`).toBeDefined();
      }
      for (const text of [why, sumOf(skill, step)?.choose && question, ...later]) {
        expect(text ?? '', step.id).not.toMatch(own);
      }
    }
  });

  test('asks for numbers that have one place each', () => {
    const sums = guide.steps.flatMap((step) => {
      const sum = sumOf(skill, step);
      return sum ? [{ sum, formula: formulaOf(theoryOf(skill, step) ?? step, sum) }] : [];
    });
    const { sum, decoys } = again;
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
    const { story, sum, decoys } = again;
    const numbers = [
      ...Object.values(sum.known).map(([value, unit]) => ({ value, unit })),
      ...decoys.map(([value, unit]) => ({ value, unit })),
    ];
    const prefixes: Record<string, number> = { m: 1e-3, µ: 1e-6, n: 1e-9, k: 1e3, M: 1e6 };
    const told = [...story.matchAll(/(\d+(?:\.\d+)?) ([mµnkM]?)([VAΩWFH]|Hz|s)?(?![a-z])/gu)].map(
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

  test('hands out every part of the solution once', () => {
    const parts = guide.steps.flatMap(({ take = [] }) => take).map(({ part }) => part);
    expect(parts.toSorted()).toEqual(Object.keys(challenge.solutions.goals.parts).toSorted());
    for (const { change } of guide.steps) if (change) expect(parts).toContain(change.part);
  });

  test('leaves the connection that carries the idea to the learner', () => {
    const { wires } = challenge.solutions.goals;
    const idea = guide.steps.filter(({ yours, byHand }) => yours || byHand);
    expect(idea.length).toBeGreaterThan(0);
    const document = startingCircuit(skill, challenge, catalog);
    for (const step of guide.steps) {
      const help = () => helpWith(document, challenge, guide, step, catalog);
      put(document, help().assembly);
      expect(isDone({ ...help(), changes: [] }), step.id).toBe(true);
      if (!step.yours) continue;
      for (const wire of step.yours.wires) expect(wires.map(String)).toContain(String(wire));
      expect(help().yours).toMatchObject({ ask: step.yours.ask });
      expect(help().yours?.open).toHaveLength(step.yours.wires.length);
      putWires(document, help().yours?.open ?? []);
      expect(help().yours).toMatchObject({ because: step.yours.because, open: [] });
    }
  });

  test('builds the solution, whoever does it', () => {
    const document = startingCircuit(skill, challenge, catalog);
    for (const step of guide.steps) {
      const { assembly, changes } = helpWith(document, challenge, guide, step, catalog);
      put(document, assembly);
      putWires(document, helpWith(document, challenge, guide, step, catalog).yours?.open ?? []);
      for (const change of changes) applyChange(document, change);
      expect(isDone(helpWith(document, challenge, guide, step, catalog)), step.id).toBe(true);
    }
    const last = guide.steps.at(-1) as GuideStep;
    // The same by hand: parts have other ids, and what has no direction lies the other way round.
    const own = startingCircuit(skill, challenge, catalog);
    const { parts, wires } = challenge.solutions.goals;
    const isEven = (name: string) =>
      catalog
        .get(parts[name]?.type ?? '')
        ?.terminals.map(({ id }) => id)
        .join() === 'a,b';
    const pin = (name: TerminalName) => {
      const dot = name.indexOf('.');
      const [part, terminal] = [name.slice(0, dot), name.slice(dot + 1)];
      if (!(part in parts)) return { part, terminal };
      const turned = terminal === 'a' ? 'b' : 'a';
      return { part: `my-${part}`, terminal: isEven(part) ? turned : terminal };
    };
    put(own, {
      label: '',
      parts: Object.entries(parts).map(([id, part]) => ({
        ...part,
        id: `my-${id}`,
        at: { x: 0, y: 0 },
      })),
      wires: wires.map(([from, to]) => [pin(from), pin(to)]),
    });
    const help = helpWith(own, challenge, guide, last, catalog);
    expect(isDone(help), JSON.stringify(help.assembly)).toBe(true);
    expect([...help.present.keys()].toSorted()).toEqual(Object.keys(parts).toSorted());
  });

  test('takes out a wire that does not belong there, and nothing else', () => {
    const document = startingCircuit(skill, challenge, catalog);
    const last = guide.steps.at(-1) as GuideStep;
    build(document, challenge, guide);
    const { wires } = challenge.solutions.goals;
    const { terminalNets } = compileNetlist(document, catalog);
    const pins = wires.flat().map((name) => {
      const dot = name.indexOf('.');
      const part = name.slice(0, dot);
      const id = document.parts[part] ? part : `step-${part}`;
      return { part: id, terminal: name.slice(dot + 1) };
    });
    const [from] = pins as [PinOfPart, ...PinOfPart[]];
    const netOf = ({ part, terminal }: PinOfPart) => terminalNets.get(terminalKey(part, terminal));
    for (const to of pins.filter((pin) => netOf(pin) !== netOf(from)).slice(0, 4)) {
      const wrong = structuredClone(document);
      const id = addWire(wrong, from, to)?.id;
      const help = helpWith(wrong, challenge, guide, last, catalog);
      expect(help.assembly).toMatchObject({ parts: [], wires: [], remove: [id] });
    }
  });
});

describe.for(Object.entries(guides))('%s', ([id, guide]) => {
  const challenge = skillById.get(id)?.challenge as Challenge;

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

  test('watches places that are there by then', () => {
    const there = new Map(challenge.given.map(({ id, type }) => [id, type]));
    const exists = (name: TerminalName) => {
      const dot = name.indexOf('.');
      const terminals = catalog.get(there.get(name.slice(0, dot)) ?? '')?.terminals;
      return terminals?.some(({ id }) => id === name.slice(dot + 1)) ?? false;
    };
    for (const { take = [], watch } of guide.steps) {
      for (const { part } of take)
        there.set(part, challenge.solutions.goals.parts[part]?.type ?? '');
      if (watch?.signal.kind === 'voltage') {
        expect(exists(watch.signal.plus) && exists(watch.signal.minus)).toBe(true);
      } else if (watch) expect(exists(watch.signal.into)).toBe(true);
      if (watch?.goal) expect(challenge.goals.map(({ id }) => id)).toContain(watch.goal);
    }
  });
});

/** As the bench does it, only that it does not care where things lie. */
function put(document: CircuitDocument, { parts, wires }: Assembly): void {
  for (const { id, type, at, preset, params } of parts) {
    const definition = catalog.get(type) as PartDefinition;
    addPart(document, definition, at, {
      id,
      ...(preset !== undefined && { preset }),
      ...(params && { params: { ...params } }),
    });
  }
  putWires(document, wires);
}

const putWires = (document: CircuitDocument, wires: Assembly['wires']) => {
  for (const [from, to] of wires) addWire(document, from, to);
};

/** Everything, with what is left to the learner. */
function build(document: CircuitDocument, challenge: Challenge, guide: Guide): void {
  for (const step of guide.steps) {
    put(document, helpWith(document, challenge, guide, step, catalog).assembly);
    putWires(document, helpWith(document, challenge, guide, step, catalog).yours?.open ?? []);
  }
}
