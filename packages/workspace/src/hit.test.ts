import { catalog, type Point } from '@livebench/catalog';
import { addPart, createDocument } from '@livebench/document';
import { expect, test } from 'vitest';
import { handlePosition, handleValue, hitTest } from './hit.ts';

function knob(position: number, turned: { rotation?: 0 | 90; mirrored?: boolean } = {}) {
  const circuit = createDocument('Test');
  const definition = catalog.get('potentiometer');
  if (!definition) throw new Error('No potentiometer');
  const part = addPart(circuit, definition, { x: 10, y: 4 }, turned);
  part.params.position = position;
  const turnTo = (at: Point) => handleValue(part, definition, at);
  return { circuit, part, turnTo, tip: handlePosition(part, definition) ?? { x: 0, y: 0 } };
}

test.each([{}, { rotation: 90 as const }, { mirrored: true }])(
  'the pointer of a knob %o follows the mouse',
  (turned) => {
    const { turnTo } = knob(0.5, turned);
    for (const position of [0.1, 0.35, 0.5, 0.9]) {
      expect(turnTo(knob(position, turned).tip)).toBeCloseTo(position, 2);
    }
  },
);

test('a knob stops at its end and does not jump to the other one', () => {
  const below = { x: 10, y: 6 };
  expect(knob(0.95).turnTo(below)).toBe(1);
  expect(knob(0.05).turnTo(below)).toBe(0);
});

test('a knob is turned by its pointer, and the part is moved by the rest of it', () => {
  const { circuit, part, tip } = knob(0.5);
  expect(hitTest(circuit, catalog, tip, 0.2)?.kind).toBe('control');
  expect(hitTest(circuit, catalog, { x: 10, y: 4.3 }, 0.2)).toEqual({ kind: 'part', id: part.id });
});
