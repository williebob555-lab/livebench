import { describe, expect, test } from 'vitest';
import { Pose, pairPaths, Trace, tieEnds } from './motion.ts';

const corner = [
  { x: 0, y: 0 },
  { x: 4, y: 0 },
  { x: 4, y: 4 },
];

describe('a part on the move', () => {
  test('arrives at its place and then rests', () => {
    const pose = new Pose();
    pose.x = 5;
    pose.angle = 90;
    pose.lift = 1;
    expect(pose.isStill).toBe(false);
    for (let frame = 0; frame < 60; frame += 1) pose.advance(1 / 60, null);
    expect(pose.isStill).toBe(true);
  });

  test('is with the hand within a few frames', () => {
    const pose = new Pose();
    for (let frame = 0; frame < 5; frame += 1) pose.advance(1 / 60, { x: 0.4, y: -0.3 });
    expect(pose.x).toBeCloseTo(0.4, 2);
    expect(pose.lift).toBeGreaterThan(0.7);
  });

  test('looks the same as before right after the document has turned it', () => {
    const pose = new Pose();
    pose.angle = -90;
    const drawn = pose.apply({ x: 0, y: 2 }, { x: 0, y: 0 });
    expect(drawn.x).toBeCloseTo(2);
    expect(drawn.y).toBeCloseTo(0);
  });
});

describe('a wire on the move', () => {
  test('keeps the corners of both shapes', () => {
    const [from, to] = pairPaths(corner, [corner[0], corner[2]] as typeof corner);
    expect(from).toHaveLength(to.length);
    expect(from).toContainEqual({ x: 4, y: 0 });
    expect(to[1]?.x).toBeCloseTo(2);
  });

  test('ends in exactly its new shape', () => {
    const trace = new Trace(corner);
    const target = [
      { x: 0, y: 0 },
      { x: 0, y: 6 },
      { x: 4, y: 6 },
      { x: 4, y: 4 },
    ];
    trace.retarget(target);
    expect(trace.isStill).toBe(false);
    for (let frame = 0; frame < 60; frame += 1) trace.advance(0.3);
    expect(trace.points).toEqual(target);
    expect(trace.isStill).toBe(true);
  });

  test('stays square while its ends are pulled along', () => {
    expect(tieEnds(corner, { x: 0, y: 1 }, { x: 5, y: 4 })).toEqual([
      { x: 0, y: 1 },
      { x: 5, y: 1 },
      { x: 5, y: 4 },
    ]);
  });
});

test('a wire in the hand stays square while it changes', () => {
  const trace = new Trace([corner[0], corner[1]] as typeof corner);
  const isSquare = () =>
    trace.points.every(({ x, y }, index) => {
      const next = trace.points[index + 1];
      return !next || Math.abs(next.x - x) < 1e-6 || Math.abs(next.y - y) < 1e-6;
    });
  for (const target of [
    corner,
    [corner[0], { x: 0, y: 4 }, { x: 5, y: 4 }],
    [corner[0], { x: 0, y: 3 }],
    [corner[0], { x: 0, y: 3 }, { x: -6, y: 3 }, { x: -6, y: 9 }],
  ]) {
    trace.retargetSquarely(target as typeof corner);
    trace.advance(0.5);
    expect(isSquare()).toBe(true);
  }
});
