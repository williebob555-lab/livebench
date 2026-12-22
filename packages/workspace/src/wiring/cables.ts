import type { Catalog, Point } from '@livebench/catalog';
import type { CircuitDocument } from '@livebench/document';
import { type Box, labelBox, partBox, wirePath } from './geometry.ts';
import { along, HANDLE, type PlacedLead } from './leads.ts';

/** Every cable has this many points, so that one shape can move into another. */
export const CABLE_POINTS = 56;

/** Room kept around the circuit and between the cables, in grid units. */
const CLEARANCE = 0.7;
const MARGIN = 8;
/** What it costs to lie on something, in grid units of detour. */
const COST = { part: 60, label: 25, wire: 14, face: 1.5, cable: 3 };

/** A map of the bench in steps of one grid unit: how unwelcome a cable is in each place. */
class Ground {
  readonly left: number;
  readonly top: number;
  readonly columns: number;
  readonly rows: number;
  readonly cost: Float32Array;

  constructor(area: Box) {
    this.left = Math.floor(area.x);
    this.top = Math.floor(area.y);
    this.columns = Math.ceil(area.width) + 2;
    this.rows = Math.ceil(area.height) + 2;
    this.cost = new Float32Array(this.columns * this.rows);
  }

  cell(x: number, y: number): number {
    const column = Math.min(this.columns - 1, Math.max(0, Math.round(x - this.left)));
    const row = Math.min(this.rows - 1, Math.max(0, Math.round(y - this.top)));
    return row * this.columns + column;
  }

  at(point: Point): number {
    return this.cost[this.cell(point.x, point.y)] ?? 0;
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
    const cells = new Set(points.map((point) => this.cell(point.x, point.y)));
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

/**
 * How the cables lie. Each goes around the parts, their text and the wires, keeps clear of the
 * other cables, and sags where there is nothing below it.
 */
export function layCables(
  document: CircuitDocument,
  catalog: Catalog,
  leads: readonly PlacedLead[],
): Point[][] {
  const routed = leads.filter((lead) => !lead.parked && !lead.onProbe);
  const ground = survey(document, catalog, routed);
  return leads.map((lead) => {
    const end = cableEnd(lead);
    if (lead.parked && !lead.onProbe) return resample([lead.from, end]);
    if (lead.onProbe) return resample(loop(lead.from, end, lead.tail));
    const down = { x: lead.from.x, y: lead.from.y + 1.6 };
    const behind = along(end, lead.tail, 1.2);
    const path = resample([lead.from, ...ground.route(down, behind), behind, end]);
    settle(path, ground);
    ground.add(path, COST.cable);
    return path;
  });
}

function survey(document: CircuitDocument, catalog: Catalog, leads: PlacedLead[]): Ground {
  const points = leads.flatMap((lead) => [lead.from, cableEnd(lead)]);
  const boxes: { box: Box; cost: number; margin: number }[] = [];
  for (const part of Object.values(document.parts)) {
    const definition = catalog.get(part.type);
    if (!definition) continue;
    const box = partBox(part, definition);
    points.push(box, { x: box.x + box.width, y: box.y + box.height });
    if (definition.face) {
      boxes.push({ box, cost: COST.face, margin: 0 });
      continue;
    }
    boxes.push({ box, cost: COST.part, margin: CLEARANCE });
    const label = labelBox(part, definition);
    if (label) boxes.push({ box: label, cost: COST.label, margin: 0.2 });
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

/** Lets a cable go slack: it straightens and sags, but never onto something it went around. */
function settle(points: Point[], ground: Ground): void {
  for (let round = 0; round < 260; round += 1) {
    // Some stiffness: the ends keep the direction in which the cable leaves its plug and handle.
    for (let index = 2; index < points.length - 3; index += 1) {
      const point = points[index] as Point;
      const before = points[index - 1] as Point;
      const after = points[index + 1] as Point;
      const next = {
        x: (before.x + after.x) / 2,
        y: (before.y + after.y) / 2 + 0.012,
      };
      if (ground.at(next) <= ground.at(point)) points[index] = next;
    }
  }
}

/** A short wire that hangs in a loop from a probe to its clip. */
function loop(from: Point, to: Point, tail: Point): Point[] {
  const reach = Math.hypot(to.x - from.x, to.y - from.y);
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
