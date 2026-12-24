import type { Point } from '@livebench/catalog';
import { lessonPlaces, paths, skillById, skills } from '../../content/index.ts';
import type { LessonPlace, Skill } from '../../model/types.ts';

/** Where the introduction ends and all paths begin. */
export const CENTRE: Point = { x: 0, y: 0 };

/** Free bench around the outermost skills, in grid units. */
const MARGIN = 4;

/** Half the width and height of the picture of a skill. */
export const pictureSize = (skill: Skill): Point =>
  typeof skill.picture === 'string' ? { x: 2.5, y: 2.05 } : { x: 2, y: 1.45 };

/** Half the width and height of the paper tag of a lesson. */
export const TAG: Point = { x: 2.3, y: 0.7 };

const introduction = skills.filter((skill) => skill.path === null);
export const lastStep = introduction.at(-1) as Skill;

export interface Wire {
  key: string;
  /** The skill that has to be passed for current to flow here. */
  from: Skill;
  /** Null for the wire that feeds the centre. */
  to: Skill | null;
  points: Point[];
  length: number;
}

const outward = ({ x, y }: Point): Point => {
  const distance = Math.hypot(x, y);
  return distance === 0 ? { x: 0, y: 0 } : { x: x / distance, y: y / distance };
};

/** A wire that lies loosely on the bench and leads away from the centre. */
export function curve(a: Point, b: Point): Point[] {
  const reach = Math.hypot(b.x - a.x, b.y - a.y) * 0.42;
  const straight = outward({ x: b.x - a.x, y: b.y - a.y });
  const bent = (at: Point): Point => {
    const out = outward(at);
    // Wires that lead back towards the centre, such as the introduction's, stay almost straight.
    if (out.x * straight.x + out.y * straight.y <= 0.2) return straight;
    return out;
  };
  const [leave, arrive] = [bent(a), bent(b)];
  const c = { x: a.x + leave.x * reach, y: a.y + leave.y * reach };
  // Arriving level gives each wire its own swing.
  const level = outward({ x: arrive.x * 1.6, y: arrive.y * 0.6 });
  const d = { x: b.x - level.x * reach, y: b.y - level.y * reach };
  const steps = 28;
  return Array.from({ length: steps + 1 }, (_, i) => {
    const t = i / steps;
    const s = 1 - t;
    const at = (p: number, q: number, r: number, e: number) =>
      s ** 3 * p + 3 * s * s * t * q + 3 * s * t * t * r + t ** 3 * e;
    return { x: at(a.x, c.x, d.x, b.x), y: at(a.y, c.y, d.y, b.y) };
  });
}

export function lengthOf(points: readonly Point[]): number {
  let sum = 0;
  for (let i = 1; i < points.length; i += 1) {
    const [a, b] = [points[i - 1] as Point, points[i] as Point];
    sum += Math.hypot(b.x - a.x, b.y - a.y);
  }
  return sum;
}

/** The point at a distance along a wire. */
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

const wire = (from: Skill, to: Skill | null, start: Point, end: Point): Wire => {
  const points = curve(start, end);
  return { key: `${from.id} ${to?.id ?? ''}`, from, to, points, length: lengthOf(points) };
};

/** Height of the names on the map, in grid units. */
export const NAME_SIZE = 0.52;

/**
 * Where the name of a skill goes: below its picture, or beside it if a wire comes from below. The
 * introduction leaves the right side to the paths.
 */
export function namePlace(skill: Skill): {
  x: number;
  y: number;
  align: 'center' | 'left' | 'right';
} {
  const half = pictureSize(skill);
  const { x, y } = skill.at;
  const fromBelow = wires.some(({ from, to, points }) => {
    if (from !== skill && to !== skill) return false;
    const end = (to === skill ? points[0] : points.at(-1)) as Point;
    return end.y - y > Math.abs(end.x - x);
  });
  if (!fromBelow) return { x: 0, y: half.y + 0.55, align: 'center' };
  if (skill.path === null) return { x: -half.x - 0.2, y: 0, align: 'right' };
  return { x: half.x + 0.2, y: 0, align: 'left' };
}

/** Paths start at the centre, whichever step of the introduction opens them. */
const startsAtCentre = (from: Skill, to: Skill) => from.path === null && to.path !== null;

export const wires: Wire[] = [
  wire(lastStep, null, lastStep.at, CENTRE),
  ...skills.flatMap((to) =>
    to.after.flatMap((id) => {
      const from = skillById.get(id);
      if (!from) return [];
      return [wire(from, to, startsAtCentre(from, to) ? CENTRE : from.at, to.at)];
    }),
  ),
];

/** The wires that lead from the centre to a skill, by the shortest way through passed skills. */
export function wayTo(skill: Skill, passed: ReadonlySet<string>): Wire[] {
  const queue: { at: Skill; way: Wire[] }[] = [{ at: skill, way: [] }];
  const seen = new Set<string>();
  for (let step = queue.shift(); step; step = queue.shift()) {
    const { at, way } = step;
    if (seen.has(at.id)) continue;
    seen.add(at.id);
    for (const w of wires.filter(({ to }) => to?.id === at.id)) {
      if (startsAtCentre(w.from, at) || w.from.after.length === 0) return [w, ...way];
      if (passed.has(w.from.id)) queue.push({ at: w.from, way: [w, ...way] });
    }
  }
  return [];
}

/** The string that ties the tag of a lesson to its skill. It starts at the hole in the tag. */
export function stringOf({ at, for: [first] }: LessonPlace): { hole: Point; end: Point } {
  const to = skillById.get(first)?.at ?? at;
  const side = to.x < at.x ? -1 : 1;
  return { hole: { x: at.x + side * (TAG.x - 0.28), y: at.y }, end: to };
}

const all = [
  CENTRE,
  ...skills.map((skill) => skill.at),
  ...paths.map((path) => path.sign),
  ...lessonPlaces.map((lesson) => lesson.at),
];
const min = (axis: 'x' | 'y') => Math.min(...all.map((p) => p[axis])) - MARGIN;
const max = (axis: 'x' | 'y') => Math.max(...all.map((p) => p[axis])) + MARGIN;

/** The part of the bench that is in use. It grows with the skills. */
export const area = {
  x: min('x'),
  y: min('y'),
  width: max('x') - min('x'),
  height: max('y') - min('y'),
};
