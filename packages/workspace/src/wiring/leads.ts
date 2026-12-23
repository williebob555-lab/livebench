import {
  type Catalog,
  effectiveParams,
  type FaceSocket,
  faceOf,
  type Point,
} from '@livebench/catalog';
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
import {
  type Box,
  boxContains,
  nearestOnPath,
  partBox,
  placedTerminals,
  wirePath,
} from './geometry.ts';
import { placeLabels } from './label-places.ts';

/** How far a tip hangs below its instrument while it is not in use, in grid units. */
const HANG = 5;
const SPACING = 1.5;

/** A cable of an instrument as it lies on the bench. */
export interface PlacedLead {
  part: PartId;
  terminal: string;
  kind: NonNullable<FaceSocket['lead']>;
  color: string;
  connector: NonNullable<FaceSocket['connector']>;
  /** The position of the slide switch on the probe, if it has one. */
  tenfold: boolean | undefined;
  /** Where the cable begins: the socket, or the probe that a ground clip belongs to. */
  from: Point;
  /** Direction from the tip into its handle, of length 1. */
  tail: Point;
  tip: Point;
  /** Hanging at the instrument, not in use. */
  parked: boolean;
  touching: boolean;
  /** Leaves the handle of a probe instead of a socket. */
  onProbe: boolean;
  /** The part that the tip rests on. A held tip stays with the pointer instead. */
  on?: PartId | undefined;
}

/** Length of the handle, from the tip to where the cable enters it. */
export const HANDLE: Record<PlacedLead['kind'], number> = { probe: 4.2, clip: 2, plug: 2 };

export function placedLeads(
  document: CircuitDocument,
  catalog: Catalog,
  part: Part,
  /** A tip that is being moved right now. */
  held?: { terminal: string; at: Point; tail?: Point | undefined } | null,
): PlacedLead[] {
  const definition = catalog.get(part.type);
  const face = definition && faceOf(definition, part.model);
  if (!face) return [];
  const { width, height } = faceSize(part, face);
  const cables = Object.entries(face.sockets)
    .flatMap(([terminal, { at, lead, color = '#59616b', connector = 'banana', switch: param }]) =>
      lead ? [{ terminal, at, kind: lead, color, connector, param }] : [],
    )
    .sort((a, b) => a.at.x - b.at.x || rank(a.kind) - rank(b.kind));

  const values = effectiveParams(definition, part);
  const obstacles = roomFor(document, catalog);
  const placed: (PlacedLead & { socket: Point })[] = [];
  let nextPark = Number.NEGATIVE_INFINITY;
  for (const { terminal, at, kind, color, connector, param } of cables) {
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
      connector,
      tenfold: param === undefined ? undefined : String(values[param]) === '10',
      from,
      tail: parked
        ? { x: 0, y: -1 }
        : freeDirection(
            tip,
            from,
            HANDLE[kind],
            [...obstacles, ...placed.map(handleOf)],
            isHeld ? held.tail : undefined,
          ),
      tip,
      parked,
      touching: lead?.on !== undefined,
      onProbe: Boolean(probe),
      on: !isHeld && lead?.on && 'part' in lead.on ? lead.on.part : undefined,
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

/** Something a handle should not lie across, as boxes, with how much it matters. */
interface Obstacle {
  box: Box;
  weight: number;
}

/** Documents never change, they are replaced. */
const rooms = new WeakMap<CircuitDocument, Obstacle[]>();

/** Parts, the text beside them, and wires. */
function roomFor(document: CircuitDocument, catalog: Catalog): Obstacle[] {
  const known = rooms.get(document);
  if (known) return known;
  const obstacles: Obstacle[] = [];
  const labels = placeLabels(document, catalog);
  for (const part of Object.values(document.parts)) {
    const definition = catalog.get(part.type);
    if (!definition || definition.face) continue;
    obstacles.push({ box: partBox(part, definition), weight: 3 });
    for (const label of labels.get(part.id)?.boxes ?? []) {
      obstacles.push({ box: label, weight: 2 });
    }
  }
  for (const wire of Object.values(document.wires)) {
    const path = wirePath(document, catalog, wire) ?? [];
    for (let index = 0; index + 1 < path.length; index += 1) {
      const a = path[index] as Point;
      const b = path[index + 1] as Point;
      obstacles.push({ box: grown(boxOf(a, b), 0.15), weight: 1 });
    }
  }
  rooms.set(document, obstacles);
  return obstacles;
}

const handleOf = (lead: PlacedLead): Obstacle => ({
  box: grown(boxOf(lead.tip, along(lead.tip, lead.tail, HANDLE[lead.kind])), 0.2),
  weight: 2,
});

const boxOf = (a: Point, b: Point): Box => ({
  x: Math.min(a.x, b.x),
  y: Math.min(a.y, b.y),
  width: Math.abs(a.x - b.x),
  height: Math.abs(a.y - b.y),
});

const grown = (box: Box, by: number): Box => ({
  x: box.x - by,
  y: box.y - by,
  width: box.width + 2 * by,
  height: box.height + 2 * by,
});

/**
 * The direction in which a handle covers least of the circuit, preferably towards its cable. In the
 * hand it is turned only for a good reason, or it would twitch with every part that it passes.
 */
function freeDirection(
  tip: Point,
  from: Point,
  length: number,
  obstacles: Obstacle[],
  before?: Point,
): Point {
  const near = obstacles.filter(({ box }) => boxContains(box, tip, length + 1));
  const source = Math.atan2(from.y - tip.y, from.x - tip.x);
  let best = { x: 0, y: -1 };
  let least = Number.POSITIVE_INFINITY;
  for (let step = 0; step < 16; step += 1) {
    const angle = (step * Math.PI) / 8;
    const direction = { x: Math.cos(angle), y: Math.sin(angle) };
    let cost = 0.9 * (1 - Math.cos(angle - source));
    if (before) cost += 5 * (1 - (direction.x * before.x + direction.y * before.y));
    // The tip itself has to touch, so only the rest counts.
    for (let reach = 0.8; reach <= length + 0.8; reach += 0.4) {
      const at = along(tip, direction, reach);
      for (const { box, weight } of near) if (boxContains(box, at, 0.25)) cost += weight;
    }
    if (cost < least - 1e-6) {
      least = cost;
      best = direction;
    }
  }
  return best;
}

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
    const face = faceOf(definition, part.model);
    if (!face) {
      for (const terminal of placedTerminals(part, definition)) offer(terminal.end, terminal.at);
      continue;
    }
    if (!boxContains(partBox(part, definition), at)) continue;
    for (const terminal of Object.keys(face.sockets)) {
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
  const definition = catalog.get(part.type);
  const kind = definition && faceOf(definition, part.model)?.sockets[terminal]?.lead;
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
