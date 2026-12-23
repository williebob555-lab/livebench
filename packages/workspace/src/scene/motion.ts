import type { Point } from '@livebench/catalog';
import { simplifyPath } from '../wiring/geometry.ts';

/** Seconds in which a thing covers about two thirds of the way to where it belongs. */
export const FOLLOW = { held: 0.009, settling: 0.045, wire: 0.045, pulled: 0.018 };
/** How a part in the hand looks: it comes towards the lamp, and its shadow falls further away. */
export const LIFT = {
  body: { x: -0.1, y: -0.3 },
  size: 0.05,
  shadow: { x: 0.45, y: 0.8 },
  shadowSize: 0.08,
  shadowAlpha: 0.4,
};
/** The spring that lifts a part and sets it down, with a small bounce. */
const STIFFNESS = 1100;
const DAMPING = 38;
const STEP = 1 / 240;
/** Seconds in which things come into view and disappear. */
export const APPEAR = 0.09;
export const VANISH = 0.13;
/** Offsets below this, in grid units, cannot be seen. */
const CLOSE = 0.004;

/** The share of the remaining way covered in this time. */
export const share = (seconds: number, follow: number): number => 1 - Math.exp(-seconds / follow);

/**
 * How a part is drawn compared with where the document has it. The document changes at once and
 * the picture catches up, so nothing the user does ever waits for a movement.
 */
export class Pose {
  /** From its place in the document to where it is drawn. */
  x = 0;
  y = 0;
  /** Degrees still to turn. */
  angle = 0;
  /** From -1, seen in a mirror, to 1. */
  flip = 1;
  /** 0 on the bench, 1 in the hand. */
  lift = 0;
  #speed = 0;
  /** It lies on something that is being carried. */
  rides = false;
  /** From 0 to 1 while it comes into view. */
  shown = 1;

  get isStill(): boolean {
    return (
      this.x === 0 &&
      this.y === 0 &&
      this.angle === 0 &&
      this.flip === 1 &&
      this.lift === 0 &&
      this.#speed === 0 &&
      this.shown === 1
    );
  }

  /** Gives it a jolt, as when it breaks. */
  kick(speed: number): void {
    this.#speed += speed;
  }

  /** Moves on towards `goal`: where the hand is, or its place if nobody holds it. */
  advance(seconds: number, held: Point | null): void {
    const goal = held ?? { x: 0, y: 0 };
    const near = share(seconds, held ? FOLLOW.held : FOLLOW.settling);
    this.x = approach(this.x, goal.x, near);
    this.y = approach(this.y, goal.y, near);
    this.angle = approach(this.angle, 0, near, 0.2);
    this.flip = approach(this.flip, 1, near);
    this.shown = Math.min(1, this.shown + seconds / APPEAR);
    const top = held ? 1 : 0;
    for (let left = Math.min(seconds, 0.1); left > 0; left -= STEP) {
      const step = Math.min(STEP, left);
      this.#speed += ((top - this.lift) * STIFFNESS - this.#speed * DAMPING) * step;
      this.lift += this.#speed * step;
    }
    if (Math.abs(this.lift - top) < 0.004 && Math.abs(this.#speed) < 0.1) {
      this.lift = top;
      this.#speed = 0;
    }
  }

  /** Arrives at once, for users who prefer less motion. */
  finish(held: Point | null): void {
    this.x = held?.x ?? 0;
    this.y = held?.y ?? 0;
    this.angle = 0;
    this.flip = 1;
    this.lift = held ? 1 : 0;
    this.#speed = 0;
    this.shown = 1;
  }

  /** Where a point of a part that belongs at `at` is drawn. */
  apply(point: Point, at: Point): Point {
    const size = 1 + LIFT.size * this.lift;
    const x = (point.x - at.x) * this.flip * size;
    const y = (point.y - at.y) * size;
    const angle = (this.angle * Math.PI) / 180;
    return {
      x: at.x + this.x + LIFT.body.x * this.lift + x * Math.cos(angle) - y * Math.sin(angle),
      y: at.y + this.y + LIFT.body.y * this.lift + x * Math.sin(angle) + y * Math.cos(angle),
    };
  }
}

const approach = (value: number, goal: number, near: number, close = CLOSE): number =>
  Math.abs(goal - value) < close ? goal : value + (goal - value) * near;

/** The path of a wire on its way from one shape to another. */
export class Trace {
  #points: Point[];
  /** The corners it is moving to, one for each of `#points`. */
  #goals: Point[];
  #target: Point[];

  constructor(target: readonly Point[], from: readonly Point[] = target) {
    this.#target = [...target];
    [this.#points, this.#goals] = pairPaths(from, target);
  }

  get points(): readonly Point[] {
    return this.#points;
  }

  get isStill(): boolean {
    return this.#points === this.#target;
  }

  retarget(target: readonly Point[]): void {
    if (samePath(target, this.#target)) return;
    this.#target = [...target];
    [this.#points, this.#goals] = pairPaths(simplifyPath(this.#points), target);
  }

  /**
   * As `retarget`, but a square wire never slants on its way. If its new shape is too different
   * for that, it takes it at once. For the wire in the hand, which has to be clear at all times.
   */
  retargetSquarely(target: readonly Point[]): void {
    if (samePath(target, this.#target)) return;
    const isSquare = !target.some((point, index) => directionTo(point, target[index + 1]) === '/');
    const pair = isSquare ? squarePair(simplifyPath(this.#points), target) : undefined;
    if (!isSquare) this.retarget(target);
    else {
      this.#target = [...target];
      [this.#points, this.#goals] = pair ?? [this.#target, this.#target];
    }
  }

  advance(near: number): void {
    if (this.isStill) return;
    let furthest = 0;
    this.#points = this.#points.map((point, index) => {
      const goal = this.#goals[index] as Point;
      const next = {
        x: point.x + (goal.x - point.x) * near,
        y: point.y + (goal.y - point.y) * near,
      };
      furthest = Math.max(furthest, Math.abs(goal.x - next.x), Math.abs(goal.y - next.y));
      return next;
    });
    if (furthest < CLOSE) this.#points = this.#target;
  }
}

const samePath = (a: readonly Point[], b: readonly Point[]): boolean =>
  a.length === b.length && a.every(({ x, y }, index) => x === b[index]?.x && y === b[index]?.y);

/**
 * Gives two paths the same number of points, so that one can turn into the other. The corners of
 * both are kept, so a wire has square corners when it sets off and when it arrives.
 */
export function pairPaths(from: readonly Point[], to: readonly Point[]): [Point[], Point[]] {
  const square = squarePair(from, to);
  if (square) return square;
  if (from.length === to.length) return [[...from], [...to]];
  const a = sharesAlong(from);
  const b = sharesAlong(to);
  const all = [...a, ...b].sort((x, y) => x - y);
  const kept = all.filter((value, index) => index === 0 || value - (all[index - 1] ?? 0) > 1e-5);
  return [kept.map((t) => pointAt(from, a, t)), kept.map((t) => pointAt(to, b, t))];
}

/** Pairs two square paths so that every piece stays square on the way, if that is possible. */
function squarePair(from: readonly Point[], to: readonly Point[]): [Point[], Point[]] | undefined {
  const missing = Math.abs(from.length - to.length);
  const shorter = from.length < to.length ? from : to;
  let best: { pair: [Point[], Point[]]; distance: number } | undefined;
  // New corners grow out of one that is there already.
  for (let grown = 0; grown < (missing === 0 ? 1 : shorter.length); grown += 1) {
    const filled = shorter.flatMap((point, index) =>
      Array.from({ length: index === grown ? missing + 1 : 1 }, () => ({ ...point })),
    );
    const pair: [Point[], Point[]] =
      shorter === from ? [filled, [...to]] : [[...from], missing === 0 ? [...to] : filled];
    const [a, b] = pair;
    const staysSquare = a.every((point, index) => {
      const before = directionTo(point, a[index + 1]);
      const after = directionTo(b[index] as Point, b[index + 1]);
      return before !== '/' && after !== '/' && (!before || !after || before === after);
    });
    if (!staysSquare) continue;
    const distance = a.reduce((sum, point, index) => {
      const goal = b[index] as Point;
      return sum + Math.hypot(goal.x - point.x, goal.y - point.y);
    }, 0);
    if (!best || distance < best.distance) best = { pair, distance };
  }
  return best?.pair;
}

/** Which way a piece of wire runs. Nothing if it has no length. */
function directionTo(from: Point, to: Point | undefined): '' | '-' | '|' | '/' {
  if (!to) return '';
  const isLevel = Math.abs(from.y - to.y) < 1e-6;
  const isUpright = Math.abs(from.x - to.x) < 1e-6;
  if (isLevel) return isUpright ? '' : '-';
  return isUpright ? '|' : '/';
}

/** How far along the path each point is, from 0 to 1. */
function sharesAlong(points: readonly Point[]): number[] {
  let length = 0;
  const lengths = points.map((point, index) => {
    const before = points[index - 1] ?? point;
    length += Math.hypot(point.x - before.x, point.y - before.y);
    return length;
  });
  return lengths.map((value, index) =>
    length === 0 ? index / Math.max(1, points.length - 1) : value / length,
  );
}

function pointAt(points: readonly Point[], shares: readonly number[], t: number): Point {
  const next = shares.findIndex((value) => value >= t - 1e-9);
  const b = points[next < 0 ? points.length - 1 : next] as Point;
  const a = points[next - 1];
  if (next <= 0 || !a) return { ...b };
  const start = shares[next - 1] as number;
  const span = (shares[next] as number) - start;
  const part = span === 0 ? 1 : (t - start) / span;
  return { x: a.x + (b.x - a.x) * part, y: a.y + (b.y - a.y) * part };
}

/**
 * Ties the ends of a wire to parts that are drawn away from their place. The pieces next to the
 * ends shift along, so a wire with square corners keeps them.
 */
export function tieEnds(points: readonly Point[], start: Point, end: Point): Point[] {
  const tied = points.map((point) => ({ ...point }));
  const pull = (index: number, inwards: 1 | -1, to: Point) => {
    const point = tied[index] as Point;
    const next = tied[index + inwards];
    const by = { x: to.x - point.x, y: to.y - point.y };
    if (next && tied.length > 2) {
      if (Math.abs(next.x - point.x) >= Math.abs(next.y - point.y)) next.y += by.y;
      else next.x += by.x;
    }
    tied[index] = { ...to };
  };
  if (tied.length < 2) return tied;
  pull(0, 1, start);
  pull(tied.length - 1, -1, end);
  return tied;
}
