import type { Catalog, Point } from '@livebench/catalog';
import {
  type CircuitDocument,
  type Endpoint,
  type Lead,
  newId,
  placedLeads,
  sameEndpoint,
  tidyJunctions,
  type Wire,
} from '@livebench/document';
import { isBoard } from './boards.ts';
import {
  endpointId,
  nearestOnPath,
  pointKey,
  simplifyPath,
  stepKey,
  stepsOf,
  wirePath,
} from './geometry.ts';

/**
 * The wires that an end is connected with through nothing but other wires. Pins in one hole of a
 * breadboard do not count: they part again when one is pulled out, and their wires must too.
 */
export function wiresOf(
  document: CircuitDocument,
  start: Endpoint,
  except?: string,
): ReadonlySet<string> {
  const wires = Object.values(document.wires).filter(
    ({ id, plugged }) => id !== except && !plugged,
  );
  const found = new Set<string>();
  const reached = new Set([endpointId(start)]);
  for (let isGrowing = true; isGrowing; ) {
    isGrowing = false;
    for (const wire of wires) {
      const ends = [endpointId(wire.from), endpointId(wire.to)];
      if (found.has(wire.id) || !ends.some((end) => reached.has(end))) continue;
      found.add(wire.id);
      for (const end of ends) reached.add(end);
      isGrowing = true;
    }
  }
  return found;
}

/** On a breadboard every wire goes from hole to hole. There is no joining halfway. */
const canShare = (draft: CircuitDocument, catalog: Catalog, { from, to, direct, plugged }: Wire) =>
  !direct &&
  !plugged &&
  ![from, to].some((end) => 'part' in end && isBoard(catalog, draft.parts[end.part]));

/**
 * Lays the wires of one connection out as a single shape. Where they lay on each other, one of them
 * is left, and where they met or crossed there is a joint, because an arch would say that they are
 * not connected. Changes nothing if they only meet at their ends.
 */
export function shareWay(draft: CircuitDocument, catalog: Catalog, id: string): void {
  const start = draft.wires[id];
  if (!start) return;
  const net = [...wiresOf(draft, start.from)].flatMap((wireId) => draft.wires[wireId] ?? []);
  const strands = net.flatMap((wire): Strand[] => {
    const path = (canShare(draft, catalog, wire) && wirePath(draft, catalog, wire)) || [];
    const steps = stepsOf(path);
    return steps.length > 0 && steps.length === lengthOf(path) ? [{ wire, path, steps }] : [];
  });
  if (!isTangled(strands)) return;

  const taken = new Set(strands.map(({ wire }) => wire));
  const nodes = new Map<string, Endpoint>();
  for (const { wire, path } of strands) {
    for (const [end, at] of [
      [wire.from, path[0]],
      [wire.to, path.at(-1)],
    ] as const) {
      const key = pointKey(at as Point);
      // Two terminals on one spot stay what they are. The wire goes to one, and a piece without
      // length joins the other.
      const known = nodes.get(key);
      if (!known || ('junction' in known && 'part' in end)) nodes.set(key, end);
      if (known && 'part' in known && 'part' in end && !sameEndpoint(known, end)) {
        const link = { ...copyOf(wire), from: { ...known }, to: { ...end }, via: [] };
        draft.wires[link.id] = link;
      }
    }
  }
  // Whatever else held on to a joint on the same spot now holds on to the one that stays.
  const replaced = new Map<string, Endpoint>();
  for (const { wire, path } of strands) {
    for (const [end, at] of [
      [wire.from, path[0]],
      [wire.to, path.at(-1)],
    ] as const) {
      const kept = nodes.get(pointKey(at as Point));
      if ('junction' in end && kept && !sameEndpoint(end, kept)) replaced.set(end.junction, kept);
    }
  }
  const settled = (end: Endpoint): Endpoint =>
    ('junction' in end && replaced.get(end.junction)) || end;
  const held = new Set<string>();
  for (const wire of Object.values(draft.wires)) {
    if (taken.has(wire)) continue;
    wire.from = { ...settled(wire.from) };
    wire.to = { ...settled(wire.to) };
    if (sameEndpoint(wire.from, wire.to)) delete draft.wires[wire.id];
    for (const end of [wire.from, wire.to]) held.add(endpointId(end));
  }
  for (const { lead } of placedLeads(draft)) {
    if (!lead.on || !('junction' in lead.on)) continue;
    lead.on = { ...settled(lead.on) };
    held.add(endpointId(lead.on));
  }

  const shape = shapeOf(strands);
  // A piece that led out and back again now ends nowhere. Ends that were loose before stay.
  const uses = new Map<string, number>();
  for (const { path } of strands) {
    for (const at of [path[0], path.at(-1)] as Point[]) {
      uses.set(pointKey(at), (uses.get(pointKey(at)) ?? 0) + 1);
    }
  }
  const isMeant = (key: string) => {
    const end = nodes.get(key);
    return end !== undefined && ('part' in end || held.has(endpointId(end)) || uses.get(key) === 1);
  };
  for (const start of [...shape.keys()]) {
    for (let key: string | undefined = start; key !== undefined && !isMeant(key); ) {
      const [next, ...others]: string[] = [...(shape.get(key)?.next.keys() ?? [])];
      if (next === undefined || others.length > 0) break;
      shape.delete(key);
      shape.get(next)?.next.delete(key);
      key = next;
    }
  }
  const stops = new Map<string, Endpoint>();
  for (const [key, spot] of shape) {
    const known = nodes.get(key);
    const isPassedThrough = spot.next.size === 2;
    const isFree = !known || ('junction' in known && !held.has(endpointId(known)));
    if (isPassedThrough && isFree) continue;
    if (known) stops.set(key, known);
    else {
      const junction = { id: newId(), at: { ...spot.at } };
      draft.junctions[junction.id] = junction;
      stops.set(key, { junction: junction.id });
    }
  }

  for (const { wire } of strands) delete draft.wires[wire.id];
  const owners = new Map<string, string[]>();
  const walked = new Set<string>();
  for (const [key, from] of stops) {
    for (const first of shape.get(key)?.next.keys() ?? []) {
      const path = [shape.get(key)?.at as Point];
      const covering: Wire[] = [];
      let last = key;
      let at = first;
      if (walked.has(edgeKey(last, at))) continue;
      for (;;) {
        walked.add(edgeKey(last, at));
        const spot = shape.get(at) as Spot;
        path.push(spot.at);
        covering.push(...(spot.next.get(last) ?? []));
        if (stops.has(at)) break;
        const onward = [...spot.next.keys()].find((next) => next !== last) as string;
        last = at;
        at = onward;
      }
      const to = stops.get(at) as Endpoint;
      // Back where it set out from, so it connects nothing.
      if (sameEndpoint(from, to)) continue;
      const source = covering.find((wire) => !draft.wires[wire.id]) ?? (covering[0] as Wire);
      const wire: Wire = {
        ...copyOf(source),
        id: draft.wires[source.id] ? newId() : source.id,
        from: { ...from },
        to: { ...to },
        via: simplifyPath(path).slice(1, -1),
      };
      draft.wires[wire.id] = wire;
      for (const { id: owner } of covering) {
        owners.set(owner, [...(owners.get(owner) ?? []), wire.id]);
      }
    }
  }
  for (const { lead } of placedLeads(draft)) {
    if (!lead.on || !('wire' in lead.on) || draft.wires[lead.on.wire]) continue;
    const [wire] = owners.get(lead.on.wire) ?? [];
    if (wire) lead.on = { wire };
    // The piece it was on is gone, but the connection is not.
    else clipToNearest(draft, catalog, lead, new Set([...owners.values()].flat()));
  }
  tidyJunctions(draft);
}

/** Puts a lead on whichever of these wires is closest to its tip, or on none if there are none. */
export function clipToNearest(
  draft: CircuitDocument,
  catalog: Catalog,
  lead: Lead,
  wires: ReadonlySet<string>,
): void {
  let nearest = Number.POSITIVE_INFINITY;
  const { x, y } = lead.at;
  delete lead.on;
  for (const id of wires) {
    const wire = draft.wires[id];
    const path = wire && wirePath(draft, catalog, wire);
    const hit = path && nearestOnPath(path, { x, y });
    if (!hit || hit.distance >= nearest) continue;
    nearest = hit.distance;
    lead.at = hit.at;
    lead.on = { wire: id };
  }
}

/** The same for every connection of a circuit. */
export function shareWays(draft: CircuitDocument, catalog: Catalog): void {
  for (const id of Object.keys(draft.wires)) shareWay(draft, catalog, id);
}

/** A wire with the pieces of one grid unit that it is made of. */
interface Strand {
  wire: Wire;
  path: Point[];
  steps: [from: Point, to: Point][];
}

/** A point of a connection, with the points next to it and the wires that go there. */
interface Spot {
  at: Point;
  next: Map<string, Wire[]>;
}

const edgeKey = (a: string, b: string): string => (a < b ? `${a} ${b}` : `${b} ${a}`);

/** Of a path with right angles only. */
export const lengthOf = (path: readonly Point[]): number =>
  path.slice(1).reduce((sum, { x, y }, index) => {
    const last = path[index] as Point;
    return sum + Math.abs(x - last.x) + Math.abs(y - last.y);
  }, 0);

const copyOf = ({ shaped, color }: Wire): Pick<Wire, 'id' | 'shaped' | 'color'> => ({
  id: newId(),
  ...(shaped === undefined ? {} : { shaped }),
  ...(color === undefined ? {} : { color }),
});

/** Whether wires meet anywhere but at an end that they have in common. */
function isTangled(strands: readonly Strand[]): boolean {
  const ends = new Map<string, string>();
  for (const { wire, path } of strands) {
    for (const [end, at] of [
      [wire.from, path[0]],
      [wire.to, path.at(-1)],
    ] as const) {
      const key = pointKey(at as Point);
      const known = ends.get(key);
      if (known !== undefined && known !== endpointId(end)) return true;
      ends.set(key, endpointId(end));
    }
  }
  const passed = new Set<string>();
  return (
    strands.some(({ steps }) =>
      steps.slice(1).some(([at]) => {
        const key = pointKey(at);
        if (passed.has(key) || ends.has(key)) return true;
        passed.add(key);
        return false;
      }),
    ) || hasTwins(strands)
  );
}

/** Two wires of a single step between the same points pass through nothing. */
function hasTwins(strands: readonly Strand[]): boolean {
  const steps = strands.flatMap((strand) => strand.steps.map(([a, b]) => stepKey(a, b)));
  return new Set(steps).size < steps.length;
}

function shapeOf(strands: readonly Strand[]): Map<string, Spot> {
  const shape = new Map<string, Spot>();
  const spotAt = (at: Point): Spot => {
    const key = pointKey(at);
    const spot = shape.get(key) ?? { at, next: new Map<string, Wire[]>() };
    shape.set(key, spot);
    return spot;
  };
  for (const { wire, steps } of strands) {
    for (const [a, b] of steps) {
      for (const [at, to] of [
        [a, b],
        [b, a],
      ] as const) {
        const { next } = spotAt(at);
        next.set(pointKey(to), [...(next.get(pointKey(to)) ?? []), wire]);
      }
    }
  }
  return shape;
}

/** What wires of one connection cover together. A new wire of it may run along there. */
export interface Way {
  steps: ReadonlySet<string>;
  points: ReadonlySet<string>;
  /** Ends and corners. */
  places: readonly Point[];
}

export function wayOf(
  document: CircuitDocument,
  catalog: Catalog,
  ends: readonly Endpoint[],
  /** Wires whose path does not count, because they are about to get a new one. */
  except: ReadonlySet<string> = new Set(),
): Way {
  const steps = new Set<string>();
  const points = new Set<string>();
  const places: Point[] = [];
  const ids = new Set(ends.flatMap((end) => [...wiresOf(document, end)]));
  for (const id of ids) {
    const wire = document.wires[id];
    if (!wire || except.has(id) || !canShare(document, catalog, wire)) continue;
    const path = wirePath(document, catalog, wire) ?? [];
    places.push(...path);
    for (const point of path) points.add(pointKey(point));
    for (const [a, b] of stepsOf(path)) {
      steps.add(stepKey(a, b));
      points.add(pointKey(a));
    }
  }
  return { steps, points, places };
}
