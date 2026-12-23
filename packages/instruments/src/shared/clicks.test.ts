import { expect, test } from 'vitest';
import { Clicks } from './clicks.ts';

const turns = (steps: readonly (readonly [delta: number, at: number])[], deltaMode = 0) => {
  const clicks = new Clicks();
  return steps.map(([deltaY, timeStamp]) =>
    clicks.turn({ deltaX: 0, deltaY, deltaMode, timeStamp }),
  );
};

test('every notch of a wheel is one click, however large the system makes it', () => {
  for (const notch of [53, 100, 120, 240]) {
    expect(turns([notch, notch, notch, -notch].map((d, i) => [d, i * 60]))).toEqual([1, 1, 1, -1]);
  }
  expect(
    turns(
      [
        [3, 0],
        [3, 50],
        [-3, 90],
      ],
      1,
    ),
  ).toEqual([1, 1, -1]);
  // A fast turn arrives as one large step.
  expect(
    turns([
      [120, 0],
      [360, 60],
    ]),
  ).toEqual([1, 3]);
});

test('a smooth wheel or a touchpad clicks at once, and then in even distances', () => {
  const smooth = turns(Array.from({ length: 30 }, (_, i) => [6, i * 10] as const));
  expect(smooth.slice(0, 2)).toEqual([0, 1]);
  expect(smooth.reduce((sum, clicks) => sum + clicks, 0)).toBe(3);
});

test('turning back or a pause begins anew', () => {
  expect(
    turns([
      [9, 0],
      [-9, 20],
      [-9, 40],
      [-9, 600],
    ]),
  ).toEqual([1, -1, 0, -1]);
});
