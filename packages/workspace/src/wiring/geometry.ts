import {
  type Catalog,
  effectiveParams,
  faceOf,
  type PartControl,
  type PartDefinition,
  type Point,
  type SymbolDefinition,
  type TerminalDefinition,
} from '@livebench/catalog';
import {
  type CircuitDocument,
  type Endpoint,
  endpointPosition,
  faceSize,
  type Note,
  type Part,
  packageOf,
  partToBench,
  type Wire,
} from '@livebench/document';

export interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}

export const samePoint = (a: Point, b: Point): boolean => a.x === b.x && a.y === b.y;

export const pointKey = (point: Point): string => `${point.x},${point.y}`;

/** The symbol as it looks with the part's current settings. */
export function symbolOf(
  definition: PartDefinition,
  part: Pick<Part, 'params' | 'preset' | 'onBoard'>,
): SymbolDefinition {
  const real = packageOf(part, definition);
  if (real) return real.symbol;
  const symbol =
    definition.symbolFor?.(effectiveParams(definition, part), part.preset) ?? definition.symbol;
  const { bounds } = symbol;
  // A resistor lies in one row of holes and leaves the rows beside it free.
  return part.onBoard && bounds.height === 2
    ? { ...symbol, bounds: { ...bounds, y: bounds.y + 0.5, height: 1 } }
    : symbol;
}

/** What can be operated on the part as it is now. */
export const controlsOf = (part: Part, definition: PartDefinition): readonly PartControl[] =>
  packageOf(part, definition)?.controls ?? definition.controls ?? [];

const NOTE_LINE = 0.85;

/** Roughly where the text of a note is. */
export function noteBox({ at, text }: Note): Box {
  const lines = text.split('\n');
  const longest = Math.max(4, ...lines.map((line) => line.length));
  return { x: at.x, y: at.y, width: longest * 0.36, height: lines.length * NOTE_LINE };
}

/** The part's selection box on the bench. */
export function partBox(part: Part, definition: PartDefinition): Box {
  const face = faceOf(definition, part.model);
  if (face) return { ...part.at, ...faceSize(part, face) };
  const { x, y, width, height } = symbolOf(definition, part).bounds;
  const a = partToBench(part, { x, y });
  const b = partToBench(part, { x: x + width, y: y + height });
  return {
    x: Math.min(a.x, b.x),
    y: Math.min(a.y, b.y),
    width: Math.abs(a.x - b.x),
    height: Math.abs(a.y - b.y),
  };
}

export const boxContains = (box: Box, point: Point, margin = 0): boolean =>
  point.x >= box.x - margin &&
  point.y >= box.y - margin &&
  point.x <= box.x + box.width + margin &&
  point.y <= box.y + box.height + margin;

export const boxesOverlap = (a: Box, b: Box): boolean =>
  a.x <= b.x + b.width && b.x <= a.x + a.width && a.y <= b.y + b.height && b.y <= a.y + a.height;

export function boxAround(points: Iterable<Point>): Box | undefined {
  let left = Number.POSITIVE_INFINITY;
  let top = Number.POSITIVE_INFINITY;
  let right = Number.NEGATIVE_INFINITY;
  let bottom = Number.NEGATIVE_INFINITY;
  for (const { x, y } of points) {
    left = Math.min(left, x);
    top = Math.min(top, y);
    right = Math.max(right, x);
    bottom = Math.max(bottom, y);
  }
  return left > right ? undefined : { x: left, y: top, width: right - left, height: bottom - top };
}

/** Everything drawn in the circuit, or undefined if it is empty. */
export function documentBox(
  document: CircuitDocument,
  catalog: Catalog,
  /** What else has to be in view, such as the names of the parts. */
  more: readonly Box[] = [],
): Box | undefined {
  const points: Point[] = more.flatMap((box) => [
    box,
    { x: box.x + box.width, y: box.y + box.height },
  ]);
  for (const part of Object.values(document.parts)) {
    const definition = catalog.get(part.type);
    if (!definition) continue;
    const box = partBox(part, definition);
    // The cables of an instrument hang below it.
    const below = definition.face ? 3.5 : 0;
    points.push(box, { x: box.x + box.width, y: box.y + box.height + below });
  }
  for (const wire of Object.values(document.wires)) points.push(...wire.via);
  for (const junction of Object.values(document.junctions)) points.push(junction.at);
  for (const note of Object.values(document.notes)) {
    const box = noteBox(note);
    points.push(box, { x: box.x + box.width, y: box.y + box.height });
  }
  return boxAround(points);
}

/** The wire's corners including both ends, or undefined if an end is missing. */
export function wirePath(
  document: CircuitDocument,
  catalog: Catalog,
  wire: Pick<Wire, 'from' | 'to' | 'via'>,
): Point[] | undefined {
  const from = endpointPosition(document, catalog, wire.from);
  const to = endpointPosition(document, catalog, wire.to);
  return from && to ? [from, ...wire.via, to] : undefined;
}

/** Drops points that repeat or lie on a straight line between their neighbours. */
export function simplifyPath(points: readonly Point[]): Point[] {
  const result: Point[] = [];
  for (const point of points) {
    const last = result.at(-1);
    if (last && samePoint(last, point)) continue;
    const before = result.at(-2);
    if (before && last && isBetween(before, last, point)) result.pop();
    result.push(point);
  }
  return result;
}

function isBetween(a: Point, middle: Point, b: Point): boolean {
  const cross = (middle.x - a.x) * (b.y - a.y) - (middle.y - a.y) * (b.x - a.x);
  const along = (middle.x - a.x) * (b.x - middle.x) + (middle.y - a.y) * (b.y - middle.y);
  return cross === 0 && along >= 0;
}

/**
 * Cuts out every piece where a path comes back to a point it has been at, so that it never runs
 * over itself. Only for right-angled paths on the grid. Others come back as they are.
 */
export function withoutLoops(points: readonly Point[]): Point[] {
  const path = simplifyPath(points);
  const isSquare = path.every((point, index) => {
    const next = path[index + 1];
    const isOnGrid = Number.isInteger(point.x) && Number.isInteger(point.y);
    return isOnGrid && (!next || next.x === point.x || next.y === point.y);
  });
  const [start] = path;
  if (!isSquare || !start) return path;
  const steps = [start];
  const seen = new Map([[pointKey(start), 0]]);
  for (const goal of path.slice(1)) {
    let at = steps.at(-1) as Point;
    while (!samePoint(at, goal)) {
      at = { x: at.x + Math.sign(goal.x - at.x), y: at.y + Math.sign(goal.y - at.y) };
      const before = seen.get(pointKey(at));
      if (before === undefined) {
        seen.set(pointKey(at), steps.length);
        steps.push(at);
        continue;
      }
      for (const cut of steps.splice(before + 1)) seen.delete(pointKey(cut));
    }
  }
  return simplifyPath(steps);
}

export interface PathHit {
  distance: number;
  /** Index of the straight piece, counted from the start. */
  segment: number;
  /** Closest point on the path. */
  at: Point;
}

export function nearestOnPath(points: readonly Point[], target: Point): PathHit | undefined {
  let best: PathHit | undefined;
  for (let index = 0; index + 1 < points.length; index += 1) {
    const a = points[index] as Point;
    const b = points[index + 1] as Point;
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const length = dx * dx + dy * dy;
    const t = length === 0 ? 0 : ((target.x - a.x) * dx + (target.y - a.y) * dy) / length;
    const clamped = Math.min(1, Math.max(0, t));
    const at = { x: a.x + clamped * dx, y: a.y + clamped * dy };
    const distance = Math.hypot(target.x - at.x, target.y - at.y);
    if (!best || distance < best.distance) best = { distance, segment: index, at };
  }
  return best;
}

/** The nearest grid point that lies on the piece of wire, or undefined if none does. */
export function gridPointOnSegment(a: Point, b: Point, near: Point): Point | undefined {
  const clamp = (value: number, p: number, q: number) =>
    Math.min(Math.max(p, q), Math.max(Math.min(p, q), Math.round(value)));
  const point = { x: clamp(near.x, a.x, b.x), y: clamp(near.y, a.y, b.y) };
  return (b.x - a.x) * (point.y - a.y) === (b.y - a.y) * (point.x - a.x) ? point : undefined;
}

export const snap = (point: Point): Point => ({ x: Math.round(point.x), y: Math.round(point.y) });

export interface PlacedTerminal {
  end: { part: string; terminal: string };
  at: Point;
  /** Direction in which a wire leaves it, on the bench. */
  leaves: Point;
}

export const LEAVES: Record<TerminalDefinition['leaves'], Point> = {
  left: { x: -1, y: 0 },
  right: { x: 1, y: 0 },
  up: { x: 0, y: -1 },
  down: { x: 0, y: 1 },
};

/** Where wires can be attached. Parts with a front panel are connected with their leads. */
export function placedTerminals(part: Part, definition: PartDefinition): PlacedTerminal[] {
  if (definition.face) return [];
  const pins = packageOf(part, definition)?.terminals;
  return definition.terminals.map((terminal) => {
    const pin = pins?.[terminal.id];
    // Wires leave a chip on the side where the pin is.
    const leaves = pin ? { x: 0, y: pin.y < 0 ? -1 : 1 } : LEAVES[terminal.leaves];
    return {
      end: { part: part.id, terminal: terminal.id },
      at: partToBench(part, pin ?? terminal.at),
      leaves: partToBench({ ...part, at: { x: 0, y: 0 } }, leaves),
    };
  });
}

export const endpointId = (end: Endpoint): string =>
  'junction' in end ? end.junction : `${end.part}/${end.terminal}`;

/** The same for a step and its way back. */
export const stepKey = (a: Point, b: Point): string =>
  a.x < b.x || a.y < b.y ? `${pointKey(a)},${pointKey(b)}` : `${pointKey(b)},${pointKey(a)}`;

/** The pieces of one grid unit that a path is made of. Slanted pieces are left out. */
export function stepsOf(path: readonly Point[]): [from: Point, to: Point][] {
  return path.slice(1).flatMap((end, index) => {
    const start = path[index] as Point;
    const dx = Math.sign(end.x - start.x);
    const dy = Math.sign(end.y - start.y);
    if (dx !== 0 && dy !== 0) return [];
    const length = Math.abs(end.x - start.x) + Math.abs(end.y - start.y);
    return Array.from({ length }, (_, step): [Point, Point] => [
      { x: start.x + step * dx, y: start.y + step * dy },
      { x: start.x + (step + 1) * dx, y: start.y + (step + 1) * dy },
    ]);
  });
}
