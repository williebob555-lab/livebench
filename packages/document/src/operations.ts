import { defaultParams, type PartDefinition } from '@livebench/catalog';
import type { CircuitDocument, Endpoint, Part, PartId, Point, Rotation, Wire } from './types.ts';

/**
 * Edits used inside `store.edit` and `store.gesture` recipes. They change the draft in place and
 * keep it valid: no wire ever refers to a part or junction that does not exist.
 */

export const newId = (): string => crypto.randomUUID();

/** The lowest unused name for a prefix: R1, R2 and so on. */
export function nextName(document: CircuitDocument, prefix: string): string {
  const taken = new Set(Object.values(document.parts).map((part) => part.name));
  let number = 1;
  while (taken.has(`${prefix}${number}`)) number += 1;
  return `${prefix}${number}`;
}

export function addPart(
  draft: CircuitDocument,
  definition: PartDefinition,
  at: Point,
  options: {
    rotation?: Rotation;
    mirrored?: boolean;
    params?: Part['params'];
    preset?: string;
  } = {},
): Part {
  const part: Part = {
    id: newId(),
    type: definition.type,
    name: nextName(draft, definition.prefix),
    at,
    rotation: options.rotation ?? 0,
    mirrored: options.mirrored ?? false,
    ...(options.preset === undefined ? {} : { preset: options.preset }),
    // With a preset, only explicit values may override the real part's own.
    params: { ...(options.preset === undefined && defaultParams(definition)), ...options.params },
  };
  draft.parts[part.id] = part;
  return part;
}

export function sameEndpoint(a: Endpoint, b: Endpoint): boolean {
  if ('junction' in a) return 'junction' in b && a.junction === b.junction;
  return 'part' in b && a.part === b.part && a.terminal === b.terminal;
}

/** Adds a wire. Returns the existing one if the two ends are already joined directly. */
export function addWire(
  draft: CircuitDocument,
  from: Endpoint,
  to: Endpoint,
  via: Point[] = [],
): Wire | undefined {
  if (sameEndpoint(from, to)) return undefined;
  const existing = Object.values(draft.wires).find(
    (wire) =>
      (sameEndpoint(wire.from, from) && sameEndpoint(wire.to, to)) ||
      (sameEndpoint(wire.from, to) && sameEndpoint(wire.to, from)),
  );
  if (existing) return existing;
  const wire: Wire = { id: newId(), from, to, via };
  draft.wires[wire.id] = wire;
  return wire;
}

/**
 * Splits a wire at a point on it, so another wire can join there. `segment` is the index of the
 * straight piece being split, counted from the wire's start.
 */
export function splitWire(
  draft: CircuitDocument,
  wireId: string,
  segment: number,
  at: Point,
): Endpoint | undefined {
  const wire = draft.wires[wireId];
  if (!wire) return undefined;
  const junction = { id: newId(), at };
  const end: Endpoint = { junction: junction.id };
  const { color, shaped } = wire;
  const second: Wire = {
    id: newId(),
    from: end,
    to: wire.to,
    via: wire.via.slice(segment),
    ...(color === undefined ? {} : { color }),
    ...(shaped === undefined ? {} : { shaped }),
  };
  draft.junctions[junction.id] = junction;
  draft.wires[second.id] = second;
  wire.to = end;
  wire.via = wire.via.slice(0, segment);
  return end;
}

/** Removes parts, wires, junctions and notes by id, and everything that depended on them. */
export function removeItems(draft: CircuitDocument, ids: Iterable<string>): void {
  const removed = new Set(ids);
  for (const id of removed) {
    delete draft.parts[id];
    delete draft.wires[id];
    delete draft.junctions[id];
    delete draft.notes[id];
  }
  const gone = (end: Endpoint) => removed.has('junction' in end ? end.junction : end.part);
  for (const wire of Object.values(draft.wires)) {
    if (gone(wire.from) || gone(wire.to)) delete draft.wires[wire.id];
  }
  tidyJunctions(draft);
}

/** Merges the two wires at a junction that no longer branches, and drops unused junctions. */
export function tidyJunctions(draft: CircuitDocument): void {
  for (const junction of Object.values(draft.junctions)) {
    const end: Endpoint = { junction: junction.id };
    const wires = Object.values(draft.wires).filter(
      (wire) => sameEndpoint(wire.from, end) || sameEndpoint(wire.to, end),
    );
    if (wires.length === 0) delete draft.junctions[junction.id];
    const [first, second] = wires;
    if (wires.length !== 2 || !first || !second) continue;

    const outward = (wire: Wire) =>
      sameEndpoint(wire.from, end)
        ? { far: wire.to, via: [...wire.via] }
        : { far: wire.from, via: [...wire.via].reverse() };
    const a = outward(first);
    const b = outward(second);
    delete draft.wires[second.id];
    delete draft.junctions[junction.id];
    if (sameEndpoint(a.far, b.far)) {
      delete draft.wires[first.id];
      continue;
    }
    first.from = a.far;
    first.to = b.far;
    first.via = [...a.via.reverse(), { ...junction.at }, ...b.via];
    if (second.shaped) first.shaped = true;
  }
}

export function setParam(
  draft: CircuitDocument,
  partId: PartId,
  param: string,
  value: Part['params'][string],
): void {
  const part = draft.parts[partId];
  if (part) part.params[param] = value;
}
