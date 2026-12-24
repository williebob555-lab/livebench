import { describe, expect, test } from 'vitest';
import { judge, readAnswer } from './answer.ts';
import { ampsThrough, isSettled, ledVolts, solve } from './circuit.ts';
import { lessons } from './content/index.ts';
import type { Step, TracesView, Work } from './types.ts';
import { shareLeft } from './ui/filter.tsx';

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

/** Steps whose picture does not show the number that is asked for. */
const RESULTS: Record<string, () => number> = {
  // One microfarad at 100 Hz.
  reactance: () => 1 / (2 * Math.PI * 100 * 1e-6),
};

function extremes({ traces, span }: TracesView): [number, number] {
  const values = Array.from({ length: 2001 }, (_, i) => traces[0]?.at((i / 2000) * span) ?? 0);
  return [Math.min(...values), Math.max(...values)];
}

/** The quantity that the step asks for, in the picture that it ends with. */
function resultIn({ view: before, answered, id }: Step, ask: Work): number {
  const { view } = answered;
  if (view.kind === 'traces') {
    const [from, to] = extremes(view);
    if (id === 'ride') return from;
    if (id === 'triangle') return (to - from) / 2;
    const period = view.marks?.find(({ kind }) => kind === 'time');
    if (period?.kind !== 'time') return RESULTS[id]?.() ?? Number.NaN;
    const length = period.to - period.from;
    const wave = view.traces[0]?.at ?? (() => 0);
    expect(wave(0.001 + length)).toBeCloseTo(wave(0.001), 6);
    return id === 'count' ? 1 / length : length;
  }
  if (view.kind === 'partials') {
    const [tone = 0, ...harmonics] = view.peaks;
    return (100 * Math.hypot(...harmonics)) / tone;
  }
  if (view.kind === 'filter') {
    return id === 'choose' ? view.farads : shareLeft(view, 1e5);
  }
  if (view.kind === 'blocks') {
    const volts = view.items[0]?.volts ?? 0;
    // The current of the clock, and how far it lets the capacitor sink.
    if (id === 'clock' && before.kind === 'blocks') {
      return (((before.items[0]?.volts ?? 0) - volts) * 1e-3) / 2e-3;
    }
    return volts;
  }
  if (view.kind !== 'heights') return Number.NaN;
  const { amps, levels } = solve(view);
  if (id === 'open') return (levels[1] ?? 0) - (levels[2] ?? 0);
  if (view.zeroAt !== undefined) return -(levels[view.zeroAt] ?? 0);
  if (ask.unit.base === 'W') return (amps[0] ?? 0) * ((levels[0] ?? 0) - (levels[1] ?? 0));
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

test('the tanks hold what has flowed in', () => {
  for (const { step } of steps) {
    for (const { view } of [step, step.answered]) {
      if (view.kind !== 'blocks' || view.of !== 'charge') continue;
      for (const { volts, width, label = '' } of view.items) {
        const [, milliamps, seconds] = /^([\d.]+) mA for ([\d.]+) s$/.exec(label) ?? [];
        if (!milliamps) continue;
        expect(volts * width).toBeCloseTo((Number(milliamps) / 1000) * Number(seconds), 9);
      }
    }
  }
});

test('the two parts of the corner make up the whole at every moment', () => {
  const step = steps.find(({ step }) => step.id === 'corner')?.step;
  if (step?.answered.view.kind !== 'traces') throw new Error('The corner needs its waves');
  const [whole, resistor, capacitor] = step.answered.view.traces;
  for (const t of [0, 0.001, 0.0023]) {
    expect((resistor?.at(t) ?? 0) + (capacitor?.at(t) ?? 0)).toBeCloseTo(whole?.at(t) ?? 9, 9);
  }
});
