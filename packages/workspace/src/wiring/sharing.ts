import type { Catalog, Point } from '@livebench/catalog';
import {
  type CircuitDocument,
  type Endpoint,
  sameEndpoint,
  splitWire,
  tidyJunctions,
  type Wire,
} from '@livebench/document';
import { isBoard } from './boards.ts';
import {
  endpointId,
  nearestOnPath,
  pointKey,
  samePoint,
  simplifyPath,
  stepKey,
  stepsOf,
  wirePath,
  withoutLoops,
} from './geometry.ts';

/** The wires that an end is connected with through nothing but other wires. */
export function wiresOf(
  document: CircuitDocument,
  start: Endpoint,
  except?: string,
): ReadonlySet<string> {
  const wires = Object.values(document.wires).filter(({ id }) => id !== except);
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
 * Where a wire begins or ends along others that it is connected with anyway, it lets them carry the
 * current there and branches off where their ways part. Otherwise two wires would lie on each other.
 */
export function shareWay(draft: CircuitDocument, catalog: Catalog, id: string): void {
  const wire = draft.wires[id];
  if (!wire || !canShare(draft, catalog, wire)) return;
  for (const side of ['from', 'to'] as const) {
    const path = simplifyPath(wirePath(draft, catalog, wire) ?? []);
    if (side === 'to') path.reverse();
    const mates = wiresOf(draft, wire[side], id);
    const covered = new Set<string>();
    for (const mate of mates) {
      const its = draft.wires[mate];
      if (!its || !canShare(draft, catalog, its)) continue;
      const way = wirePath(draft, catalog, its) ?? [];
      for (const [a, b] of stepsOf(way)) covered.add(stepKey(a, b));
    }
    const steps = stepsOf(path);
    const parting = steps.findIndex(([a, b]) => !covered.has(stepKey(a, b)));
    if (parting === 0 || steps.length === 0) continue;
    const at = steps[parting]?.[0] ?? (path.at(-1) as Point);
    const branch = endAt(draft, catalog, mates, at);
    if (!branch) continue;
    const hit = nearestOnPath(path, at);
    const via = simplifyPath([at, ...path.slice((hit?.segment ?? 0) + 1)]).slice(1, -1);
    wire.via = side === 'to' ? via.reverse() : via;
    wire[side] = branch;
    if (sameEndpoint(wire.from, wire.to)) {
      delete draft.wires[id];
      break;
    }
  }
  const net = [...wiresOf(draft, wire.from), ...wiresOf(draft, wire.to), id];
  tidyJunctions(draft);
  // Two wires that became one may have lain on each other.
  for (const joined of new Set(net)) {
    const its = draft.wires[joined];
    const path = its && !its.direct && !its.plugged && wirePath(draft, catalog, its);
    if (path) its.via = withoutLoops(path).slice(1, -1);
  }
}

/** The end or junction of these wires at a point on them. Makes a junction if there is none. */
function endAt(
  draft: CircuitDocument,
  catalog: Catalog,
  wires: ReadonlySet<string>,
  at: Point,
): Endpoint | undefined {
  const paths = [...wires].flatMap((id) => {
    const wire = draft.wires[id];
    const path = wire && wirePath(draft, catalog, wire);
    return wire && path ? [{ wire, path }] : [];
  });
  for (const { wire, path } of paths) {
    if (samePoint(path[0] as Point, at)) return { ...wire.from };
    if (samePoint(path.at(-1) as Point, at)) return { ...wire.to };
  }
  for (const { wire, path } of paths) {
    const hit = nearestOnPath(path, at);
    if (hit && hit.distance < 1e-9) return splitWire(draft, wire.id, hit.segment, at);
  }
  return undefined;
}

/** What wires of one connection cover together. A new wire of it may run along there. */
export interface Way {
  steps: ReadonlySet<string>;
  points: ReadonlySet<string>;
}

export function wayOf(
  document: CircuitDocument,
  catalog: Catalog,
  ends: readonly Endpoint[],
  except?: string,
): Way {
  const steps = new Set<string>();
  const points = new Set<string>();
  const ids = new Set(ends.flatMap((end) => [...wiresOf(document, end, except)]));
  for (const id of ids) {
    const wire = document.wires[id];
    if (!wire || !canShare(document, catalog, wire)) continue;
    const path = wirePath(document, catalog, wire) ?? [];
    for (const point of path) points.add(pointKey(point));
    for (const [a, b] of stepsOf(path)) {
      steps.add(stepKey(a, b));
      points.add(pointKey(a));
    }
  }
  return { steps, points };
}
