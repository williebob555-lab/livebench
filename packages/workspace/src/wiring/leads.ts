import type { Catalog, FaceSocket, Point } from '@livebench/catalog';
import {
  type CircuitDocument,
  endpointPosition,
  faceSize,
  type Lead,
  type LeadTarget,
  type Part,
  type PartId,
  tidyJunctions,
} from '@livebench/document';
import { claimTarget, targetOnWire } from './edits.ts';
import { boxContains, nearestOnPath, partBox, placedTerminals, wirePath } from './geometry.ts';

/** How far a tip hangs below its instrument while it is not in use, in grid units. */
const HANG = 3.4;
const SPACING = 1.7;

/** A cable of an instrument as it lies on the bench. */
export interface PlacedLead {
  part: PartId;
  terminal: string;
  kind: NonNullable<FaceSocket['lead']>;
  color: string;
  /** Where the cable begins: the socket, or the probe that a ground clip belongs to. */
  from: Point;
  /** Direction from the tip into its handle, of length 1. */
  tail: Point;
  tip: Point;
  /** Hanging at the instrument, not in use. */
  parked: boolean;
  touching: boolean;
}

/** Length of the handle, from the tip to where the cable enters it. */
export const HANDLE: Record<PlacedLead['kind'], number> = { probe: 3, clip: 1.5, plug: 1.5 };

export function placedLeads(
  document: CircuitDocument,
  catalog: Catalog,
  part: Part,
  /** A tip that is being moved right now. */
  held?: { terminal: string; at: Point } | null,
): PlacedLead[] {
  const face = catalog.get(part.type)?.face;
  if (!face) return [];
  const { width, height } = faceSize(part, face);
  const cables = Object.entries(face.sockets)
    .flatMap(([terminal, { at, lead, color }]) =>
      lead ? [{ terminal, at, kind: lead, color: color ?? 'var(--ink-2)' }] : [],
    )
    .sort((a, b) => a.at.x - b.at.x || rank(a.kind) - rank(b.kind));

  const placed: (PlacedLead & { socket: Point })[] = [];
  let nextPark = Number.NEGATIVE_INFINITY;
  for (const { terminal, at, kind, color } of cables) {
    const socket = { x: part.at.x + at.x * width, y: part.at.y + at.y * height };
    const park = { x: Math.max(socket.x, nextPark), y: part.at.y + height + HANG };
    nextPark = park.x + SPACING;
    const lead = part.leads?.[terminal];
    const isHeld = held?.terminal === terminal;
    const resting = lead && leadPosition(document, catalog, lead);
    const tip = isHeld ? held.at : (resting ?? park);
    const parked = !isHeld && !lead;
    const probe =
      kind === 'clip' &&
      placed.find((other) => other.kind === 'probe' && samePlace(other.socket, socket));
    // The clip's short wire leaves the probe's handle near its cable.
    const from = probe ? along(probe.tip, probe.tail, HANDLE.probe * 0.72) : socket;
    placed.push({
      part: part.id,
      terminal,
      kind,
      color,
      from,
      tail: parked ? { x: 0, y: -1 } : tailOf(tip, from),
      tip,
      parked,
      touching: lead?.on !== undefined,
      socket,
    });
  }
  return placed;
}

const rank = (kind: PlacedLead['kind']) => (kind === 'probe' ? 0 : 1);

const samePlace = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y) < 0.01;

export const along = (from: Point, direction: Point, length: number): Point => ({
  x: from.x + direction.x * length,
  y: from.y + direction.y * length,
});

/** Diagonal, so that the handle never covers the wire it touches, and towards the cable. */
const tailOf = (tip: Point, from: Point): Point => ({
  x: (from.x < tip.x ? -1 : 1) * Math.SQRT1_2,
  y: (from.y <= tip.y ? -1 : 1) * Math.SQRT1_2,
});

/** Where a tip is, following what it touches. */
function leadPosition(document: CircuitDocument, catalog: Catalog, { at, on }: Lead): Point {
  if (!on) return at;
  if (!('wire' in on)) return endpointPosition(document, catalog, on) ?? at;
  const wire = document.wires[on.wire];
  const path = wire && wirePath(document, catalog, wire);
  return (path && nearestOnPath(path, at)?.at) ?? at;
}

export interface Contact {
  on: LeadTarget;
  at: Point;
}

/** What a tip held at this position touches. */
export function contactAt(
  document: CircuitDocument,
  catalog: Catalog,
  at: Point,
  reach: number,
  ignore?: { part: PartId; terminal: string },
): Contact | undefined {
  let best: (Contact & { distance: number }) | undefined;
  const offer = (on: LeadTarget, point: Point, limit = reach) => {
    const distance = Math.hypot(point.x - at.x, point.y - at.y);
    if (distance <= limit && distance < (best?.distance ?? Number.POSITIVE_INFINITY)) {
      best = { on, at: point, distance };
    }
  };
  for (const part of Object.values(document.parts).reverse()) {
    const definition = catalog.get(part.type);
    if (!definition) continue;
    if (!definition.face) {
      for (const terminal of placedTerminals(part, definition)) offer(terminal.end, terminal.at);
      continue;
    }
    if (!boxContains(partBox(part, definition), at)) continue;
    for (const terminal of Object.keys(definition.face.sockets)) {
      if (part.id === ignore?.part && terminal === ignore.terminal) continue;
      const end = { part: part.id, terminal };
      const socket = endpointPosition(document, catalog, end);
      if (socket) offer(end, socket, Math.max(reach, 1));
    }
    // Whatever lies behind the instrument cannot be reached.
    return best;
  }
  for (const junction of Object.values(document.junctions)) {
    offer({ junction: junction.id }, junction.at);
  }
  if (best) return best;
  for (const wire of Object.values(document.wires)) {
    const path = wirePath(document, catalog, wire);
    const found = path && nearestOnPath(path, at);
    if (found) offer({ wire: wire.id }, found.at);
  }
  return best;
}

/** Puts a tip down. A clip carries current, so on the middle of a wire it gets a junction. */
export function putLead(
  draft: CircuitDocument,
  catalog: Catalog,
  { part: partId, terminal }: { part: PartId; terminal: string },
  at: Point,
  contact: Contact | undefined,
): void {
  const part = draft.parts[partId];
  if (!part) return;
  let on = contact?.on;
  const kind = catalog.get(part.type)?.face?.sockets[terminal]?.lead;
  if (on && 'wire' in on && kind !== 'probe') {
    const target = targetOnWire(draft, catalog, on.wire, at);
    on = (target && claimTarget(draft, target)) ?? on;
  }
  part.leads = { ...part.leads, [terminal]: { at: { ...at }, ...(on && { on: { ...on } }) } };
  tidyJunctions(draft);
}

/** Takes the tip back to the instrument. */
export function parkLead(
  draft: CircuitDocument,
  { part: partId, terminal }: { part: PartId; terminal: string },
): void {
  const part = draft.parts[partId];
  if (!part?.leads) return;
  delete part.leads[terminal];
  tidyJunctions(draft);
}
