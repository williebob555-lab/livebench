import { expect, test } from 'vitest';
import { lengthOf, shortened } from './polyline.ts';

test('a line loses a piece at its start, also around a corner', () => {
  const line = [
    { x: 0, y: 0 },
    { x: 1, y: 0 },
    { x: 1, y: 8 },
  ];
  expect(shortened(line, 0.5)).toEqual([{ x: 0.5, y: 0 }, ...line.slice(1)]);
  expect(shortened(line, 2)).toEqual([
    { x: 1, y: 1 },
    { x: 1, y: 8 },
  ]);
});

test('the length of a line follows its corners', () => {
  expect(lengthOf([{ x: 2, y: 2 }])).toBe(0);
  expect(
    lengthOf([
      { x: 0, y: 0 },
      { x: 3, y: 4 },
      { x: 3, y: 5 },
    ]),
  ).toBe(6);
});
