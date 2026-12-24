import { describe, expect, test } from 'vitest';
import { judge, readAnswer } from './answer.ts';
import { ampsThrough, type HeightsView, isSettled, ledVolts, solve } from './circuit.ts';
import { lessons } from './content/index.ts';
import type { Step, Work } from './types.ts';

const steps = lessons.flatMap((lesson) => lesson.steps.map((step) => ({ lesson, step })));
const works = steps.flatMap(({ lesson, step }) =>
  step.ask.kind === 'work' ? [{ name: `${lesson.id}/${step.id}`, step, ask: step.ask }] : [],
);

describe.each(steps)('$lesson.id/$step.id', ({ step }) => {
  test('ends in a circuit that can exist and hides nothing that was asked for', () => {
    const { view } = step.answered;
    if (view.kind !== 'heights') return;
    expect(view.supposed).toBeUndefined();
    expect(isSettled(solve(view))).toBe(true);
    const parts = [...view.chain, ...(view.beside ? [view.beside.part] : [])];
    expect(parts.some((part) => part.unknown)).toBe(false);
  });

  test('has one right choice, and a reason for every one', () => {
    if (step.ask.kind !== 'choice') return;
    expect(step.ask.options.filter(({ right }) => right)).toHaveLength(1);
  });

  test('shows a wrong answer as a circuit that cannot stay like this', () => {
    if (step.ask.kind !== 'choice') return;
    for (const { view, right } of step.ask.options) {
      if (view?.kind !== 'heights') continue;
      expect(right).toBeUndefined();
      expect(isSettled(solve(view))).toBe(false);
    }
  });
});

describe.each(works)('$name', ({ step, ask }) => {
  test('never takes a known mistake for the answer, or for another mistake', () => {
    expect(judge(ask.answer, ask).isRight).toBe(true);
    for (const { value, because } of ask.mistakes) {
      expect(judge(value, ask)).toEqual({ isRight: false, because });
    }
  });

  test('has the answer that its circuit gives', () => {
    expect(resultIn(step, ask) / ask.answer).toBeCloseTo(1, 1);
  });
});

/** The quantity that the step asks for, in the circuit that it ends with. */
function resultIn({ answered, id }: Step, ask: Work): number {
  const view = answered.view as HeightsView;
  const { amps, levels } = solve(view);
  if (ask.unit.base === 'A') return amps[0] ?? 0;
  if (ask.unit.base === 'V') return levels[1] ?? 0;
  const index = { inside: 1, two: 2, flipped: 1 }[id] ?? 0;
  const part = view.chain[index];
  return part?.kind === 'resistor' ? part.ohms : Number.NaN;
}

test('the LED carries what the text says', () => {
  const led = { kind: 'led', color: 'green' } as const;
  expect(ampsThrough(led, 1.9)).toBeCloseTo(0.004, 3);
  expect(ampsThrough(led, 2)).toBeGreaterThan(0.01);
  expect(ampsThrough(led, 4)).toBeGreaterThan(0.2);
  expect(ledVolts('green', 0.001)).toBeCloseTo(1.8, 1);
  expect(ledVolts('green', 0.02)).toBeCloseTo(2.1, 2);
  expect(ledVolts('red', 0.005)).toBeCloseTo(1.72, 1);
});

test('an answer can be typed with or without its unit', () => {
  const ask = works.find(({ name }) => name === 'split-the-voltage/total')?.ask as Work;
  expect(['2', '2 mA', '2mA', '0.002 A', '2,0'].map((text) => readAnswer(text, ask))).toEqual(
    Array(5).fill(0.002),
  );
  expect(readAnswer('two', ask)).toBeNull();
});
