import { expect, test } from 'vitest';
import type { GestureId } from './gestures.ts';
import { Wheel } from './wheel.ts';

const STILL = { ctrlKey: false, shiftKey: false, altKey: false, metaKey: false };

/** Plays the vertical steps of one movement, and lists what each of them did. */
function play(
  steps: { x?: number; y?: number; at: number; ctrlKey?: boolean; altKey?: boolean }[],
  plain: GestureId = 'workspace.zoom',
) {
  const wheel = new Wheel((gesture, event) =>
    event.altKey ? gesture === 'workspace.scrollUp' : gesture === plain,
  );
  return steps.map(({ x = 0, y = 0, at, ...keys }) =>
    wheel.turn({
      ...STILL,
      ...keys,
      deltaX: x,
      deltaY: y,
      deltaMode: 0,
      timeStamp: at,
    } as WheelEvent),
  );
}

test('a smooth wheel only zooms, whatever the size of its steps', () => {
  const steps = [4, 18, 120, 60, 39, 41, 7, 1].map((y, index) => ({ y, at: index * 16 }));
  expect(play(steps).map(({ kind }) => kind)).toEqual(steps.map(() => 'zoom'));
});

test('small steps add up to the same zoom as one large step', () => {
  const total = (sizes: number[]) =>
    play(sizes.map((y, index) => ({ y, at: index * 16 }))).reduce(
      (product, step) => product * (step.kind === 'zoom' ? step.factor : 1),
      1,
    );
  expect(total([20, 30, 50])).toBeCloseTo(total([100]));
});

test('a movement that begins sideways moves the view until it pauses', () => {
  const steps = [
    { x: 12, y: 3, at: 0 },
    { x: 2, y: 9, at: 16 },
    { y: 50, at: 600 },
  ];
  expect(play(steps).map(({ kind }) => kind)).toEqual(['pan', 'pan', 'zoom']);
});

test('a key pressed in the middle changes what the wheel does', () => {
  const steps = [
    { y: 30, at: 0 },
    { y: 30, at: 16, altKey: true },
  ];
  expect(play(steps)[1]).toEqual({ kind: 'pan', x: 0, y: -30 });
});

test('the plain wheel can be mapped to moving the view', () => {
  expect(play([{ x: 2, y: 30, at: 0 }], 'workspace.scrollUp')).toEqual([
    { kind: 'pan', x: -2, y: -30 },
  ]);
});
