import { describe, expect, test } from 'vitest';
import { Ballistics } from './ballistics.ts';
import { formatDecibels, scalePosition, toDecibels } from './decibels.ts';
import { playheadAt } from './playhead.ts';

test('decibels cover silence and read like an instrument', () => {
  expect(toDecibels(0)).toBe(Number.NEGATIVE_INFINITY);
  expect(toDecibels(0.5)).toBeCloseTo(-6.02, 2);
  expect(formatDecibels(-20)).toBe('−20.0\u202fdB');
  expect(formatDecibels(6)).toBe('+6.0\u202fdB');
  expect(formatDecibels(-0.01)).toBe('0.0\u202fdB');
  expect(formatDecibels(-60)).toBe('Silent');
  expect([scalePosition(-60), scalePosition(-30), scalePosition(3)]).toEqual([0, 0.5, 1]);
});

describe('meter ballistics', () => {
  test('rises at once, holds the peak and then falls to rest', () => {
    const bar = new Ballistics();
    bar.update(0.1, 0.5, 0.016);
    expect(bar.bar).toBeCloseTo(-20);
    expect(bar.peak).toBeCloseTo(-6.02, 1);
    for (let i = 0; i < 60; i++) bar.update(0, 0, 0.016);
    expect(bar.bar).toBe(-60);
    expect(bar.peak).toBeCloseTo(-6.02, 1);
    for (let i = 0; i < 240; i++) bar.update(0, 0, 0.016);
    expect(bar.isAtRest).toBe(true);
  });
});

test('a recording follows simulated time from the moment it was chosen', () => {
  expect(playheadAt(1, 3, 2, true)).toBe(0);
  expect(playheadAt(4.5, 3, 2, true)).toBe(1.5);
  expect(playheadAt(5.5, 3, 2, true)).toBe(0.5);
  expect(playheadAt(5.5, 3, 2, false)).toBe(2);
});
