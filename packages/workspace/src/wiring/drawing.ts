import type { Catalog, Point } from '@livebench/catalog';
import {
  type CircuitDocument,
  type Endpoint,
  type Lead,
  placedLeads,
  sameEndpoint,
  tidyJunctions,
  type Wire,
} from '@livebench/document';
import { connect, targetAt, type WireTarget } from './edits.ts';
import {
  endpointId,
  nearestOnPath,
  type PathHit,
  samePoint,
  simplifyPath,
  wirePath,
  withoutLoops,
} from './geometry.ts';
import type { Router } from './routing.ts';
import { clipToNearest, wiresOf } from './sharing.ts';

/** Grid units beside the wire in the hand that still count as going back along it. */
const BACK_REACH = 1;

/** A wire that is being drawn. */
export interface WireInHand {
  from: WireTarget;
  /** The part of the path that is fixed: every corner so far, up to the last click. */
  corners: Point[];
  /** Whether the user chose a corner. Such a wire keeps its shape when its parts move. */
  shaped: boolean;
  /** The direction in which the hand set out from the last fixed point. */
  heading?: Point | undefined;
  /** The wire with a loose end that is drawn on. The new one takes its place. */
  replaces?: string | undefined;
}

/** Takes a wire into the hand. One that ends in the open is drawn on from there. */
export function takeWire(
  document: CircuitDocument,
  catalog: Catalog,
  from: WireTarget,
): WireInHand {
  const loose = from.kind === 'end' && 'junction' in from.end ? from.end : undefined;
  const wires = loose
    ? Object.values(document.wires).filter(
        (wire) => sameEndpoint(wire.from, loose) || sameEndpoint(wire.to, loose),
      )
    : [];
  const [wire] = wires;
  const path = wires.length === 1 && wire && wirePath(document, catalog, wire);
  if (!path || !loose) return { from, corners: [], shaped: false };
  const isLast = sameEndpoint(wire.to, loose);
  if (!isLast) path.reverse();
  return {
    from: { kind: 'end', end: isLast ? wire.from : wire.to, at: path[0] as Point },
    corners: path.slice(1),
    shaped: wire.shaped ?? false,
    replaces: wire.id,
  };
}

/** Whether this is the wire that is being drawn on, or its loose end. */
export function isOwnWire(
  document: CircuitDocument | null,
  { replaces }: WireInHand,
  target: WireTarget,
): boolean {
  if (replaces === undefined) return false;
  if (target.kind === 'wire') return target.wire === replaces;
  const wire = document?.wires[replaces];
  const ends = wire ? [wire.from, wire.to] : [];
  return 'junction' in target.end && ends.some((end) => isSameEnd(end, target.end));
}

/** Where the hand is before it moves on. */
export const lastPoint = ({ from, corners }: WireInHand): Point => corners.at(-1) ?? from.at;

/** Notes the way the hand sets out, so that the first corner does not flip to and fro later. */
export function withHeading(hand: WireInHand, to: Point): WireInHand {
  const last = lastPoint(hand);
  const x = to.x - last.x;
  const y = to.y - last.y;
  const isNear = Math.max(Math.abs(x), Math.abs(y)) <= 1;
  if (Math.abs(x) === Math.abs(y) || (hand.heading && !isNear)) return hand;
  const heading = Math.abs(x) > Math.abs(y) ? { x: Math.sign(x), y: 0 } : { x: 0, y: Math.sign(y) };
  return { ...hand, heading };
}

/**
 * Whether two places are on one and the same wire. Joining them would only lay a second wire
 * beside the first.
 */
export function areOnOneWire(document: CircuitDocument, a: WireTarget, b: WireTarget): boolean {
  const wiresAt = (target: WireTarget): string[] => {
    if (target.kind === 'wire') return [target.wire];
    const id = endpointId(target.end);
    return Object.values(document.wires).flatMap((wire: Wire) =>
      endpointId(wire.from) === id || endpointId(wire.to) === id ? [wire.id] : [],
    );
  };
  if (a.kind === 'end' && b.kind === 'end') return isSameEnd(a.end, b.end);
  const others = new Set(wiresAt(b));
  return wiresAt(a).some((id) => others.has(id));
}

const isSameEnd = (a: Endpoint, b: Endpoint): boolean => endpointId(a) === endpointId(b);

/**
 * The whole path of the wire in the hand if it went on to this place. Going back along the wire
 * takes it back, and it never crosses itself.
 */
export function drawWire(
  hand: WireInHand,
  to: WireTarget | Point,
  /** Leave it out for wires that go straight from corner to corner. */
  router: Router | undefined,
): Point[] {
  const goal = 'kind' in to ? to.at : to;
  const fixed = simplifyPath([hand.from.at, ...hand.corners]);
  const back = fixed.length > 1 ? nearestOnPath(fixed, goal) : undefined;
  const isBack = back !== undefined && isGoingBack(fixed, back);
  if (back && back.distance < 1e-9) return cutAt(fixed, back);
  if (!router) return simplifyPath([...(isBack ? cutAt(fixed, back) : fixed), goal]);
  // Next to an earlier piece, the wire turns off there and does not run beside itself.
  const kept = isBack && isOnGrid(back.at) ? cutAt(fixed, back) : fixed;
  const last = kept.at(-1) as Point;
  const endOf = (target: WireTarget) =>
    (target.kind === 'end' && router.end(target.end)) || { at: target.at };
  const start = kept.length === 1 ? endOf(hand.from) : { at: last };
  const end = 'kind' in to ? endOf(to) : { at: to };
  const heading = kept === fixed ? hand.heading : undefined;
  const ends = [hand.from, ...('kind' in to ? [to] : [])];
  const corners = router.route({ ...start, prefers: heading }, end, kept, router.wayOf(ends));
  return withoutLoops([...kept, ...corners, goal]);
}

const isOnGrid = ({ x, y }: Point): boolean => Number.isInteger(x) && Number.isInteger(y);

/** Whether the hand is beside the wire, and not just near the end that it holds. */
function isGoingBack(path: readonly Point[], { distance, segment, at }: PathHit): boolean {
  if (distance > BACK_REACH) return false;
  let along = 0;
  for (let index = segment; index + 1 < path.length; index += 1) {
    const a = index === segment ? at : (path[index] as Point);
    const b = path[index + 1] as Point;
    along += Math.hypot(b.x - a.x, b.y - a.y);
  }
  return along >= 2;
}

function cutAt(path: readonly Point[], { segment, at }: PathHit): Point[] {
  const kept = path.slice(0, segment + 1);
  return samePoint(kept.at(-1) as Point, at) ? kept : [...kept, at];
}

/**
 * Puts the drawn wire into the circuit. The one that it was drawn on from goes, but joints are only
 * tidied at the end, because the new wire may begin at a joint that nothing else branches from.
 */
export function finishDrawing(
  draft: CircuitDocument,
  catalog: Catalog,
  { from, replaces }: Pick<WireInHand, 'from' | 'replaces'>,
  to: WireTarget,
  corners: readonly Point[],
  style: { shaped?: boolean; direct?: boolean } = {},
): void {
  const old = replaces === undefined ? undefined : draft.wires[replaces];
  if (!old) {
    connect(draft, catalog, from, to, corners, style);
    return;
  }
  // Leads on the old wire, or on its loose end, go on touching the new one.
  const ends = [old.from, old.to].flatMap((end) => ('junction' in end ? [end.junction] : []));
  const touching = placedLeads(draft).filter(
    ({ lead: { on } }) =>
      on && ('wire' in on ? on.wire === old.id : 'junction' in on && ends.includes(on.junction)),
  );
  delete draft.wires[old.id];
  const direct = style.direct || old.direct;
  connect(draft, catalog, from, to, corners, { ...style, ...(direct && { direct }) });
  for (const { lead } of touching) followWire(draft, catalog, lead, from);
}

/** Puts a lead whose wire was replaced back on the nearest place of the same connection. */
function followWire(draft: CircuitDocument, catalog: Catalog, lead: Lead, from: WireTarget): void {
  const { on } = lead;
  if (!on || 'part' in on) return;
  const isThere = Object.values(draft.wires).some((wire) =>
    'wire' in on ? wire.id === on.wire : [wire.from, wire.to].some((end) => sameEndpoint(end, on)),
  );
  if (isThere) return;
  const stays = from.kind === 'end' && 'part' in from.end;
  const start = stays ? from : targetAt(draft, catalog, from.at);
  const end = start && (start.kind === 'end' ? start.end : draft.wires[start.wire]?.from);
  clipToNearest(draft, catalog, lead, end ? wiresOf(draft, end) : new Set());
}

/** Removes a wire together with its loose end. */
export function dropWire(draft: CircuitDocument, id: string): void {
  delete draft.wires[id];
  tidyJunctions(draft);
}
