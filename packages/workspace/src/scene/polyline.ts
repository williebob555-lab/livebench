import type { Point } from '@livebench/catalog';
import { GraphicsPath, Matrix, type Polygon } from 'pixi.js';

/** Curves are flattened at this many pixels per grid unit, which stays smooth at any zoom. */
export const DETAIL = 48;

const cache = new Map<string, Point[]>();

/** The points of a continuous SVG path in grid units. */
export function flattenPath(d: string): Point[] {
  const known = cache.get(d);
  if (known) return known;
  const path = new GraphicsPath(d).transform(new Matrix().scale(DETAIL, DETAIL));
  const shape = path.shapePath.shapePrimitives[0]?.shape as Polygon | undefined;
  const flat = shape?.points ?? [];
  const points: Point[] = [];
  for (let index = 0; index + 1 < flat.length; index += 2) {
    points.push({ x: (flat[index] as number) / DETAIL, y: (flat[index + 1] as number) / DETAIL });
  }
  cache.set(d, points);
  return points;
}

/** Replaces the corners of a wire with small arcs. */
export function roundCorners(points: readonly Point[], radius: number): Point[] {
  const result: Point[] = [];
  points.forEach((point, index) => {
    const before = points[index - 1];
    const after = points[index + 1];
    if (!before || !after) {
      result.push(point);
      return;
    }
    const lengthIn = Math.hypot(point.x - before.x, point.y - before.y);
    const lengthOut = Math.hypot(after.x - point.x, after.y - point.y);
    const reach = Math.min(radius, lengthIn / 2, lengthOut / 2);
    if (reach === 0) return;
    const start = towards(point, before, reach / lengthIn);
    const end = towards(point, after, reach / lengthOut);
    const steps = 6;
    for (let step = 0; step <= steps; step += 1) {
      const t = step / steps;
      result.push(towards(towards(start, point, t), towards(point, end, t), t));
    }
  });
  return result;
}

const towards = (from: Point, to: Point, t: number): Point => ({
  x: from.x + (to.x - from.x) * t,
  y: from.y + (to.y - from.y) * t,
});

export const lengthOf = (points: readonly Point[]): number =>
  points.reduce((sum, point, index) => {
    const before = points[index - 1];
    return before ? sum + Math.hypot(point.x - before.x, point.y - before.y) : 0;
  }, 0);

/** Takes a piece off the start of a line. */
export function shortened(points: readonly Point[], by: number): Point[] {
  let left = by;
  for (let index = 1; index < points.length; index += 1) {
    const from = points[index - 1] as Point;
    const to = points[index] as Point;
    const step = Math.hypot(to.x - from.x, to.y - from.y);
    if (step > left) return [towards(from, to, left / step), ...points.slice(index)];
    left -= step;
  }
  return [...points];
}
