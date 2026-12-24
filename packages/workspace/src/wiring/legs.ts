import type { Catalog, Point } from '@livebench/catalog';
import {
  type CircuitDocument,
  type Endpoint,
  endpointPosition,
  mergeJunction,
  newId,
  placedLeads,
  sameEndpoint,
  type Wire,
} from '@livebench/document';
import { isBoard } from './boards.ts';
import { endpointId, samePoint } from './geometry.ts';

export const itemOf = (end: Endpoint): string => ('junction' in end ? end.junction : end.part);

/** A terminal or junction with the wires that end on it. */
interface Leg {
  near: Endpoint;
  wires: Wire[];
}

/** Where wires lead from these items to the rest. */
export function legsOf(document: CircuitDocument, ids: ReadonlySet<string>) {
  const legs = new Map<string, Leg>();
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

/** The legs of these parts at which wires meet that go on without the part. */
export function meetingsAt(
  document: CircuitDocument,
  catalog: Catalog,
  ids: ReadonlySet<string>,
): Leg[] {
  const isLeg = (end: Endpoint) =>
    'part' in end && ids.has(end.part) && !isBoard(catalog, document.parts[end.part]);
  const legs = new Map<string, Leg>();
  for (const wire of Object.values(document.wires)) {
    if (wire.plugged || ids.has(wire.id)) continue;
    const near = [wire.from, wire.to].filter(isLeg);
    // One between two of the parts goes with them. One around a single part may lead on.
    const isBetween = ids.has(itemOf(wire.from)) && ids.has(itemOf(wire.to));
    if (isBetween && itemOf(wire.from) !== itemOf(wire.to)) continue;
    for (const end of near) {
      const key = endpointId(end);
      const leg = legs.get(key) ?? { near: { ...end }, wires: [] };
      leg.wires.push(wire);
      legs.set(key, leg);
    }
  }
  // Where a wire ends alone it goes with the part, and then another leg may have only one left.
  for (let isChanging = true; isChanging; ) {
    isChanging = false;
    for (const [key, { wires }] of legs) {
      if (wires.length > 1) continue;
      legs.delete(key);
      for (const leg of legs.values()) leg.wires = leg.wires.filter((wire) => wire !== wires[0]);
      isChanging = true;
    }
  }
  return [...legs.values()];
}

/** Lets go of the wires at one leg. They stay together. Returns what they end on now. */
export function detach(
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
