import type { Point } from '@livebench/catalog';
import { paths, skillById, skills } from '../../content/index.ts';
import type { PathId, Skill } from '../../model/types.ts';

/** Where the introduction ends and all paths begin. */
export const CENTRE: Point = { x: 0, y: 0 };

/** Free board around the outermost skills, in grid units. */
const MARGIN = 4.5;

export const isMilestone = (skill: Skill): boolean => skill.id.startsWith('build-');

/** Half the width and height of the package that a skill is drawn as. */
export const bodySize = (skill: Skill): Point =>
  isMilestone(skill) ? { x: 1.15, y: 1.15 } : { x: 0.95, y: 0.7 };

const introduction = skills.filter((skill) => skill.path === null);
export const lastStep = introduction.at(-1) as Skill;

export interface Trace {
  key: string;
  /** The skill that has to be passed for current to flow here. */
  from: Skill;
  /** Null for the trace that feeds the centre. */
  to: Skill | null;
  points: Point[];
  length: number;
}

/** Like a trace on a circuit board: straight, one stretch at 45 degrees, and straight again. */
export function route(a: Point, b: Point): Point[] {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const slanted = Math.min(Math.abs(dx), Math.abs(dy));
  const straight = (Math.max(Math.abs(dx), Math.abs(dy)) - slanted) / 2;
  const along =
    Math.abs(dx) >= Math.abs(dy)
      ? { x: Math.sign(dx) * straight, y: 0 }
      : { x: 0, y: Math.sign(dy) * straight };
  // Without a bend there is nothing between the ends.
  if (slanted === 0 || straight === 0) return [a, b];
  return [a, { x: a.x + along.x, y: a.y + along.y }, { x: b.x - along.x, y: b.y - along.y }, b];
}

export function lengthOf(points: readonly Point[]): number {
  let sum = 0;
  for (let i = 1; i < points.length; i += 1) {
    const [a, b] = [points[i - 1] as Point, points[i] as Point];
    sum += Math.hypot(b.x - a.x, b.y - a.y);
  }
  return sum;
}

/** The point at a distance along a trace. */
export function pointAlong(points: readonly Point[], distance: number): Point {
  let left = Math.max(0, distance);
  for (let i = 1; i < points.length; i += 1) {
    const [a, b] = [points[i - 1] as Point, points[i] as Point];
    const length = Math.hypot(b.x - a.x, b.y - a.y);
    if (left <= length) {
      const t = length === 0 ? 0 : left / length;
      return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
    }
    left -= length;
  }
  return points.at(-1) as Point;
}

const trace = (from: Skill, to: Skill | null, start: Point, end: Point): Trace => {
  const points = route(start, end);
  return { key: `${from.id} ${to?.id ?? ''}`, from, to, points, length: lengthOf(points) };
};

/** Paths start at the centre, whichever step of the introduction opens them. */
export const traces: Trace[] = [
  trace(lastStep, null, lastStep.at, CENTRE),
  ...skills.flatMap((to) =>
    to.after.flatMap((id) => {
      const from = skillById.get(id);
      if (!from) return [];
      const fromCentre = from.path === null && to.path !== null;
      return [trace(from, to, fromCentre ? CENTRE : from.at, to.at)];
    }),
  ),
];

/** The traces that lead from the centre to a skill, by the shortest way through passed skills. */
export function wayTo(skill: Skill, passed: ReadonlySet<string>): Trace[] {
  const queue: { at: Skill; way: Trace[] }[] = [{ at: skill, way: [] }];
  const seen = new Set<string>();
  for (let step = queue.shift(); step; step = queue.shift()) {
    const { at, way } = step;
    if (seen.has(at.id)) continue;
    seen.add(at.id);
    for (const t of traces.filter((t) => t.to?.id === at.id)) {
      if (t.points[0] === CENTRE || t.from.after.length === 0) return [t, ...way];
      if (passed.has(t.from.id)) queue.push({ at: t.from, way: [t, ...way] });
    }
  }
  return [];
}

const all = [CENTRE, ...skills.map((skill) => skill.at), ...paths.map((path) => path.sign)];
const min = (axis: 'x' | 'y') => Math.min(...all.map((p) => p[axis])) - MARGIN;
const max = (axis: 'x' | 'y') => Math.max(...all.map((p) => p[axis])) + MARGIN;

/** The board grows with its skills. */
export const board = {
  x: min('x'),
  y: min('y'),
  width: max('x') - min('x'),
  height: max('y') - min('y'),
};

/**
 * How strongly each path claims a place on the board. The shares add up to one, and `null` is the
 * ground around the introduction.
 */
export function regionShares({ x, y }: Point): Map<PathId | null, number> {
  const nearest = new Map<PathId | null, number>([[null, Math.hypot(x, y)]]);
  for (const { path, at } of skills) {
    const distance = Math.hypot(at.x - x, at.y - y);
    if (distance < (nearest.get(path) ?? Number.POSITIVE_INFINITY)) nearest.set(path, distance);
  }
  const closest = Math.min(...nearest.values());
  let sum = 0;
  for (const [path, distance] of nearest) {
    const share = Math.exp(-(distance - closest) * 2.2);
    nearest.set(path, share);
    sum += share;
  }
  for (const [path, share] of nearest) nearest.set(path, share / sum);
  return nearest;
}

/** True where a skill or its name covers the board. */
export const isCovered = ({ x, y }: Point): boolean =>
  Math.hypot(x, y) < 2 ||
  skills.some((skill) => {
    const size = bodySize(skill);
    const down = y - skill.at.y;
    return Math.abs(skill.at.x - x) < size.x + 0.7 && down > -size.y - 0.6 && down < size.y + 1.5;
  });
