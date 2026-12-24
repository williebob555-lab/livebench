import type { Catalog, Point } from '@livebench/catalog';
import {
  type CircuitDocument,
  type Endpoint,
  endpointPosition,
  mergeJunction,
  newId,
  placedLeads,
  sameEndpoint,
  tidyJunctions,
  type Wire,
} from '@livebench/document';
import { isBoard, riders } from './boards.ts';
import { settleWires } from './edits.ts';
import { endpointId, samePoint, simplifyPath, wirePath } from './geometry.ts';
import { Router } from './routing.ts';
import { shareWay, wayOf, wiresOf } from './sharing.ts';

/** What happens to the wires of a part that is pulled out: they stay open, or join up. */
export type Pull = 'open' | 'join';

/** An end that is left where a leg was. */
interface OpenEnd {
  end: Endpoint;
  at: Point;
}

/**
 * Takes items out of the circuit without moving them. Their wires stay where they are and end in
 * the open. With 'join', the two connections that a part was between become one. A part between more
 * than two leaves its wires open, because any choice between them could be the wrong one.
 *
 * Returns whether everything that was to be joined could be.
 */
export function pullOut(
  draft: CircuitDocument,
  catalog: Catalog,
  chosen: ReadonlySet<string>,
  pull: Pull,
  /** The id of a new junction or wire. The same key gets the same one in every preview. */
  idFor: (key: string) => string = newId,
): boolean {
  const ids = new Set([...chosen, ...riders(draft, catalog, chosen)]);
  // Wires between the items come along, so what they hold together counts as one part.
  const groups = groupsOf(draft, ids);
  const open = new Map<string, OpenEnd[]>();
  const changed = new Set<string>();
  for (const [key, { near, wires }] of legsOf(draft, ids)) {
    const at = endpointPosition(draft, catalog, near);
    if (!at) continue;
    for (const { id } of wires) changed.add(id);
    const end = detach(draft, catalog, near, wires, at, idFor(key));
    const group = groups.get(itemOf(near)) ?? key;
    if (end) open.set(group, [...(open.get(group) ?? []), { end, at }]);
  }
  // Without the items themselves, which are still in the way of the new wire.
  const left = {
    ...draft,
    parts: Object.fromEntries(Object.entries(draft.parts).filter(([id]) => !ids.has(id))),
  };
  let isJoined = true;
  if (pull === 'join') {
    for (const [group, ends] of open) {
      const sides = sidesOf(draft, ends);
      const [a, b] = sides;
      if (a && b && sides.length === 2) {
        const id = idFor(`${group} joined`);
        join(draft, left, catalog, a, b, id);
        changed.add(id);
      } else if (sides.length > 2) isJoined = false;
    }
  }
  tidyJunctions(draft);
  // Where a leg was, a joined wire has a corner that is none.
  for (const id of changed) {
    const wire = draft.wires[id];
    const path = wire && !wire.direct && wirePath(draft, catalog, wire);
    if (wire && path) wire.via = simplifyPath(path).slice(1, -1);
  }
  settleWires(draft, catalog);
  return isJoined;
}

const itemOf = (end: Endpoint): string => ('junction' in end ? end.junction : end.part);

/** The items by the group that wires between them make of them. */
function groupsOf(document: CircuitDocument, ids: ReadonlySet<string>): Map<string, string> {
  const groups = new Map([...ids].map((id) => [id, id]));
  for (const { from, to } of Object.values(document.wires)) {
    const kept = groups.get(itemOf(from));
    const other = groups.get(itemOf(to));
    if (kept === undefined || other === undefined || kept === other) continue;
    for (const [id, group] of groups) if (group === other) groups.set(id, kept);
  }
  return groups;
}

/** Where wires lead from these items to the rest. */
function legsOf(document: CircuitDocument, ids: ReadonlySet<string>) {
  const legs = new Map<string, { near: Endpoint; wires: Wire[] }>();
  for (const wire of Object.values(document.wires)) {
    const starts = ids.has(itemOf(wire.from));
    if (wire.plugged || starts === ids.has(itemOf(wire.to))) continue;
    const near = starts ? wire.from : wire.to;
    const key = endpointId(near);
    const leg = legs.get(key) ?? { near: { ...near }, wires: [] };
    leg.wires.push(wire);
    legs.set(key, leg);
  }
  return legs;
}

/** Lets go of the wires at one leg. They stay together. Returns what they end on now. */
function detach(
  draft: CircuitDocument,
  catalog: Catalog,
  near: Endpoint,
  wires: readonly Wire[],
  at: Point,
  id: string,
): Endpoint | undefined {
  draft.junctions[id] = { id, at: { ...at } };
  let end: Endpoint = { junction: id };
  /** What the leg touched directly. There is no wire to see, so none is left over. */
  const touched: Endpoint[] = [];
  for (const wire of wires) {
    const isStart = sameEndpoint(wire.from, near);
    const far = isStart ? wire.to : wire.from;
    const there = endpointPosition(draft, catalog, far);
    if (wire.via.length === 0 && there && samePoint(there, at)) {
      touched.push({ ...far });
      delete draft.wires[wire.id];
      for (const { lead } of placedLeads(draft)) {
        if (lead.on && 'wire' in lead.on && lead.on.wire === wire.id) lead.on = { ...far };
      }
    } else if (isStart) wire.from = { ...end };
    else wire.to = { ...end };
  }
  const [first, ...others] = touched;
  if (first && others.length === 0) {
    mergeJunction(draft, id, first);
    end = first;
  } else {
    // Several things that touched only this leg stay connected with each other.
    for (const far of touched) {
      const wire = { id: newId(), from: { ...end }, to: far, via: [] };
      draft.wires[wire.id] = wire;
    }
  }
  return end;
}

/** One end for each separate connection. Of several, the first. */
function sidesOf(draft: CircuitDocument, ends: readonly OpenEnd[]): OpenEnd[] {
  const sides: { first: OpenEnd; reached: Set<string> }[] = [];
  for (const open of ends) {
    if (sides.some(({ reached }) => reached.has(endpointId(open.end)))) continue;
    const reached = new Set([endpointId(open.end)]);
    for (const id of wiresOf(draft, open.end)) {
      const wire = draft.wires[id];
      for (const end of wire ? [wire.from, wire.to] : []) reached.add(endpointId(end));
    }
    sides.push({ first: open, reached });
  }
  return sides.map(({ first }) => first);
}

function join(
  draft: CircuitDocument,
  /** The circuit that the new wire finds its way through. */
  left: CircuitDocument,
  catalog: Catalog,
  a: OpenEnd,
  b: OpenEnd,
  id: string,
): void {
  const router = new Router(left, catalog);
  const from = router.end(a.end);
  const to = router.end(b.end);
  const isBoarded = [a.end, b.end].some(
    (end) => 'part' in end && isBoard(catalog, draft.parts[end.part]),
  );
  const ends = [...Object.values(draft.wires)].filter(({ from, to }) =>
    [from, to].some((end) => sameEndpoint(end, a.end) || sameEndpoint(end, b.end)),
  );
  // Slanted wires go on slanted.
  const isDirect = ends.length > 0 && ends.every((wire) => wire.direct);
  const via =
    isDirect || isBoarded || !from || !to
      ? []
      : router.route(from, to, [], wayOf(left, catalog, [a.end, b.end]));
  draft.wires[id] = {
    id,
    from: { ...a.end },
    to: { ...b.end },
    via,
    ...(isDirect && { direct: true }),
  };
  tidyJunctions(draft);
  for (const wire of [id, ...wiresOf(draft, a.end), ...wiresOf(draft, b.end)]) {
    shareWay(draft, catalog, wire);
  }
}
