import { describe, expect, it } from 'vitest';
import { archesOf, liftAt, RISE } from './crossings.ts';

const wire = (...points: [number, number][]) => ({
  points: points.map(([x, y]) => ({ x, y })),
});

describe('crossing wires', () => {
  it('lifts the level wire over the upright one, whichever was drawn first', () => {
    const level = wire([0, 0], [10, 0]);
    const upright = wire([4, -5], [4, 5]);
    for (const [wires, index] of [
      [[level, upright], 0],
      [[upright, level], 1],
    ] as const) {
      const arches = archesOf(wires);
      expect(arches[1 - index]).toEqual([]);
      expect(arches[index]).toHaveLength(1);
      expect(liftAt(arches[index] ?? [], 4).lift).toBeCloseTo(RISE);
      expect(liftAt(arches[index] ?? [], 6).lift).toBe(0);
    }
  });

  it('leaves wires alone that are joined where they meet', () => {
    const arches = archesOf([wire([0, 0], [4, 0]), wire([4, 0], [8, 0]), wire([4, -3], [4, 0])]);
    expect(arches).toEqual([[], [], []]);
    expect(archesOf([wire([0, 0], [8, 0]), wire([4, 0], [4, 5])])).toEqual([[], []]);
  });

  it('crosses a bundle of wires in one go', () => {
    const [level] = archesOf([
      wire([0, 0], [10, 0]),
      wire([4, -5], [4, 5]),
      wire([5, -5], [5, 5]),
      wire([6, -5], [6, 5]),
    ]);
    expect(level).toHaveLength(1);
    for (const x of [4, 4.5, 5, 5.5, 6]) expect(liftAt(level ?? [], x).lift).toBeCloseTo(RISE);
  });

  it('comes down in time for an end that is near', () => {
    const [level] = archesOf([wire([0, 0], [4.3, 0]), wire([4, -5], [4, 5])]);
    expect(liftAt(level ?? [], 4.3).lift).toBe(0);
    expect(liftAt(level ?? [], 4).lift).toBeGreaterThan(0.1);
  });
});
