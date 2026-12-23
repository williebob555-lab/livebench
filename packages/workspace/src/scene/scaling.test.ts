import { expect, it } from 'vitest';
import { paintedAt } from './scaling.ts';

it('paints a little finer than shown, but never so fine that a smaller copy is used', () => {
  for (let pixels = 12; pixels < 140; pixels *= 1.03) {
    const finer = paintedAt(pixels, 10, 200) / pixels;
    expect(finer).toBeGreaterThan(1.1);
    expect(finer).toBeLessThan(Math.SQRT2);
  }
});

it('stays within its limits', () => {
  expect(paintedAt(2, 10, 200)).toBe(10);
  expect(paintedAt(500, 10, 200)).toBe(200);
});
