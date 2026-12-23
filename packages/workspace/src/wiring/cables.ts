import type { Catalog, Point } from '@livebench/catalog';
import type { CircuitDocument } from '@livebench/document';
import { type Box, partBox, wirePath } from './geometry.ts';
import { placeLabels } from './label-places.ts';
import { along, HANDLE, type PlacedLead } from './leads.ts';

/** Every cable has this many points, so that one shape can move into another. */
export const CABLE_POINTS = 56;

/** Room kept around the circuit and between the cables, in grid units. */
const CLEARANCE = 0.7;
const MARGIN = 8;
/** What it costs to lie on something, in grid units of detour. */
const COST = { part: 120, label: 50, wire: 45, face: 1.5, cable: 4 };

/** Enough for the longest cable to come to rest. */
const ROUNDS = 420;

/** A ground lead that reaches this far just hangs from its probe. A longer one is laid. */
const LOOSE = 7;

const distance = (a: Point, b: Point): number => Math.hypot(a.x - b.x, a.y - b.y);

/** A map of the bench in steps of one grid unit: how unwelcome a cable is in each place. */
class Ground {
  readonly left: number;
  readonly top: number;
  readonly columns: number;
  readonly rows: number;
  readonly cost: Float32Array;

  constructor(
    readonly area: Box,
    cost?: Float32Array,
  ) {
    this.left = Math.floor(area.x);
    this.top = Math.floor(area.y);
    this.columns = Math.ceil(area.width) + 2;
    this.rows = Math.ceil(area.height) + 2;
    this.cost = cost ?? new Float32Array(this.columns * this.rows);
  }

  copy(): Ground {
    return new Ground(this.area, this.cost.slice());
  }

  /** Whether there is room for a cable around this place. */
  holds({ x, y }: Point): boolean {
    const room = MARGIN / 2;
    const { left, top, columns, rows } = this;
    return x > left + room && y > top + room && x < left + columns - room && y < top + rows - room;
  }

  cell(x: number, y: number): number {
    const column = Math.min(this.columns - 1, Math.max(0, Math.round(x - this.left)));
    const row = Math.min(this.rows - 1, Math.max(0, Math.round(y - this.top)));
    return row * this.columns + column;
  }

  /** Between the grid points it changes gradually. */
  at({ x, y }: Point): number {
    const left = Math.floor(x);
    const top = Math.floor(y);
    const right = x - left;
    const down = y - top;
    const cost = (dx: number, dy: number) => this.cost[this.cell(left + dx, top + dy)] ?? 0;
    return (
      (cost(0, 0) * (1 - right) + cost(1, 0) * right) * (1 - down) +
      (cost(0, 1) * (1 - right) + cost(1, 1) * right) * down
    );
  }

  /** Which way it gets worse, scaled so that lying beside something holds a cable's weight. */
  slope({ x, y }: Point): Point {
    const by = 0.7;
    const dx = this.at({ x: x + by, y }) - this.at({ x: x - by, y });
    const dy = this.at({ x, y: y + by }) - this.at({ x, y: y - by });
    const strength = 0.03 / Math.max(6, Math.hypot(dx, dy));
    return { x: dx * strength, y: dy * strength };
  }

  /** The place itself counts, not what lies on the same spot twice. */
  mark(box: Box, cost: number, margin = 0): void {
    const right = Math.floor(box.x + box.width + margin);
    const bottom = Math.floor(box.y + box.height + margin);
    for (let y = Math.ceil(box.y - margin); y <= bottom; y += 1) {
      for (let x = Math.ceil(box.x - margin); x <= right; x += 1) {
        const cell = this.cell(x, y);
        this.cost[cell] = Math.max(this.cost[cell] ?? 0, cost);
      }
    }
  }

  add(points: readonly Point[], cost: number): void {
    const cells = new Set(
      points.flatMap(({ x, y }) => [this.cell(x, y), this.cell(x, y - 1), this.cell(x, y + 1)]),
    );
    for (const cell of cells) this.cost[cell] = (this.cost[cell] ?? 0) + cost;
  }

  /** The cheapest way from one place to another, in steps to the eight neighbours. */
  route(from: Point, to: Point): Point[] {
    const { columns, rows, cost } = this;
    const start = this.cell(from.x, from.y);
    const goal = this.cell(to.x, to.y);
    const total = new Float32Array(columns * rows).fill(Number.POSITIVE_INFINITY);
    const origin = new Int32Array(columns * rows).fill(-1);
    const queue = new Queue();
    const goalColumn = goal % columns;
    const goalRow = Math.floor(goal / columns);
    total[start] = 0;
    queue.push(start, 0);
    while (queue.size > 0) {
      const cell = queue.pop();
      if (cell === goal) break;
      const column = cell % columns;
      const row = Math.floor(cell / columns);
      for (let dy = -1; dy <= 1; dy += 1) {
        for (let dx = -1; dx <= 1; dx += 1) {
          const x = column + dx;
          const y = row + dy;
          if ((dx === 0 && dy === 0) || x < 0 || y < 0 || x >= columns || y >= rows) continue;
          const next = y * columns + x;
          const length = dx !== 0 && dy !== 0 ? Math.SQRT2 : 1;
          const reached = (total[cell] ?? 0) + length * (1 + (cost[next] ?? 0));
          if (reached >= (total[next] ?? 0) - 1e-5) continue;
          total[next] = reached;
          origin[next] = cell;
          queue.push(next, reached + Math.hypot(x - goalColumn, y - goalRow));
        }
      }
    }
    const path: Point[] = [];
    for (let cell = goal; cell !== -1; cell = origin[cell] ?? -1) {
      path.push({ x: this.left + (cell % columns), y: this.top + Math.floor(cell / columns) });
    }
    return path.reverse();
  }
}

/** A binary heap of cells, cheapest first. */
class Queue {
  readonly #cells: number[] = [];
  readonly #costs: number[] = [];

  get size(): number {
    return this.#cells.length;
  }

  push(cell: number, cost: number): void {
    let at = this.#cells.length;
    while (at > 0) {
      const parent = (at - 1) >> 1;
      if ((this.#costs[parent] as number) <= cost) break;
      this.#cells[at] = this.#cells[parent] as number;
      this.#costs[at] = this.#costs[parent] as number;
      at = parent;
    }
    this.#cells[at] = cell;
    this.#costs[at] = cost;
  }

  pop(): number {
    const first = this.#cells[0] as number;
    const cell = this.#cells.pop() as number;
    const cost = this.#costs.pop() as number;
    const size = this.#cells.length;
    if (size === 0) return first;
    let at = 0;
    for (;;) {
      let child = 2 * at + 1;
      if (child >= size) break;
      if (child + 1 < size && (this.#costs[child + 1] as number) < (this.#costs[child] as number)) {
        child += 1;
      }
      if ((this.#costs[child] as number) >= cost) break;
      this.#cells[at] = this.#cells[child] as number;
      this.#costs[at] = this.#costs[child] as number;
      at = child;
    }
    this.#cells[at] = cell;
    this.#costs[at] = cost;
    return first;
  }
}

/** Where the cable enters the handle of its tip. */
export const cableEnd = (lead: PlacedLead): Point => along(lead.tip, lead.tail, HANDLE[lead.kind]);

interface Laid {
  lead: PlacedLead;
  path: Point[];
}

/**
 * How the cables lie. Each goes around the parts, their text and the wires, keeps clear of the
 * other cables, and sags where there is nothing below it.
 *
 * Finding a way takes milliseconds, so a cable keeps the one it has until its ends or the circuit
 * change.
 */
export class CableRouter {
  #laid = new Map<string, Laid>();
  #ground: Ground | null = null;
  #circuit: CircuitDocument | null = null;
  /** Cables were left lying although the circuit has changed. */
  #isStale = false;

  /**
   * While something is on the move, only the cables that are pulled along find a new way. The
   * others make room when it has been put down.
   */
  lay(
    document: CircuitDocument,
    catalog: Catalog,
    leads: readonly PlacedLead[],
    isMoving = false,
  ): Point[][] {
    const isLoose = (lead: PlacedLead) => lead.onProbe && distance(lead.from, lead.tip) < LOOSE;
    const isRouted = (lead: PlacedLead) => !lead.parked && !isLoose(lead);
    const routed = leads.filter(isRouted);
    const isSame = this.#circuit !== null && hasSameObstacles(this.#circuit, document);
    if (!isSame) this.#isStale = true;
    const ends = routed.flatMap((lead) => [lead.from, lead.tip]);
    const base = this.#ground;
    if (routed.length === 0) this.#ground = null;
    else if (!base || !isSame || !ends.every((end) => base.holds(end))) {
      this.#ground = survey(document, catalog, routed);
    }
    this.#circuit = document;

    const laysAll = this.#isStale && !isMoving;
    if (laysAll) this.#isStale = false;
    const before = this.#laid;
    this.#laid = new Map();
    const paths = new Map<PlacedLead, Point[]>();
    for (const lead of leads) {
      const known = before.get(keyOf(lead));
      if (!known || (laysAll && isRouted(lead)) || !liesAlike(known.lead, lead)) continue;
      paths.set(lead, known.path);
    }
    const ground = this.#ground?.copy();
    for (const [lead, path] of paths) if (isRouted(lead)) ground?.add(path, COST.cable);
    return leads.map((lead) => {
      const path = paths.get(lead) ?? layCable(lead, isRouted(lead) ? ground : undefined);
      this.#laid.set(keyOf(lead), { lead, path });
      return path;
    });
  }
}

const keyOf = ({ part, terminal }: PlacedLead): string => `${part}/${terminal}`;

const isAt = (a: Point, b: Point): boolean => a.x === b.x && a.y === b.y;

const liesAlike = (a: PlacedLead, b: PlacedLead): boolean =>
  isAt(a.from, b.from) &&
  isAt(a.tip, b.tip) &&
  isAt(a.tail, b.tail) &&
  a.parked === b.parked &&
  a.onProbe === b.onProbe;

/** Whether two states of a circuit differ only in what a cable does not have to go around. */
function hasSameObstacles(a: CircuitDocument, b: CircuitDocument): boolean {
  if (a === b) return true;
  if (a.wires !== b.wires || a.junctions !== b.junctions) return false;
  const ids = Object.keys(b.parts);
  if (ids.length !== Object.keys(a.parts).length) return false;
  return ids.every((id) => {
    const before = a.parts[id];
    const after = b.parts[id];
    if (before === after) return true;
    if (!before || !after) return false;
    // A probe that is put elsewhere and a knob on a front panel are no obstacles.
    const { leads: _, params, ...rest } = after;
    const { leads: __, params: paramsBefore, ...restBefore } = before;
    const isInstrument = after.leads !== undefined || before.leads !== undefined;
    if (!isInstrument && params !== paramsBefore) return false;
    return JSON.stringify(rest) === JSON.stringify(restBefore);
  });
}

/** Without ground it only hangs. */
function layCable(lead: PlacedLead, ground: Ground | undefined): Point[] {
  const end = cableEnd(lead);
  if (lead.parked && !lead.onProbe) return resample([lead.from, end]);
  if (!ground) return resample(loop(lead.from, end, lead.tail));
  const down = { x: lead.from.x, y: lead.from.y + (lead.onProbe ? 0 : 1.6) };
  const behind = along(end, lead.tail, 1);
  const path = resample([lead.from, ...ground.route(down, behind), behind, end]);
  settle(path, ground);
  ground.add(path, COST.cable);
  return path;
}

function survey(document: CircuitDocument, catalog: Catalog, leads: PlacedLead[]): Ground {
  const points = leads.flatMap((lead) => [lead.from, cableEnd(lead)]);
  const boxes: { box: Box; cost: number; margin: number }[] = [];
  const labels = placeLabels(document, catalog);
  for (const part of Object.values(document.parts)) {
    const definition = catalog.get(part.type);
    if (!definition) continue;
    const box = partBox(part, definition);
    points.push(box, { x: box.x + box.width, y: box.y + box.height });
    // A cable may lie on a breadboard, or it could not reach what is plugged in there.
    if (definition.face || definition.board) {
      boxes.push({ box, cost: COST.face, margin: 0 });
      continue;
    }
    boxes.push({ box, cost: COST.part, margin: CLEARANCE });
    for (const label of labels.get(part.id)?.boxes ?? []) {
      boxes.push({ box: label, cost: COST.label, margin: 0.2 });
    }
  }
  const xs = points.map(({ x }) => x);
  const ys = points.map(({ y }) => y);
  const left = Math.min(...xs) - MARGIN;
  const top = Math.min(...ys) - MARGIN;
  const ground = new Ground({
    x: left,
    y: top,
    width: Math.max(...xs) + MARGIN - left,
    height: Math.max(...ys) + MARGIN - top,
  });
  for (const { box, cost, margin } of boxes) ground.mark(box, cost, margin);
  for (const wire of Object.values(document.wires)) {
    const path = wirePath(document, catalog, wire) ?? [];
    for (let index = 0; index + 1 < path.length; index += 1) {
      const a = path[index] as Point;
      const b = path[index + 1] as Point;
      const box = {
        x: Math.min(a.x, b.x),
        y: Math.min(a.y, b.y),
        width: Math.abs(a.x - b.x),
        height: Math.abs(a.y - b.y),
      };
      ground.mark(box, COST.wire, CLEARANCE);
    }
  }
  return ground;
}

/**
 * Lets a cable go slack: it bends like a springy rod and sags, but never onto something that it
 * went around.
 */
function settle(points: Point[], ground: Ground): void {
  const first = points[0] as Point;
  const second = points[1] as Point;
  const spacing = Math.hypot(second.x - first.x, second.y - first.y);
  const weight = 0.05 * Math.min(0.32, spacing) ** 2;
  for (let round = 0; round < ROUNDS; round += 1) {
    let furthest = 0;
    for (let index = 2; index < points.length - 2; index += 1) {
      const point = points[index] as Point;
      const a = points[index - 2] as Point;
      const b = points[index - 1] as Point;
      const c = points[index + 1] as Point;
      const d = points[index + 2] as Point;
      const push = ground.slope(point);
      const next = {
        x: -push.x + 0.35 * (b.x + c.x) * 0.5 + (0.65 * (4 * (b.x + c.x) - a.x - d.x)) / 6,
        y: -push.y + 0.35 * (b.y + c.y) * 0.5 + (0.65 * (4 * (b.y + c.y) - a.y - d.y)) / 6 + weight,
      };
      const now = ground.at(point);
      const then = ground.at(next);
      // Closer to the circuit is fine where it takes a kink out, but not onto it.
      if (then > now && then >= 0.45 * COST.wire) continue;
      furthest = Math.max(furthest, Math.abs(next.x - point.x), Math.abs(next.y - point.y));
      points[index] = next;
    }
    if (furthest < 3e-4) return;
  }
}

/** A short wire that hangs in a loop from a probe to its clip. */
function loop(from: Point, to: Point, tail: Point): Point[] {
  const reach = distance(from, to);
  const slack = 1 + 0.35 * reach;
  const behind = along(to, tail, slack);
  return Array.from({ length: 24 }, (_, index) => {
    const t = index / 23;
    const u = 1 - t;
    const weights = [u ** 3, 3 * u * u * t, 3 * u * t * t, t ** 3] as const;
    const low = { x: from.x, y: from.y + slack };
    return {
      x: weights[0] * from.x + weights[1] * low.x + weights[2] * behind.x + weights[3] * to.x,
      y: weights[0] * from.y + weights[1] * low.y + weights[2] * behind.y + weights[3] * to.y,
    };
  });
}

/** The same path with evenly spaced points. */
export function resample(path: readonly Point[], count = CABLE_POINTS): Point[] {
  const lengths = [0];
  for (let index = 1; index < path.length; index += 1) {
    const a = path[index - 1] as Point;
    const b = path[index] as Point;
    lengths.push((lengths[index - 1] as number) + Math.hypot(b.x - a.x, b.y - a.y));
  }
  const total = lengths.at(-1) ?? 0;
  let segment = 1;
  return Array.from({ length: count }, (_, index) => {
    const wanted = (total * index) / (count - 1);
    while (segment < path.length - 1 && (lengths[segment] as number) < wanted) segment += 1;
    const a = path[segment - 1] as Point;
    const b = (path[segment] ?? a) as Point;
    const from = lengths[segment - 1] as number;
    const span = (lengths[segment] ?? from) - from;
    const t = span > 0 ? Math.min(1, (wanted - from) / span) : 0;
    return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
  });
}
