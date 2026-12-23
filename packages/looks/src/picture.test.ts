import { expect, it } from 'vitest';
import { inPixels } from './picture.ts';

it('gives a picture the size of its whole pixels, at every zoom', () => {
  const extent = { x: -1.58, y: -0.41, width: 3.16, height: 0.82 };
  for (const unit of [12, 18, 27, 40, 60, 90, 135, 200]) {
    const { x, y, width, height } = inPixels(extent, unit);
    expect([x, y]).toEqual([extent.x, extent.y]);
    for (const [grown, exact] of [
      [width, extent.width],
      [height, extent.height],
    ] as const) {
      expect(grown * unit).toBeCloseTo(Math.round(grown * unit), 6);
      expect(grown).toBeGreaterThanOrEqual(exact - 1e-6);
      expect(grown - exact).toBeLessThan(1 / unit);
    }
  }
});

it('does not add a pixel to what is whole already', () => {
  const once = inPixels({ x: 0, y: 0, width: 3.1, height: 0.7 }, 27);
  expect(inPixels(once, 54)).toEqual(once);
});
