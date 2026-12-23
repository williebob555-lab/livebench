import type { Catalog, Point } from '@livebench/catalog';
import type { CircuitDocument, Endpoint, WireId } from '@livebench/document';
import type { WireTarget } from './edits.ts';
import {
  type Box,
  boxAround,
  boxContains,
  endpointId,
  partBox,
  placedTerminals,
  pointKey,
  simplifyPath,
  stepKey,
  stepsOf,
  wirePath,
} from './geometry.ts';
import { labelBoxes } from './label-places.ts';
import { type Way, wayOf } from './sharing.ts';

const BEND = 3;
/** Sharing a line with another wire would look like a connection. Almost any detour is better. */
const OVERLAP = 60;
const CROSSING = 1;
/** Turning on another wire, or passing its corner, looks like a connection too. */
const TOUCH = 6;
/**
 * What a cell costs, by kind: free, close to a part's body, on the body, and on a terminal or
 * junction. The last two are only for ends that have no other way out. Running through a terminal
 * is the worst, because it looks connected. The last kind is the wire's own path so far.
 */
const CELL = [0, 0.4, 100, 1000, 300];
/** The kind of a cell on the path that the same wire already has. */
const OWN = 4;
/**
 * Running through the text beside a part makes both hard to read, but is no reason for more corners.
 * If the text has another free side, it makes room by itself.
 */
const TEXT = 4;
/** Just enough to decide between two equally good ways. */
const PREFER = 0.5;
const MARGIN = 8;
/**
 * A step along a wire that it is connected with. So cheap that a wire goes to the nearest point of
 * its connection and branches off there, as one would draw it by hand.
 */
const ALONG = 0.05;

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
  /** Direction to set out in if nothing speaks against it. */
  prefers?: Point | undefined;
}

const NO_WAY: Way = { steps: new Set(), points: new Set(), places: [] };

/** One of several places where a wire may arrive. */
export interface Goal extends RouteEnd {
  /** What it costs to choose this one, in grid units. */
  extra?: number;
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
  readonly #corners = new Set<string>();
  /** Points under the text beside parts. Only known once a path is looked for. */
  #texts: ReadonlySet<string> | null = null;
  readonly #ends = new Map<string, RouteEnd>();
  readonly #document: CircuitDocument;
  readonly #catalog: Catalog;
  readonly #ignored: ReadonlySet<WireId>;
  #way: { key: string; way: Way } | null = null;

  constructor(
    document: CircuitDocument,
    catalog: Catalog,
    ignore: ReadonlySet<WireId> = new Set(),
  ) {
    this.#document = document;
    this.#catalog = catalog;
    this.#ignored = ignore;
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

  /** Whether a path would lie along a wire that is already there. */
  overlaps(path: readonly Point[]): boolean {
    return stepsOf(path).some(([from, to]) => this.#steps.has(stepKey(from, to)));
  }

  /** Makes later paths avoid this one. */
  addPath(path: readonly Point[]): void {
    for (const point of path) this.#passed.add(pointKey(point));
    for (const corner of path.slice(1, -1)) this.#corners.add(pointKey(corner));
    for (const [from, to] of stepsOf(path)) {
      this.#steps.add(stepKey(from, to));
      this.#passed.add(pointKey(from));
    }
  }

  end(endpoint: Endpoint): RouteEnd | undefined {
    return this.#ends.get(
      'junction' in endpoint ? endpoint.junction : `${endpoint.part}/${endpoint.terminal}`,
    );
  }

  /** Whether a path keeps clear of parts, terminals and other wires between its two ends. */
  isClear(path: readonly Point[]): boolean {
    if (this.overlaps(path)) return false;
    return stepsOf(path)
      .slice(1)
      .every(
        ([at]) =>
          !this.#posts.has(pointKey(at)) && !this.#boxes.some((box) => boxContains(box, at)),
      );
  }

  /** What the wires cover that these places are connected with. */
  wayOf(targets: readonly WireTarget[]): Way {
    const ends = targets.flatMap((target) => {
      if (target.kind === 'end') return [target.end];
      const wire = this.#document.wires[target.wire];
      return wire ? [wire.from] : [];
    });
    const key = ends.map(endpointId).join(' ');
    if (this.#way?.key !== key) {
      const way = wayOf(this.#document, this.#catalog, ends, this.#ignored);
      this.#way = { key, way };
    }
    return this.#way.way;
  }

  /** The corners between two ends, without the ends themselves. */
  route(
    from: RouteEnd,
    to: RouteEnd,
    /** The path of the same wire up to here. It does not come back over that. */
    own: readonly Point[] = [],
    /** Wires that it is connected with. It may run along them, and branch off later. */
    mates: Way = NO_WAY,
  ): Point[] {
    return (this.#search(from, [to], own, mates) ?? elbow(from, to)).slice(1, -1);
  }

  /** The whole path to whichever of these ends is reached best. */
  routeToAny(from: RouteEnd, goals: readonly Goal[]): Point[] | undefined {
    return this.#search(from, goals, [], NO_WAY);
  }

  #search(
    from: RouteEnd,
    ends: readonly Goal[],
    own: readonly Point[],
    mates: Way,
  ): Point[] | undefined {
    const start = from.at;
    const goals = new Map(ends.map((end) => [pointKey(end.at), end]));
    if (goals.has(pointKey(start))) return [start, start];
    const target = boxAround(ends.map(({ at }) => at));
    // What it may follow has to be in the area too, or it would take a second way beside it.
    const area = boxAround([start, ...ends.map(({ at }) => at), ...mates.places]);
    if (!target || !area) return undefined;

    this.#texts ??= pointsIn(labelBoxes(this.#document, this.#catalog));
    const texts = this.#texts;
    const left = area.x - MARGIN;
    const top = area.y - MARGIN;
    const width = area.width + 2 * MARGIN + 1;
    const height = area.height + 2 * MARGIN + 1;
    const blocked = this.#blockedCells(left, top, width, height);
    const cell = (x: number, y: number) => (y - top) * width + (x - left);
    const mark = ({ x, y }: Point, kind: number) => {
      const isInside = x >= left && y >= top && x < left + width && y < top + height;
      if (isInside) blocked[cell(x, y)] = kind;
    };
    for (const key of mates.points) {
      const [x, y] = key.split(',').map(Number) as [number, number];
      mark({ x, y }, 0);
    }
    for (const [at] of stepsOf(own)) mark(at, OWN);
    // The ends themselves lie on terminals.
    blocked[cell(start.x, start.y)] = 0;
    for (const { at } of ends) blocked[cell(at.x, at.y)] = 0;

    const states = width * height * 4;
    const cost = new Float64Array(states).fill(Number.POSITIVE_INFINITY);
    const parent = new Int32Array(states).fill(-1);
    const queue = new MinQueue();
    const estimate = (x: number, y: number) => {
      const dx = Math.max(target.x - x, 0, x - target.x - target.width);
      const dy = Math.max(target.y - y, 0, y - target.y - target.height);
      if (mates.steps.size > 0) return ALONG * (dx + dy);
      return dx + dy + (dx > 0 && dy > 0 ? BEND : 0);
    };

    for (let direction = 0; direction < 4; direction += 1) {
      const state = cell(start.x, start.y) * 4 + direction;
      const step = DIRECTIONS[direction] as Point;
      const { prefers } = from;
      const isPreferred = !prefers || (prefers.x === step.x && prefers.y === step.y);
      cost[state] = turnCost(from.leaves, step) + (isPreferred ? 0 : PREFER);
      queue.push(state, (cost[state] as number) + estimate(start.x, start.y));
    }

    for (let state = queue.pop(); state !== undefined; state = queue.pop()) {
      const direction = state & 3;
      const index = state >> 2;
      const x = (index % width) + left;
      const y = Math.floor(index / width) + top;
      const soFar = cost[state] as number;
      const ahead = DIRECTIONS[direction] as Point;
      if (goals.has(pointKey({ x, y }))) return this.#trace(state, parent, width, left, top);

      for (let next = 0; next < 4; next += 1) {
        if ((next ^ direction) === 2) continue;
        const step = DIRECTIONS[next] as Point;
        const nx = x + step.x;
        const ny = y + step.y;
        if (nx < left || ny < top || nx >= left + width || ny >= top + height) continue;
        const nextCell = cell(nx, ny);
        const kind = blocked[nextCell] as number;
        const unit = stepKey({ x, y }, { x: nx, y: ny });
        const isShared = mates.steps.has(unit);
        let price = soFar + (isShared ? ALONG : 1) + (CELL[kind] as number);
        if (next !== direction && index !== cell(start.x, start.y)) {
          const key = pointKey({ x, y });
          const before = stepKey({ x, y }, { x: x - ahead.x, y: y - ahead.y });
          // Around a corner of the other wire it costs nothing.
          if (!isShared || !mates.steps.has(before)) {
            price += this.#passed.has(key) && !mates.points.has(key) ? BEND + TOUCH : BEND;
          }
        } else if (next !== direction) continue;
        if (this.#steps.has(unit) && !isShared) price += OVERLAP;
        const there = pointKey({ x: nx, y: ny });
        const arrives = goals.get(there);
        const isMate = mates.points.has(there);
        if (!arrives && !isMate && this.#corners.has(there)) price += TOUCH;
        else if (!arrives && !isShared && this.#passed.has(there)) price += CROSSING;
        if (!isShared && texts.has(there)) price += TEXT;
        if (arrives) {
          price += turnCost(arrives.leaves, { x: -step.x, y: -step.y }) + (arrives.extra ?? 0);
        }
        const nextState = nextCell * 4 + next;
        if (price >= (cost[nextState] as number)) continue;
        cost[nextState] = price;
        parent[nextState] = state;
        queue.push(nextState, price + estimate(nx, ny));
      }
    }
    return undefined;
  }

  /** The kind of every cell, as an index into `CELL`. */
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
      mark(x, y, 3);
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

function pointsIn(boxes: readonly Box[]): Set<string> {
  const points = new Set<string>();
  for (const { x, y, width, height } of boxes) {
    for (let row = Math.ceil(y); row <= y + height; row += 1) {
      for (let column = Math.ceil(x); column <= x + width; column += 1) {
        points.add(pointKey({ x: column, y: row }));
      }
    }
  }
  return points;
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
