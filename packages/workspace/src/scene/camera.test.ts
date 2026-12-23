import { describe, expect, test } from 'vitest';
import type { Box } from '../wiring/geometry.ts';
import { Camera } from './camera.ts';

const camera = new Camera();
camera.resize(800, 700);

/** Where a box lands on the screen in the view that fits it. */
function landing(box: Box, covers: Box[]) {
  const view = new Camera();
  view.resize(camera.width, camera.height);
  Object.assign(view, view.fitting(box, covers));
  const from = view.toScreen(box);
  const to = view.toScreen({ x: box.x + box.width, y: box.y + box.height });
  return { x: from.x, y: from.y, width: to.x - from.x, height: to.y - from.y };
}
const overlap = (a: Box, b: Box) =>
  a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;

describe('fitting a circuit into the view', () => {
  const circuit = { x: 0, y: -4, width: 30, height: 12 };

  test('puts it in the middle of a free bench', () => {
    const { x, y, width, height } = landing(circuit, []);
    expect(x + width / 2).toBeCloseTo(400);
    expect(y + height / 2).toBeCloseTo(350);
  });

  test('keeps it clear of the cards over the bench', () => {
    const covers = [
      { x: 12, y: 12, width: 260, height: 270 },
      { x: 600, y: 12, width: 188, height: 50 },
      { x: 200, y: 650, width: 400, height: 38 },
    ];
    const place = landing(circuit, covers);
    for (const cover of covers) expect(overlap(place, cover)).toBe(false);
  });

  test('goes underneath when the cards leave hardly any room', () => {
    const { x, width } = landing(circuit, [{ x: 50, y: 50, width: 700, height: 600 }]);
    expect(x + width / 2).toBeCloseTo(400);
  });
});
