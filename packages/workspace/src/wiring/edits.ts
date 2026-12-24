import { type Catalog, faceOf, type PartDefinition, type Point } from '@livebench/catalog';
import {
  addWire,
  type CircuitDocument,
  type Endpoint,
  endpointPosition,
  faceSize,
  type LeadTarget,
  mergeJunction,
  newId,
  nextName,
  type Part,
  placedLeads,
  type Rotation,
  removeItems,
  renamedLinks,
  rotatePoint,
  sameEndpoint,
  splitWire,
  tidyJunctions,
  type Wire,
} from '@livebench/document';
import { fitToBoard, isBoard, plugIn, riders, unplug } from './boards.ts';
import {
  type Box,
  boxAround,
  boxesOverlap,
  endpointId,
  gridPointOnSegment,
  nearestOnPath,
  partBox,
  placedTerminals,
  pointKey,
  samePoint,
  simplifyPath,
  snap,
  stepsOf,
  wirePath,
  withoutLoops,
} from './geometry.ts';
import { detach, meetingsAt } from './legs.ts';
import { Router } from './routing.ts';
import { lengthOf, shareWay, wayOf } from './sharing.ts';

/** Grid units around a corner that still count as on it. */
const CORNER_REACH = 0.7;

/** Something a wire can end on. */
export type WireTarget =
  | { kind: 'end'; end: Endpoint; at: Point }
  | { kind: 'wire'; wire: string; segment: number; at: Point };

/** What lies exactly at a grid point and can be connected to. Terminals win over wires. */
export function targetAt(
  document: CircuitDocument,
  catalog: Catalog,
  at: Point,
  ignore: ReadonlySet<string> = new Set(),
): WireTarget | undefined {
  // On a breadboard it is the hole that counts, not the pin that may already be in it.
  const parts = Object.values(document.parts);
  const boards = parts.filter((part) => isBoard(catalog, part));
  for (const part of [...boards, ...parts]) {
    const definition = catalog.get(part.type);
    if (!definition || ignore.has(part.id)) continue;
    const found = placedTerminals(part, definition).find((terminal) => samePoint(terminal.at, at));
    if (found) return { kind: 'end', end: found.end, at };
  }
  for (const junction of Object.values(document.junctions)) {
    if (!ignore.has(junction.id) && samePoint(junction.at, at)) {
      return { kind: 'end', end: { junction: junction.id }, at };
    }
  }
  for (const wire of Object.values(document.wires)) {
    if (ignore.has(wire.id)) continue;
    const path = wirePath(document, catalog, wire);
    const hit = path && nearestOnPath(path, at);
    if (hit && hit.distance < 1e-9)
      return { kind: 'wire', wire: wire.id, segment: hit.segment, at };
  }
  return undefined;
}

/** The part's terminal closest to a position. A breadboard's holes are only meant exactly. */
export function nearestTerminal(
  document: CircuitDocument,
  catalog: Catalog,
  partId: string,
  near: Point,
): WireTarget | undefined {
  const part = document.parts[partId];
  const definition = part && catalog.get(part.type);
  if (!part || !definition || definition.board) return undefined;
  const distance = ({ at }: { at: Point }) => Math.hypot(at.x - near.x, at.y - near.y);
  const [nearest] = placedTerminals(part, definition).sort((a, b) => distance(a) - distance(b));
  return nearest && { kind: 'end', end: nearest.end, at: nearest.at };
}

/** Turns a target into something a wire can attach to, splitting a wire where needed. */
export function claimTarget(draft: CircuitDocument, target: WireTarget): Endpoint | undefined {
  return target.kind === 'end'
    ? target.end
    : splitWire(draft, target.wire, target.segment, target.at);
}

/** Adds a loose end at an empty point, so that a wire can stop anywhere. */
export function addJunction(draft: CircuitDocument, at: Point): Endpoint {
  const junction = { id: newId(), at };
  draft.junctions[junction.id] = junction;
  return { junction: junction.id };
}

export interface Landing {
  terminal: Endpoint;
  target: WireTarget;
}

/** Connections that putting these parts down here would make. Shown to the user before the drop. */
export function findLandings(
  document: CircuitDocument,
  catalog: Catalog,
  /** Parts and junctions. A junction is the loose end of a wire, or where wires meet. */
  items: ReadonlySet<string>,
): Landing[] {
  const attached = new Set<string>();
  const ignore = new Set<string>(items);
  for (const wire of Object.values(document.wires)) {
    for (const [near, far] of [
      [wire.from, wire.to],
      [wire.to, wire.from],
    ] as const) {
      if (!items.has('part' in near ? near.part : near.junction)) continue;
      ignore.add(wire.id);
      attached.add(`${endpointId(near)}>${endpointId(far)}`);
    }
  }
  const landings: Landing[] = [];
  for (const id of items) {
    const junction = document.junctions[id];
    const under = junction && targetAt(document, catalog, junction.at, ignore);
    if (under) landings.push({ terminal: { junction: id }, target: under });
    const part = document.parts[id];
    const definition = part && catalog.get(part.type);
    if (!part || !definition || definition.board) continue;
    for (const terminal of placedTerminals(part, definition)) {
      const target = targetAt(document, catalog, terminal.at, ignore);
      if (!target) continue;
      const known =
        target.kind === 'end' &&
        attached.has(`${endpointId(terminal.end)}>${endpointId(target.end)}`);
      if (!known) landings.push({ terminal: terminal.end, target });
    }
  }
  return landings;
}

/**
 * Makes the connections found by `findLandings`. A part dropped along a wire is spliced into it:
 * the wire then ends at one terminal and continues from the other, so current goes through the part
 * and not around it.
 */
export function connectLandings(
  draft: CircuitDocument,
  catalog: Catalog,
  landings: readonly Landing[],
): void {
  const spliced = new Set<Landing>();
  for (const first of landings) {
    if (first.target.kind !== 'wire' || 'junction' in first.terminal) continue;
    if (spliced.has(first)) continue;
    const { wire: wireId } = first.target;
    const pair = landings.filter(
      (other) =>
        other.target.kind === 'wire' &&
        other.target.wire === wireId &&
        samePart(other.terminal, first.terminal),
    );
    const wire = draft.wires[wireId];
    if (pair.length !== 2 || !wire) continue;
    splice(draft, wire, pair as [Landing, Landing], catalog);
    for (const landing of pair) spliced.add(landing);
  }
  for (const landing of landings) {
    if (spliced.has(landing)) continue;
    // An earlier split may have moved the wire's far half into a new wire, so look again.
    const target =
      landing.target.kind === 'wire'
        ? targetAt(draft, catalog, landing.target.at, movedIds(landings))
        : landing.target;
    const end = target && claimTarget(draft, target);
    if (!end) continue;
    if ('junction' in landing.terminal) mergeJunction(draft, landing.terminal.junction, end);
    else addWire(draft, landing.terminal, end);
  }
}

const samePart = (a: Endpoint, b: Endpoint): boolean =>
  'part' in a && 'part' in b && a.part === b.part;

const movedIds = (landings: readonly Landing[]): Set<string> =>
  new Set(landings.map(({ terminal }) => ('part' in terminal ? terminal.part : terminal.junction)));

function splice(
  draft: CircuitDocument,
  wire: Wire,
  pair: [Landing, Landing],
  catalog: Catalog,
): void {
  const path = wirePath(draft, catalog, wire);
  if (!path) return;
  const along = ({ target }: Landing) => {
    const segment = target.kind === 'wire' ? target.segment : 0;
    const start = path[segment] as Point;
    return { segment, offset: Math.hypot(target.at.x - start.x, target.at.y - start.y) };
  };
  const [a, b] = pair.map(along) as [ReturnType<typeof along>, ReturnType<typeof along>];
  const inOrder = a.segment < b.segment || (a.segment === b.segment && a.offset <= b.offset);
  const [near, far] = inOrder ? pair : [pair[1], pair[0]];
  const farSegment = along(far).segment;
  const second: Wire = {
    ...wire,
    id: newId(),
    from: far.terminal,
    to: wire.to,
    via: wire.via.slice(farSegment).map((point) => ({ ...point })),
  };
  wire.via = wire.via.slice(0, along(near).segment);
  wire.to = near.terminal;
  draft.wires[second.id] = second;
}

/** Moves parts, junctions and notes, and takes the wires along. */
export function moveItems(
  draft: CircuitDocument,
  catalog: Catalog,
  ids: ReadonlySet<string>,
  by: Point,
): void {
  if (by.x === 0 && by.y === 0) return;
  changeKeepingWires(draft, catalog, ids, (item) => {
    item.at = { x: item.at.x + by.x, y: item.at.y + by.y };
  });
}

/** Turns a selection clockwise as one piece, around its middle. */
export function rotateItems(
  draft: CircuitDocument,
  catalog: Catalog,
  ids: ReadonlySet<string>,
  quarterTurns: 1 | -1,
): void {
  const turn: Rotation = quarterTurns === 1 ? 90 : 270;
  const pivot = pivotOf(draft, ids);
  if (!pivot) return;
  changeKeepingWires(draft, catalog, ids, (item, part) => {
    if (part && catalog.get(part.type)?.face) return;
    item.at = around(item.at, pivot, (point) => rotatePoint(point, turn));
    if (part) part.rotation = ((part.rotation + turn) % 360) as Rotation;
  });
}

/** Mirrors a selection left to right as one piece. */
export function mirrorItems(
  draft: CircuitDocument,
  catalog: Catalog,
  ids: ReadonlySet<string>,
): void {
  // A breadboard and what is plugged into it are real things without a mirror image.
  const fixed = riders(draft, catalog, ids);
  const free = new Set(
    [...ids].filter((id) => !fixed.has(id) && !isBoard(catalog, draft.parts[id])),
  );
  const pivot = pivotOf(draft, free);
  if (!pivot) return;
  changeKeepingWires(draft, catalog, free, (item, part) => {
    if (part && catalog.get(part.type)?.face) return;
    item.at = around(item.at, pivot, ({ x, y }) => ({ x: -x || 0, y }));
    if (!part) return;
    part.mirrored = !part.mirrored;
    part.rotation = ((360 - part.rotation) % 360) as Rotation;
  });
}

function around(point: Point, pivot: Point, change: (point: Point) => Point): Point {
  const turned = change({ x: point.x - pivot.x, y: point.y - pivot.y });
  return { x: turned.x + pivot.x, y: turned.y + pivot.y };
}

/** One part turns around itself; several around the middle of all, on the grid. */
function pivotOf(document: CircuitDocument, ids: ReadonlySet<string>): Point | undefined {
  const items = [...ids].flatMap((id) => {
    const item = document.parts[id] ?? document.junctions[id] ?? document.notes[id];
    return item ? [item.at] : [];
  });
  const box = boxAround(items);
  return box && snap(boxCentre(box));
}

/**
 * Applies a change to the position of the items and adapts the wires: a wire with both ends in the
 * selection moves with it, and a wire that leaves the selection finds a new path. If the user shaped
 * that wire by hand, only its last pieces stretch.
 */
function changeKeepingWires(
  draft: CircuitDocument,
  catalog: Catalog,
  chosen: ReadonlySet<string>,
  change: (item: { at: Point }, part?: Part) => void,
): void {
  const carried = riders(draft, catalog, chosen);
  const ids = new Set([...chosen, ...carried]);
  const loose = new Set([...chosen].filter((id) => !carried.has(id)));
  unplug(draft, loose);
  const inside = (end: Endpoint) => ids.has('junction' in end ? end.junction : end.part);
  const reroute = new Set<string>();
  const taken = new Set<string>();
  for (const wire of Object.values(draft.wires)) {
    const from = inside(wire.from);
    const to = inside(wire.to);
    if (from && to) {
      wire.via = wire.via.map((at) => {
        const corner = { at };
        change(corner);
        return corner.at;
      });
      taken.add(wire.id);
    } else if (from || to) {
      reroute.add(wire.id);
    }
  }
  for (const id of ids) {
    const part = draft.parts[id];
    const item = part ?? draft.junctions[id] ?? draft.notes[id];
    if (item) change(item, part);
    if (part && loose.has(id)) fitToBoard(draft, catalog, part);
  }
  plugIn(draft, catalog, ids);
  // Wires that came along may lie on one that was already here. Those need a new path as well.
  const others = new Router(draft, catalog, new Set([...taken, ...reroute]));
  for (const id of taken) {
    const wire = draft.wires[id];
    const path = wire && !wire.direct && !wire.plugged && wirePath(draft, catalog, wire);
    if (!path || !others.overlaps(path)) continue;
    delete wire.shaped;
    reroute.add(id);
  }
  rerouteWires(draft, catalog, reroute);
  settleWires(draft, catalog);
}

/**
 * Puts right-angled wires in order whose ends are no longer where they were laid to, or that were
 * joined from two and now run back over themselves. A part changes size when it goes onto a
 * breadboard or off it, so its pins move even if the part itself does not.
 */
export function settleWires(draft: CircuitDocument, catalog: Catalog): void {
  const courseOf = (wire: Wire) =>
    (!wire.direct && !wire.plugged && wirePath(draft, catalog, wire)) || [];
  const isSlanted = (path: readonly Point[]) =>
    path.some((at, index) => {
      const next = path[index + 1];
      return next !== undefined && next.x !== at.x && next.y !== at.y;
    });
  const slanted = Object.values(draft.wires).filter((wire) => isSlanted(courseOf(wire)));
  rerouteWires(draft, catalog, new Set(slanted.map(({ id }) => id)));
  for (const id of Object.keys(draft.wires)) {
    const wire = draft.wires[id];
    const path = wire ? courseOf(wire) : [];
    if (!wire || wire.direct || wire.plugged) continue;
    const straight = withoutLoops(path);
    if (lengthOf(straight) === lengthOf(path)) continue;
    wire.via = straight.slice(1, -1);
    shareWay(draft, catalog, id);
  }
}

/**
 * Removes items and everything that depended on them, and joins up the wires that are left. Wires
 * that met at a leg of a removed part stay connected, because a part that was put onto a wire does
 * not own it.
 */
export function removeAndSettle(
  draft: CircuitDocument,
  catalog: Catalog,
  ids: ReadonlySet<string>,
): void {
  for (const { near, wires } of meetingsAt(draft, catalog, ids)) {
    const at = endpointPosition(draft, catalog, near);
    if (at) detach(draft, catalog, near, wires, at, newId());
  }
  removeItems(draft, ids);
  // Parts whose board is gone turn back into symbols.
  const stranded = Object.values(draft.parts).filter((part) => part.onBoard);
  plugIn(draft, catalog, new Set(stranded.map((part) => part.id)));
  settleWires(draft, catalog);
}

export function rerouteWires(
  draft: CircuitDocument,
  catalog: Catalog,
  ids: ReadonlySet<string>,
): void {
  if (ids.size === 0) return;
  const router = new Router(draft, catalog, ids);
  const rerouted: string[] = [];
  /** They still have their path from before. */
  const waiting = new Set(ids);
  for (const id of ids) {
    const wire = draft.wires[id];
    const from = wire && router.end(wire.from);
    const to = wire && router.end(wire.to);
    if (!wire || !from || !to) continue;
    // The corners of a slanted wire stay where they are. Only its ends follow.
    if (!wire.direct) {
      const kept = wire.shaped && stretch(from.at, wire.via, to.at);
      const fits = kept && router.isClear([from.at, ...kept, to.at]);
      if (!fits && branchElsewhere(draft, catalog, router, wire, ids)) continue;
      if (!fits) {
        const mates = wayOf(draft, catalog, [wire.from, wire.to], waiting);
        wire.via = router.route(from, to, [], mates);
        rerouted.push(id);
      } else wire.via = kept;
    }
    router.addPath([from.at, ...wire.via, to.at]);
    waiting.delete(id);
  }
  for (const id of rerouted) shareWay(draft, catalog, id);
}

/** Grid units that a wire has to save before it branches off at another place. */
const STAY = 2;

/** Two wires that run on from each other at a junction where a third one branches off. */
interface Trunk {
  junction: string;
  /** From the far end of the first to that of the second, without going back over itself. */
  course: Point[];
  /** Both start at the junction. */
  arms: [Arm, Arm];
}

interface Arm {
  wire: Wire;
  path: Point[];
}

function trunkAt(
  draft: CircuitDocument,
  catalog: Catalog,
  end: Endpoint,
  branch: Wire,
): Trunk | undefined {
  if (!('junction' in end)) return undefined;
  const { junction } = end;
  const isClipped = placedLeads(draft).some(
    ({ lead: { on } }) => on && 'junction' in on && on.junction === junction,
  );
  if (isClipped) return undefined;
  const arms = Object.values(draft.wires).flatMap((wire): Arm[] => {
    if (wire === branch) return [];
    const starts = sameEndpoint(wire.from, end);
    if (!starts && !sameEndpoint(wire.to, end)) return [];
    const path = wirePath(draft, catalog, wire) ?? [];
    return [{ wire, path: starts ? path : path.reverse() }];
  });
  const [a, b, ...more] = arms;
  if (!a || !b || more.length > 0) return undefined;
  if (arms.some(({ wire, path }) => wire.direct || wire.plugged || path.length < 2)) {
    return undefined;
  }
  const course = withoutLoops([...[...a.path].reverse(), ...b.path]);
  return { junction, course, arms: [a, b] };
}

/** Moves a junction along the two wires that run through it. Their course stays as it is. */
function moveBranch(draft: CircuitDocument, trunk: Trunk, to: Point): void {
  const { junction, course } = trunk;
  const [a, b] = trunk.arms;
  const hit = nearestOnPath(course, to);
  const item = draft.junctions[junction];
  if (!hit || !item || samePoint(item.at, to)) return;
  item.at = { ...to };
  const end: Endpoint = { junction };
  // Both are given from the junction outwards.
  const setVia = (wire: Wire, path: Point[]) => {
    const via = simplifyPath(path).slice(1, -1);
    wire.via = sameEndpoint(wire.from, end) ? via : via.reverse();
  };
  setVia(a.wire, [to, ...course.slice(0, hit.segment + 1).reverse()]);
  setVia(b.wire, [to, ...course.slice(hit.segment + 1)]);
}

/** The grid points of a path between its two ends. */
function pointsInside(path: readonly Point[]): Point[] {
  return stepsOf(path)
    .slice(1)
    .map(([at]) => at);
}

/**
 * Lets a wire that branches off two others do so at a better place, if that is worth it. Without
 * this it would wind around the junction when its part has moved to the other side.
 */
function branchElsewhere(
  draft: CircuitDocument,
  catalog: Catalog,
  router: Router,
  wire: Wire,
  moving: ReadonlySet<string>,
): boolean {
  for (const [near, far] of [
    [wire.from, wire.to],
    [wire.to, wire.from],
  ] as const) {
    const trunk = trunkAt(draft, catalog, near, wire);
    const start = router.end(far);
    if (!trunk || !start || trunk.arms.some((arm) => moving.has(arm.wire.id))) continue;
    const here = trunk.arms[0].path[0] as Point;
    // Where the two wires ran back over each other, the junction may be on neither any more.
    const goals = pointsInside(trunk.course).map((at) =>
      samePoint(at, here) ? { at } : { at, extra: STAY },
    );
    const path = router.routeToAny(start, goals);
    const at = path?.at(-1);
    if (!path || !at || samePoint(at, here)) continue;
    moveBranch(draft, trunk, at);
    const via = path.slice(1, -1);
    wire.via = near === wire.to ? via : via.reverse();
    delete wire.shaped;
    router.addPath(path);
    return true;
  }
  return false;
}

/** Keeps the hand-made corners and lets the first and last piece follow the moved ends. */
function stretch(from: Point, via: readonly Point[], to: Point): Point[] {
  if (via.length === 0) return cornerBetween(from, to);
  const corners = via.map((point) => ({ ...point }));
  const follow = (end: Point, nearest: Point, next: Point) => {
    if (end.x === nearest.x || end.y === nearest.y) return;
    // Slide the corner along the piece behind it, so that piece keeps its direction.
    if (next.x === nearest.x) nearest.y = end.y;
    else nearest.x = end.x;
  };
  follow(from, corners[0] as Point, corners[1] ?? to);
  follow(to, corners.at(-1) as Point, corners.at(-2) ?? from);
  const path = [from, ...corners, to];
  const square = path.flatMap((point, index) => {
    const next = path[index + 1];
    return next ? [point, ...cornerBetween(point, next)] : [point];
  });
  return withoutLoops(square).slice(1, -1);
}

const cornerBetween = (a: Point, b: Point): Point[] =>
  a.x === b.x || a.y === b.y ? [] : [{ x: b.x, y: a.y }];

/**
 * Slides one straight piece of a wire sideways. An end at a branch slides along with it, and other
 * ends stay where they are connected. Where a part or another wire is in the way, the piece goes
 * to the last free place before it.
 */
export function moveSegment(
  draft: CircuitDocument,
  catalog: Catalog,
  wireId: string,
  segment: number,
  to: Point,
): void {
  const wire = draft.wires[wireId];
  const path = wire && simplifyPath(wirePath(draft, catalog, wire) ?? []);
  const a = path?.[segment];
  const b = path?.[segment + 1];
  if (!wire || !path || !a || !b) return;
  const horizontal = a.y === b.y;
  const router = new Router(draft, catalog, new Set([wireId]));
  const starts = segment === 0 ? trunkAt(draft, catalog, wire.from, wire) : undefined;
  const last = segment + 2 === path.length ? trunkAt(draft, catalog, wire.to, wire) : undefined;
  // Two ends on the same wire cannot both move along it.
  const isShared = last?.arms.some((arm) => starts?.arms.some(({ wire }) => wire === arm.wire));
  const ends = isShared ? undefined : last;
  const line = horizontal ? a.y : a.x;
  const wanted = horizontal ? to.y : to.x;

  const slideTo = (place: number) => {
    const shifted = (point: Point): Point =>
      horizontal ? { x: point.x, y: place } : { x: place, y: point.y };
    const start = shifted(a);
    const end = shifted(b);
    const startsAlong = starts !== undefined && isAlong(starts, a, start);
    const endsAlong = ends !== undefined && isAlong(ends, b, end);
    // The old corners are only needed where the piece is attached to an end that stays.
    const before = path.slice(0, segment > 0 ? segment : startsAlong ? 0 : 1);
    const after = path.slice(segment + 2 < path.length || endsAlong ? segment + 2 : segment + 1);
    return {
      path: withoutLoops([...before, start, end, ...after]),
      starts: startsAlong ? start : undefined,
      ends: endsAlong ? end : undefined,
    };
  };

  const places = Array.from(
    { length: Math.abs(wanted - line) + 1 },
    (_, index) => wanted + index * Math.sign(line - wanted),
  );
  const slides = places.map(slideTo);
  const chosen =
    slides.find((slide) => router.isClear(slide.path)) ??
    slides.find((slide) => !router.overlaps(slide.path));
  if (!chosen) return;
  if (starts && chosen.starts) moveBranch(draft, starts, chosen.starts);
  if (ends && chosen.ends) moveBranch(draft, ends, chosen.ends);
  wire.via = chosen.path.slice(1, -1);
  wire.shaped = true;
}

/** Whether a junction can move this far without leaving the straight line of its two wires. */
function isAlong({ arms, course }: Trunk, from: Point, to: Point): boolean {
  if (samePoint(from, to)) return true;
  if ((nearestOnPath(course, from)?.distance ?? 1) > 1e-9) return false;
  if ((nearestOnPath(course, to)?.distance ?? 1) > 1e-9) return false;
  return arms.some(({ path }) => {
    const [start, next] = path as [Point, Point];
    const hit = nearestOnPath([start, next], to);
    return hit !== undefined && hit.distance < 1e-9 && !samePoint(next, to);
  });
}

/** Pulls a corner of a slanted wire to another place, or makes one where the wire was grabbed. */
export function bendWire(
  draft: CircuitDocument,
  catalog: Catalog,
  wireId: string,
  grabbed: Point,
  to: Point,
): void {
  const wire = draft.wires[wireId];
  const path = wire && wirePath(draft, catalog, wire);
  const segment = path && nearestOnPath(path, grabbed)?.segment;
  if (!wire || segment === undefined) return;
  const corner = wire.via.findIndex(
    (point) => Math.hypot(point.x - grabbed.x, point.y - grabbed.y) < CORNER_REACH,
  );
  if (corner >= 0) wire.via[corner] = { ...to };
  else wire.via.splice(segment, 0, { ...to });
}

/** Lets wires turn in right angles only, or lets them go straight from end to end. */
export function setDirect(
  draft: CircuitDocument,
  catalog: Catalog,
  ids: ReadonlySet<string>,
  direct: boolean,
): void {
  for (const id of ids) {
    const wire = draft.wires[id];
    if (!wire) continue;
    delete wire.shaped;
    delete wire.direct;
    if (!direct) continue;
    wire.direct = true;
    wire.via = [];
  }
  if (!direct) rerouteWires(draft, catalog, ids);
}

/** A piece of a circuit that can be pasted, with its own ids. */
export interface Fragment {
  parts: Part[];
  junctions: CircuitDocument['junctions'][string][];
  wires: Wire[];
  notes: CircuitDocument['notes'][string][];
}

/** The selected items and every wire whose two ends are among them. */
export function copyItems(document: CircuitDocument, ids: ReadonlySet<string>): Fragment {
  const chosen = new Set(ids);
  // Junctions between selected wires come along, or the wires would have no end.
  for (const id of ids) {
    const wire = document.wires[id];
    for (const end of wire ? [wire.from, wire.to] : []) {
      if ('junction' in end) chosen.add(end.junction);
    }
  }
  const pick = <T extends { id: string }>(items: Record<string, T>) =>
    Object.values(items).filter((item) => chosen.has(item.id));
  const has = (end: Endpoint) => chosen.has('junction' in end ? end.junction : end.part);
  const fragment = {
    parts: pick(document.parts),
    junctions: pick(document.junctions),
    wires: Object.values(document.wires).filter((wire) => has(wire.from) && has(wire.to)),
    notes: pick(document.notes),
  };
  return structuredClone(fragment);
}

export function fragmentBox(fragment: Fragment, catalog: Catalog) {
  return boxAround([
    ...fragment.parts.flatMap((part) => {
      const definition = catalog.get(part.type);
      const box = definition && partBox(part, definition);
      return box ? [box, { x: box.x + box.width, y: box.y + box.height }] : [part.at];
    }),
    ...fragment.junctions.map((junction) => junction.at),
    ...fragment.notes.map((note) => note.at),
  ]);
}

export const boxCentre = (box: Box): Point => ({
  x: box.x + box.width / 2,
  y: box.y + box.height / 2,
});

/** Adds a copy with new ids and names. Returns the ids of the new items. */
export function pasteFragment(
  draft: CircuitDocument,
  catalog: Catalog,
  fragment: Fragment,
  by: Point,
  /** The id that a copy gets. */
  idFor: (original: string) => string = newId,
): Set<string> {
  const ids = new Map<string, string>();
  const fresh = (id: string) => {
    const next = idFor(id);
    ids.set(id, next);
    return next;
  };
  const moved = (point: Point) => ({ x: point.x + by.x, y: point.y + by.y });
  for (const part of fragment.parts) {
    const definition: PartDefinition | undefined = catalog.get(part.type);
    const id = fresh(part.id);
    const name = definition ? nextName(draft, definition.prefix) : part.name;
    draft.parts[id] = { ...structuredClone(part), id, name, at: moved(part.at) };
  }
  for (const junction of fragment.junctions) {
    const id = fresh(junction.id);
    draft.junctions[id] = { id, at: moved(junction.at) };
  }
  for (const note of fragment.notes) {
    const id = fresh(note.id);
    draft.notes[id] = { ...note, id, at: moved(note.at) };
  }
  // Copied together, a part follows the copy. Otherwise it goes on following the same part.
  for (const { id, links } of fragment.parts) {
    const copy = draft.parts[ids.get(id) as string];
    if (copy && links) copy.links = renamedLinks(links, (part) => ids.get(part) ?? part);
  }
  const mapped = (end: Endpoint): Endpoint =>
    'junction' in end
      ? { junction: ids.get(end.junction) as string }
      : { part: ids.get(end.part) as string, terminal: end.terminal };
  for (const wire of fragment.wires) {
    const id = fresh(wire.id);
    draft.wires[id] = {
      ...wire,
      id,
      from: mapped(wire.from),
      to: mapped(wire.to),
      via: wire.via.map(moved),
    };
  }
  for (const { id, leads } of fragment.parts) {
    const copy = draft.parts[ids.get(id) as string];
    if (!copy || !leads) continue;
    // Leads come along if what they touch does. The others hang at the new instrument.
    copy.leads = Object.fromEntries(
      Object.entries(leads).flatMap(([terminal, { at, on }]) => {
        const target = on && movedTarget(on, ids);
        return target ? [[terminal, { at: moved(at), on: target }]] : [];
      }),
    );
  }
  plugIn(draft, catalog, new Set(ids.values()));
  return new Set(ids.values());
}

function movedTarget(on: LeadTarget, ids: ReadonlyMap<string, string>): LeadTarget | undefined {
  const id = ids.get('wire' in on ? on.wire : 'junction' in on ? on.junction : on.part);
  if (id === undefined) return undefined;
  if ('wire' in on) return { wire: id };
  return 'junction' in on ? { junction: id } : { part: id, terminal: on.terminal };
}

/**
 * A free spot near the wanted one, so that a new part does not land on top of another. Its legs keep
 * off wires too, which they would become a part of without anybody having meant it.
 */
export function freeSpot(
  document: CircuitDocument,
  catalog: Catalog,
  definition: PartDefinition,
  near: Point,
  /** Room to keep around it. Touching at the edge is always fine. */
  margin = 1,
  model?: string,
): Point {
  const boxes = Object.values(document.parts).flatMap((part) => {
    const known = catalog.get(part.type);
    // Parts go on top of a breadboard, but a new board goes next to everything.
    if (!known || (known.board && !definition.board)) return [];
    return [partBox(part, known)];
  });
  const face = faceOf(definition, model);
  const bounds = face ? { x: 0, y: 0, ...faceSize({}, face) } : definition.symbol.bounds;
  const wired = new Set(Object.values(document.junctions).map(({ at }) => pointKey(at)));
  for (const wire of Object.values(document.wires)) {
    if (wire.plugged) continue;
    const path = wirePath(document, catalog, wire) ?? [];
    for (const point of [...path, ...stepsOf(path).map(([from]) => from)]) {
      wired.add(pointKey(point));
    }
  }
  const legs = face ? [] : definition.terminals.map((terminal) => terminal.at);
  const isFree = (at: Point) => {
    if (legs.some((leg) => wired.has(pointKey({ x: at.x + leg.x, y: at.y + leg.y })))) return false;
    const box = {
      x: at.x + bounds.x - margin,
      y: at.y + bounds.y - margin,
      width: bounds.width + 2 * margin,
      height: bounds.height + 2 * margin,
    };
    return !boxes.some((other) => boxesOverlap(box, other));
  };
  for (let radius = 0; radius < 60; radius += 1) {
    for (let dy = -radius; dy <= radius; dy += 1) {
      for (let dx = -radius; dx <= radius; dx += 1) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) !== radius) continue;
        const at = { x: near.x + dx, y: near.y + dy };
        if (isFree(at)) return at;
      }
    }
  }
  return near;
}

/** Joins two targets with a wire along the given corners. Returns whether anything was joined. */
export function connect(
  draft: CircuitDocument,
  catalog: Catalog,
  from: WireTarget,
  to: WireTarget,
  corners: readonly Point[],
  { shaped = false, direct = false }: { shaped?: boolean; direct?: boolean } = {},
): boolean {
  const start = claimTarget(draft, from);
  // Splitting for the start may have cut the wire that the other end lands on.
  const target = to.kind === 'wire' ? targetAt(draft, catalog, to.at) : to;
  const end = target && claimTarget(draft, target);
  const wire =
    start &&
    end &&
    addWire(
      draft,
      start,
      end,
      corners.map((point) => ({ ...point })),
    );
  if (wire && shaped) wire.shaped = true;
  if (wire && direct) wire.direct = true;
  // Before joints are tidied, because that can make one wire of the new one and another.
  if (wire) shareWay(draft, catalog, wire.id);
  tidyJunctions(draft);
  settleWires(draft, catalog);
  return wire !== undefined;
}

/** Grid point on a wire closest to a position, for ending another wire there. */
export function targetOnWire(
  document: CircuitDocument,
  catalog: Catalog,
  wireId: string,
  near: Point,
): WireTarget | undefined {
  const wire = document.wires[wireId];
  const path = wire && wirePath(document, catalog, wire);
  const hit = path && nearestOnPath(path, near);
  if (!path || !hit) return undefined;
  // A slanted piece may miss every grid point. Then the wire bends a little to the nearest one.
  const at =
    gridPointOnSegment(path[hit.segment] as Point, path[hit.segment + 1] as Point, hit.at) ??
    snap(hit.at);
  if (samePoint(at, path[0] as Point)) return { kind: 'end', end: wire.from, at };
  if (samePoint(at, path.at(-1) as Point)) return { kind: 'end', end: wire.to, at };
  return { kind: 'wire', wire: wireId, segment: hit.segment, at };
}
