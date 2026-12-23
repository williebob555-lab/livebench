import { WAVE_POINTS } from '@livebench/catalog';
import type { ScopeScreen } from '@livebench/protocol';
import { expect, test } from 'vitest';
import { cycleOf, fullHeight, smoothed, startFrom, strokeOn } from './drawing.ts';

test('a stroke leaves no gaps, in either direction', () => {
  const flat = new Array(WAVE_POINTS).fill(0);
  const right = strokeOn(flat, { x: 10, y: 0 }, { x: 20, y: 1 });
  expect(right[15]).toBeCloseTo(0.5);
  expect([right[9], right[20], right[21]]).toEqual([0, 1, 0]);
  expect(strokeOn(flat, { x: 20, y: 1 }, { x: 10, y: 0 })).toEqual(right);
  // Even where the pointer has left the pad.
  expect(strokeOn(flat, { x: 126, y: 3 }, { x: 140, y: 3 }).slice(-2)).toEqual([1, 1]);
});

test('shapes fill the pad and smoothing keeps the middle', () => {
  const saw = startFrom((p) => p);
  expect([Math.min(...saw), Math.max(...saw)]).toEqual([-1, 1]);
  expect(fullHeight([3, 3])).toEqual([0, 0]);
  const spike = smoothed([0, 0, 1, 0]);
  expect(spike).toEqual([0, 0.25, 0.5, 0.25]);
});

const sine = (t: number) => 2 + Math.sin(2 * Math.PI * 1000 * t);

/** A screen of `width` seconds with a wave on it, and what the scope takes its frequency for. */
const screen = (width: number, frequency = 1000, wave = sine) => {
  const columns = 700;
  const pairs = Array.from({ length: columns }, (_, i) => {
    const [a, b] = [i, i + 1].map((c) => wave((c / columns - 0.5) * width)) as [number, number];
    return [Math.min(a, b), Math.max(a, b)];
  });
  return {
    sweeps: [
      {
        from: -width / 2,
        to: width / 2,
        trigger: 0,
        complete: true,
        channels: [new Float32Array(pairs.flat())],
      },
    ],
    measurements: [{ min: 1, max: 3, frequency, period: 1 / frequency }],
  } as unknown as ScopeScreen;
};

test('one cycle is taken from a trace, from the trigger on', () => {
  const cycle = cycleOf(screen(4e-3), 0);
  if ('problem' in cycle) throw new Error(cycle.problem);
  expect(cycle.points[0]).toBeCloseTo(0, 1);
  expect(cycle.points[WAVE_POINTS / 4]).toBeCloseTo(1, 2);
  expect(cycle.points[(3 * WAVE_POINTS) / 4]).toBeCloseTo(-1, 2);
  expect(cycle.frequency).toBeCloseTo(1000);
  expect(cycleOf(screen(0.1), 0)).toHaveProperty('problem');
  expect(cycleOf(null, 0)).toHaveProperty('problem');
});

test('a wave that crosses its middle several times is still taken whole', () => {
  const wave = (t: number) => sine(t) + 0.9 * Math.sin(2 * Math.PI * 3000 * t + 1);
  const cycle = cycleOf(screen(4e-3, 3000, wave), 0);
  expect(cycle).toHaveProperty('frequency');
  if ('frequency' in cycle) expect(cycle.frequency).toBeCloseTo(1000);
});
