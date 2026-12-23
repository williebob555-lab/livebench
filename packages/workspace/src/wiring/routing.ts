import type { Catalog, Point } from '@livebench/catalog';
import type { CircuitDocument, Endpoint, WireId } from '@livebench/document';
import {
  type Box,
  endpointId,
  partBox,
  placedTerminals,
  pointKey,
  simplifyPath,
  wirePath,
} from './geometry.ts';

const BEND = 3;
/** Sharing a line with another wire would look like a connection. */
const OVERLAP = 12;
const CROSSING = 1;
/** Close to a part's body: allowed, but a little room looks better. */
const TIGHT = 0.4;
const MARGIN = 8;

const DIRECTIONS: readonly Point[] = [
  { x: 1, y: 0 },
  { x: 0, y: 1 },
  { x: -1, y: 0 },
  { x: 0, y: -1 },
];

export interface RouteEnd {
  at: Point;
  /** Direction in which the wire should leave, if the end is a terminal. */
  leaves?: Point | undefined;
}

/**
 * Finds tidy right-angled paths around the parts and wires of one document. Build it once and ask
 * it for as many paths as needed; it does not follow later changes to the document.
 */
export class Router {
  readonly #boxes: Box[] = [];
  /** Terminals and junctions. A wire through one would look connected to it. */
  readonly #posts = new Set<string>();
  /** Unit steps already covered by a wire, and the points the wires pass through. */
  readonly #steps = new Set<string>();
  readonly #passed = new Set<string>();
  readonly #ends = new Map<string, RouteEnd>();

  constructor(
    document: CircuitDocument,
    catalog: Catalog,
    ignore: ReadonlySet<WireId> = new Set(),
  ) {
    const used = new Set(
      Object.values(document.wires).flatMap(({ from, to }) => [endpointId(from), endpointId(to)]),
    );
    for (const part of Object.values(document.parts)) {
      const definition = catalog.get(part.type);
      if (!definition) continue;
      if (definition.board) {
        // Wires lie on top of a breadboard, and over its empty holes, without being connected there.
        for (const { end, at } of placedTerminals(part, definition)) {
          if (used.has(endpointId(end))) this.#posts.add(pointKey(at));
          this.#ends.set(`${part.id}/${end.terminal}`, { at });
        }
        continue;
      }
      this.#boxes.push(partBox(part, definition));
      for (const terminal of placedTerminals(part, definition)) {
        this.#posts.add(pointKey(terminal.at));
        this.#ends.set(`${part.id}/${terminal.end.terminal}`, terminal);
      }
    }
    for (const junction of Object.values(document.junctions)) {
      this.#posts.add(pointKey(junction.at));
      this.#ends.set(junction.id, { at: junction.at });
    }
    for (const wire of Object.values(document.wires)) {
      if (ignore.has(wire.id)) continue;
      const path = wirePath(document, catalog, wire);
      if (path) this.addPath(path);
    }
  }

  /** Makes later paths avoid this one. */
  addPath(path: readonly Point[]): void {
    for (let index = 0; index + 1 < path.length; index += 1) {
      const a = path[index] as Point;
      const b = path[index + 1] as Point;
      const dx = Math.sign(b.x - a.x);
      const dy = Math.sign(b.y - a.y);
      this.#passed.add(pointKey(a)).add(pointKey(b));
      if (dx !== 0 && dy !== 0) continue;
      for (let { x, y } = a; x !== b.x || y !== b.y; x += dx, y += dy) {
        this.#steps.add(stepKey(x, y, x + dx, y + dy));
        this.#passed.add(`${x},${y}`);
      }
    }
  }

  end(endpoint: Endpoint): RouteEnd | undefined {
    return this.#ends.get(
      'junction' in endpoint ? endpoint.junction : `${endpoint.part}/${endpoint.terminal}`,
    );
  }

  /** The corners between two ends, without the ends themselves. */
  route(from: RouteEnd, to: RouteEnd): Point[] {
    return (this.#search(from, to) ?? elbow(from, to)).slice(1, -1);
  }

  #search(from: RouteEnd, to: RouteEnd): Point[] | undefined {
    const start = from.at;
    const goal = to.at;
    if (start.x === goal.x && start.y === goal.y) return [start, goal];

    const left = Math.min(start.x, goal.x) - MARGIN;
    const top = Math.min(start.y, goal.y) - MARGIN;
    const width = Math.abs(start.x - goal.x) + 2 * MARGIN + 1;
    const height = Math.abs(start.y - goal.y) + 2 * MARGIN + 1;
    const blocked = this.#blockedCells(left, top, width, height);
    const cell = (x: number, y: number) => (y - top) * width + (x - left);
    // Both ends are always reachable, even where parts overlap them.
    blocked[cell(start.x, start.y)] = 0;
    blocked[cell(goal.x, goal.y)] = 0;

    const states = width * height * 4;
    const cost = new Float64Array(states).fill(Number.POSITIVE_INFINITY);
    const parent = new Int32Array(states).fill(-1);
    const queue = new MinQueue();
    const estimate = (x: number, y: number) => {
      const dx = Math.abs(goal.x - x);
      const dy = Math.abs(goal.y - y);
      return dx + dy + (dx > 0 && dy > 0 ? BEND : 0);
    };

    for (let direction = 0; direction < 4; direction += 1) {
      const state = cell(start.x, start.y) * 4 + direction;
      cost[state] = turnCost(from.leaves, DIRECTIONS[direction] as Point);
      queue.push(state, (cost[state] as number) + estimate(start.x, start.y));
    }

    for (let state = queue.pop(); state !== undefined; state = queue.pop()) {
      const direction = state & 3;
      const index = state >> 2;
      const x = (index % width) + left;
      const y = Math.floor(index / width) + top;
      const soFar = cost[state] as number;
      if (x === goal.x && y === goal.y) return this.#trace(state, parent, width, left, top);

      for (let next = 0; next < 4; next += 1) {
        if ((next ^ direction) === 2) continue;
        const step = DIRECTIONS[next] as Point;
        const nx = x + step.x;
        const ny = y + step.y;
        if (nx < left || ny < top || nx >= left + width || ny >= top + height) continue;
        const target = cell(nx, ny);
        const kind = blocked[target] as number;
        if (kind === 2) continue;
        let price = soFar + 1 + kind * TIGHT;
        if (next !== direction && index !== cell(start.x, start.y)) price += BEND;
        else if (next !== direction) continue;
        if (this.#steps.has(stepKey(x, y, nx, ny))) price += OVERLAP;
        const arrives = nx === goal.x && ny === goal.y;
        if (!arrives && this.#passed.has(`${nx},${ny}`)) price += CROSSING;
        if (arrives) price += turnCost(to.leaves, { x: -step.x, y: -step.y });
        const nextState = target * 4 + next;
        if (price >= (cost[nextState] as number)) continue;
        cost[nextState] = price;
        parent[nextState] = state;
        queue.push(nextState, price + estimate(nx, ny));
      }
    }
    return undefined;
  }

  /** 2 where a wire may not pass, 1 where it would touch a part's outline, 0 elsewhere. */
  #blockedCells(left: number, top: number, width: number, height: number): Uint8Array {
    const cells = new Uint8Array(width * height);
    const mark = (x: number, y: number, value: number) => {
      if (x < left || y < top || x >= left + width || y >= top + height) return;
      const index = (y - top) * width + (x - left);
      cells[index] = Math.max(cells[index] as number, value);
    };
    for (const box of this.#boxes) {
      const right = box.x + box.width;
      const bottom = box.y + box.height;
      for (let y = Math.ceil(box.y - 1); y <= bottom + 1; y += 1) {
        for (let x = Math.ceil(box.x - 1); x <= right + 1; x += 1) {
          const inside = x >= box.x && x <= right && y >= box.y && y <= bottom;
          mark(x, y, inside ? 2 : 1);
        }
      }
    }
    for (const post of this.#posts) {
      const [x, y] = post.split(',').map(Number) as [number, number];
      mark(x, y, 2);
    }
    return cells;
  }

  #trace(state: number, parent: Int32Array, width: number, left: number, top: number): Point[] {
    const points: Point[] = [];
    for (let at = state; at !== -1; at = parent[at] as number) {
      const index = at >> 2;
      points.push({ x: (index % width) + left, y: Math.floor(index / width) + top });
    }
    return simplifyPath(points.reverse());
  }
}

/** Leaving a terminal sideways is a detour in looks, and leaving it backwards runs into the part. */
function turnCost(leaves: Point | undefined, step: Point): number {
  if (!leaves) return 0;
  const along = leaves.x * step.x + leaves.y * step.y;
  return along > 0 ? 0 : along === 0 ? BEND : 4 * BEND;
}

function elbow(from: RouteEnd, to: RouteEnd): Point[] {
  const horizontalFirst = from.leaves ? from.leaves.x !== 0 : true;
  const corner = horizontalFirst ? { x: to.at.x, y: from.at.y } : { x: from.at.x, y: to.at.y };
  const path = simplifyPath([from.at, corner, to.at]);
  return path.length < 2 ? [from.at, to.at] : path;
}

function stepKey(x1: number, y1: number, x2: number, y2: number): string {
  return x1 < x2 || y1 < y2 ? `${x1},${y1},${x2},${y2}` : `${x2},${y2},${x1},${y1}`;
}

/** Binary heap of numbers ordered by priority. */
class MinQueue {
  readonly #items: number[] = [];
  readonly #priorities: number[] = [];

  push(item: number, priority: number): void {
    const items = this.#items;
    const priorities = this.#priorities;
    let index = items.length;
    while (index > 0) {
      const above = (index - 1) >> 1;
      if ((priorities[above] as number) <= priority) break;
      items[index] = items[above] as number;
      priorities[index] = priorities[above] as number;
      index = above;
    }
    items[index] = item;
    priorities[index] = priority;
  }

  pop(): number | undefined {
    const items = this.#items;
    const priorities = this.#priorities;
    const top = items[0];
    const item = items.pop();
    const priority = priorities.pop();
    if (item === undefined || priority === undefined || items.length === 0) return top;
    let index = 0;
    for (;;) {
      let child = 2 * index + 1;
      if (child >= items.length) break;
      if (
        child + 1 < items.length &&
        (priorities[child + 1] as number) < (priorities[child] as number)
      ) {
        child += 1;
      }
      if ((priorities[child] as number) >= priority) break;
      items[index] = items[child] as number;
      priorities[index] = priorities[child] as number;
      index = child;
    }
    items[index] = item;
    priorities[index] = priority;
    return top;
  }
}
