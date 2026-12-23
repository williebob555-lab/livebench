import { catalog, type Point } from '@livebench/catalog';
import { addPart, createDocument } from '@livebench/document';
import { expect, test } from 'vitest';
import { gripOf, handlePosition, handleValue, hitTest, turnedFrom } from './hit.ts';
import { partBox } from './wiring/geometry.ts';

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

test('a knob is turned anywhere on it, and the part is moved by the rest of it', () => {
  const { circuit, part, tip } = knob(0.5);
  expect(hitTest(circuit, catalog, tip, 0.2)?.kind).toBe('control');
  expect(hitTest(circuit, catalog, { x: 10, y: 4.3 }, 0.2)?.kind).toBe('control');
  expect(hitTest(circuit, catalog, { x: 11.2, y: 4 }, 0.2)).toEqual({ kind: 'part', id: part.id });
});

test.each([{}, { rotation: 90 as const }, { mirrored: true }])(
  'a knob %o turns from where it is, wherever it is taken',
  (turned) => {
    const { part, turnTo } = knob(0.5, turned);
    const definition = catalog.get('potentiometer');
    if (!definition) throw new Error('No potentiometer');
    // Taken where the pointer would be at 0.8, and turned from there by a fifth of its way.
    const pointer = turnedFrom(part, definition, knob(0.8, turned).tip);
    expect(turnTo(pointer(knob(0.8, turned).tip))).toBeCloseTo(0.5, 2);
    expect(turnTo(pointer(knob(0.6, turned).tip))).toBeCloseTo(0.3, 2);
  },
);

test('a board without room between its holes has a grip to move it by', () => {
  const circuit = createDocument('Test');
  const definition = catalog.get('perfboard-3x7');
  if (!definition) throw new Error('No board');
  const board = addPart(circuit, definition, { x: 0, y: 0 });
  const { x, y, width, height } = gripOf(partBox(board, definition));
  const middle = { x: x + width / 2, y: y + height / 2 };
  expect(hitTest(circuit, catalog, middle, 0.3)).toEqual({ kind: 'part', id: board.id });
});
