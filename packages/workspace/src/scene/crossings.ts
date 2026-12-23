import type { Point } from '@livebench/catalog';

/** Half the length of an arch, and how high it rises, in grid units. */
const REACH = 0.8;
export const RISE = 0.55;
/** No arch this close to an end, where the wire is joined to something. */
const END = 0.06;

/** A stretch of a wire that rises over others: where it is flat again at both ends. */
export interface Arch {
  from: number;
  to: number;
}

interface Wire {
  points: readonly Point[];
}

/**
 * Finds where wires cross without being joined. The one that runs more from side to side goes over
 * the other, so that it is always clear which is which. Returns the arches of each wire, in order.
 */
export function archesOf(wires: readonly Wire[]): Arch[][] {
  const crossings: number[][] = wires.map(() => []);
  const measured = wires.map(measure);
  for (let one = 0; one < wires.length; one += 1) {
    const a = measured[one] as Measured;
    for (let two = one + 1; two < wires.length; two += 1) {
      const b = measured[two] as Measured;
      if (a.right < b.left || b.right < a.left || a.low < b.top || b.low < a.top) continue;
      for (const p of a.segments) {
        for (const q of b.segments) {
          const hit = crossing(p, q);
          if (!hit) continue;
          const [onA, onB] = hit;
          if (!isInside(onA, a.length) || !isInside(onB, b.length)) continue;
          if (levelness(p) > levelness(q)) crossings[one]?.push(onA);
          else crossings[two]?.push(onB);
        }
      }
    }
  }
  return crossings.map((places, index) => merge(places, (measured[index] as Measured).length));
}

/** Height and slope of an arched wire at a distance from its start. */
export function liftAt(arches: readonly Arch[], distance: number): { lift: number; slope: number } {
  for (const { from, to } of arches) {
    if (distance <= from || distance >= to) continue;
    const isRising = distance - from < to - distance;
    // Several wires close together are crossed in one go, so the middle can be long and level.
    const run = Math.min(REACH, (to - from) / 2);
    const t = Math.min(1, (isRising ? distance - from : to - distance) / run);
    const height = RISE * Math.min(1, run / REACH);
    const slope = (height * 6 * t * (1 - t)) / run;
    return { lift: height * t * t * (3 - 2 * t), slope: isRising ? slope : -slope };
  }
  return { lift: 0, slope: 0 };
}

interface Segment {
  a: Point;
  b: Point;
  start: number;
}

interface Measured {
  segments: Segment[];
  length: number;
  left: number;
  right: number;
  top: number;
  low: number;
}

function measure({ points }: Wire): Measured {
  const segments: Segment[] = [];
  let length = 0;
  for (let index = 1; index < points.length; index += 1) {
    const a = points[index - 1] as Point;
    const b = points[index] as Point;
    segments.push({ a, b, start: length });
    length += Math.hypot(b.x - a.x, b.y - a.y);
  }
  const xs = points.map(({ x }) => x);
  const ys = points.map(({ y }) => y);
  return {
    segments,
    length,
    left: Math.min(...xs),
    right: Math.max(...xs),
    top: Math.min(...ys),
    low: Math.max(...ys),
  };
}

const isInside = (at: number, length: number): boolean => at > END && at < length - END;

const levelness = ({ a, b }: Segment): number =>
  Math.abs(b.x - a.x) / (Math.hypot(b.x - a.x, b.y - a.y) || 1);

/** Where two segments cross, as distances along their wires. */
function crossing(p: Segment, q: Segment): [number, number] | null {
  const px = p.b.x - p.a.x;
  const py = p.b.y - p.a.y;
  const qx = q.b.x - q.a.x;
  const qy = q.b.y - q.a.y;
  const area = px * qy - py * qx;
  if (Math.abs(area) < 1e-9) return null;
  const dx = q.a.x - p.a.x;
  const dy = q.a.y - p.a.y;
  const t = (dx * qy - dy * qx) / area;
  const u = (dx * py - dy * px) / area;
  // The end of a segment belongs to the next one, so that nothing is found twice.
  if (t < 0 || t >= 1 || u < 0 || u >= 1) return null;
  return [p.start + t * Math.hypot(px, py), q.start + u * Math.hypot(qx, qy)];
}

function merge(places: number[], length: number): Arch[] {
  const arches: Arch[] = [];
  for (const at of places.sort((a, b) => a - b)) {
    const from = Math.max(0, at - REACH);
    const to = Math.min(length, at + REACH);
    const last = arches.at(-1);
    if (last && from < last.to) last.to = to;
    else arches.push({ from, to });
  }
  return arches;
}
