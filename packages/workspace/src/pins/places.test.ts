import { expect, test } from 'vitest';
import { cornerAt, neighbour, placeIn } from './places.ts';

const area = { x: 100, y: 50, width: 1000, height: 600 };

test('a card belongs to the nearest corner', () => {
  expect(cornerAt({ x: 200, y: 100 }, area)).toBe('top-left');
  expect(cornerAt({ x: 700, y: 340 }, area)).toBe('top-right');
  expect(cornerAt({ x: 590, y: 360 }, area)).toBe('bottom-left');
  // Dragged beyond the bench.
  expect(cornerAt({ x: 2000, y: 900 }, area)).toBe('bottom-right');
});

test('cards count from the edge of the bench', () => {
  const at = (y: number) => ({ x: 0, y, width: 100, height: 100 });
  const down = [
    { id: 'a', box: at(0) },
    { id: 'b', box: at(110) },
  ];
  expect(placeIn('top-left', 20, down)).toBe('a');
  expect(placeIn('top-left', 100, down)).toBe('b');
  expect(placeIn('top-left', 300, down)).toBe(null);
  const up = [
    { id: 'a', box: at(500) },
    { id: 'b', box: at(390) },
  ];
  expect(placeIn('bottom-left', 580, up)).toBe('a');
  expect(placeIn('bottom-left', 500, up)).toBe('b');
  expect(placeIn('bottom-left', 100, up)).toBe(null);
});

test('arrow keys lead to the corner next to it', () => {
  expect(neighbour('top-left', 'ArrowRight')).toBe('top-right');
  expect(neighbour('top-left', 'ArrowUp')).toBe(null);
  expect(neighbour('bottom-right', 'ArrowUp')).toBe('top-right');
  expect(neighbour('bottom-right', 'Enter')).toBe(null);
});
