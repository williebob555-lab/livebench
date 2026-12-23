import { type Catalog, KNOB, type PartControl, type Point } from '@livebench/catalog';
import { type CircuitDocument, type Endpoint, partToBench } from '@livebench/document';
import {
  type Box,
  boxContains,
  controlsOf,
  nearestOnPath,
  noteBox,
  partBox,
  placedTerminals,
  simplifyPath,
  symbolOf,
  wirePath,
} from './wiring/geometry.ts';

/** Beside a board, to move it by. Dragging from any of its holes draws a wire. */
export const gripOf = (board: Box): Box => ({
  x: board.x - 1.1,
  y: board.y + board.height / 2 - 1.5,
  width: 1.1,
  height: 3,
});

/** Holes are one step apart, so that leaves a little of the board to take hold of. */
const HOLE_REACH = 0.46;

/** What the pointer is on. */
export type Hit =
  | { kind: 'terminal'; end: Extract<Endpoint, { part: string }>; at: Point }
  | { kind: 'junction'; id: string; at: Point }
  | { kind: 'control'; id: string; control: PartControl }
  | { kind: 'part'; id: string }
  /** The red mark of a part that has failed. Found by the view that draws it. */
  | { kind: 'broken'; id: string }
  | { kind: 'wire'; id: string; at: Point }
  | { kind: 'note'; id: string }
  /** The tip of an instrument's cable. Found by the layer that draws it. */
  | { kind: 'lead'; id: string; terminal: string };

/** Finds the topmost thing at a bench position. `reach` is a comfortable distance in grid units. */
export function hitTest(
  document: CircuitDocument,
  catalog: Catalog,
  at: Point,
  reach: number,
): Hit | undefined {
  const nearest: { hit?: Hit; distance: number } = { distance: Number.POSITIVE_INFINITY };
  const offer = (hit: Hit, distance: number, limit: number) => {
    if (distance > limit || distance >= nearest.distance) return;
    nearest.hit = hit;
    nearest.distance = distance;
  };
  const all = Object.values(document.parts).reverse();
  const boards = all.filter((part) => catalog.get(part.type)?.board);
  const parts = all.filter((part) => !boards.includes(part));
  for (const part of parts) {
    const definition = catalog.get(part.type);
    if (!definition) continue;
    for (const terminal of placedTerminals(part, definition)) {
      const distance = Math.hypot(terminal.at.x - at.x, terminal.at.y - at.y);
      offer({ kind: 'terminal', end: terminal.end, at: terminal.at }, distance, reach);
    }
  }
  if (nearest.hit) return nearest.hit;
  for (const junction of Object.values(document.junctions)) {
    const distance = Math.hypot(junction.at.x - at.x, junction.at.y - at.y);
    offer({ kind: 'junction', id: junction.id, at: junction.at }, distance, reach);
  }
  if (nearest.hit) return nearest.hit;

  for (const part of parts) {
    const definition = catalog.get(part.type);
    if (!definition || !boxContains(partBox(part, definition), at, 0.2)) continue;
    const control = controlsOf(part, definition).find((candidate) =>
      isOnControl(candidate, part, definition, at, reach),
    );
    if (control) return { kind: 'control', id: part.id, control };
    return { kind: 'part', id: part.id };
  }
  for (const wire of Object.values(document.wires)) {
    const path = wirePath(document, catalog, wire);
    const found = path && nearestOnPath(simplifyPath(path), at);
    if (found) offer({ kind: 'wire', id: wire.id, at: found.at }, found.distance, reach);
  }
  const wire = nearest.distance;
  for (const board of boards) {
    const definition = catalog.get(board.type);
    if (!definition) continue;
    const box = partBox(board, definition);
    if (!nearest.hit && boxContains(gripOf(box), at)) return { kind: 'part', id: board.id };
    if (!boxContains(box, at)) continue;
    const control = controlsOf(board, definition).find((candidate) =>
      isOnControl(candidate, board, definition, at, reach),
    );
    if (control && !nearest.hit) return { kind: 'control', id: board.id, control };
    for (const { end, at: hole } of placedTerminals(board, definition)) {
      const distance = Math.hypot(hole.x - at.x, hole.y - at.y);
      // Near its middle a hole wins, and between holes the wire that lies there.
      if (distance > (wire < 0.25 ? 0.25 : HOLE_REACH)) continue;
      return { kind: 'terminal', end, at: hole };
    }
    return nearest.hit ?? { kind: 'part', id: board.id };
  }
  if (nearest.hit) return nearest.hit;
  for (const note of Object.values(document.notes)) {
    if (boxContains(noteBox(note), at)) return { kind: 'note', id: note.id };
  }
  return undefined;
}

type PlacedPart = CircuitDocument['parts'][string];
type Definition = NonNullable<ReturnType<Catalog['get']>>;

function isOnControl(
  control: PartControl,
  part: PlacedPart,
  definition: Definition,
  at: Point,
  reach: number,
): boolean {
  if (control.kind === 'turn') {
    const middle = partToBench(part, control.at);
    if (Math.hypot(middle.x - at.x, middle.y - at.y) <= control.radius + 0.1) return true;
  }
  if (control.kind === 'slide' || control.kind === 'turn') {
    const handle = handlePosition(part, definition);
    return (
      handle !== undefined && Math.hypot(handle.x - at.x, handle.y - at.y) <= Math.max(0.55, reach)
    );
  }
  const area = control.area ?? symbolOf(definition, part).bounds;
  const a = partToBench(part, area);
  const b = partToBench(part, { x: area.x + area.width, y: area.y + area.height });
  if (!control.area) return Math.hypot((a.x + b.x) / 2 - at.x, (a.y + b.y) / 2 - at.y) <= 1.1;
  const isBetween = (value: number, from: number, to: number) =>
    value >= Math.min(from, to) && value <= Math.max(from, to);
  return isBetween(at.x, a.x, b.x) && isBetween(at.y, a.y, b.y);
}

type Handle = Extract<PartControl, { kind: 'slide' | 'turn' }>;

/** The control of a part that is dragged, and the span of the parameter it sets. */
function handleOf(part: PlacedPart, definition: Definition) {
  const control = controlsOf(part, definition).find(
    (candidate): candidate is Handle => candidate.kind === 'slide' || candidate.kind === 'turn',
  );
  if (!control) return undefined;
  const param = definition.params.find(({ id }) => id === control.param);
  if (param?.kind !== 'number') return undefined;
  const [low, high] = param.range ?? [param.min, param.max];
  const value = Number(part.params[control.param] ?? param.default);
  return { control, low, high, t: (value - low) / (high - low) };
}

/** Where the movable part of a control is now, on the bench. */
export function handlePosition(part: PlacedPart, definition: Definition): Point | undefined {
  const handle = handleOf(part, definition);
  if (!handle) return undefined;
  const { control, t } = handle;
  if (control.kind === 'turn') {
    const angle = ((KNOB.from + KNOB.sweep * t) * Math.PI) / 180;
    return partToBench(part, {
      x: control.at.x + control.radius * Math.cos(angle),
      y: control.at.y + control.radius * Math.sin(angle),
    });
  }
  return partToBench(part, {
    x: control.from.x + (control.to.x - control.from.x) * t,
    y: control.from.y + (control.to.y - control.from.y) * t,
  });
}

/**
 * For a knob that is taken at `start`: where the end of its pointer would be with the mouse at `to`.
 * So it turns from where it is, wherever it was taken.
 */
export function turnedFrom(
  part: PlacedPart,
  definition: Definition,
  start: Point,
): (to: Point) => Point {
  const control = handleOf(part, definition)?.control;
  const tip = handlePosition(part, definition);
  if (control?.kind !== 'turn' || !tip) return (to) => to;
  const middle = partToBench(part, control.at);
  const angleOf = ({ x, y }: Point) => Math.atan2(y - middle.y, x - middle.x);
  const by = angleOf(tip) - angleOf(start);
  return (to) => {
    const x = to.x - middle.x;
    const y = to.y - middle.y;
    return {
      x: middle.x + x * Math.cos(by) - y * Math.sin(by),
      y: middle.y + x * Math.sin(by) + y * Math.cos(by),
    };
  };
}

/** How far along the line from a to b a point is, from 0 to 1 between them. */
function along(at: Point, a: Point, b: Point): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  return ((at.x - a.x) * dx + (at.y - a.y) * dy) / (dx * dx + dy * dy);
}

/** The parameter value for a handle dragged to a bench position, from where the part has it now. */
export function handleValue(
  part: PlacedPart,
  definition: Definition,
  to: Point,
): number | undefined {
  const handle = handleOf(part, definition);
  if (!handle) return undefined;
  const { control, low, high } = handle;
  let t: number;
  if (control.kind === 'turn') {
    const middle = partToBench(part, control.at);
    const { x, y } = control.at;
    const right = along(to, middle, partToBench(part, { x: x + 1, y }));
    const down = along(to, middle, partToBench(part, { x, y: y + 1 }));
    if (Math.hypot(right, down) < 0.1) return undefined;
    const angle = (Math.atan2(down, right) * 180) / Math.PI - KNOB.from;
    // Past an end the knob stays there, and does not jump to the other one.
    t = handle.t + (((angle / KNOB.sweep - handle.t + 1.8) % 1.2) - 0.6);
  } else {
    t = along(to, partToBench(part, control.from), partToBench(part, control.to));
  }
  const value = low + (high - low) * Math.min(1, Math.max(0, t));
  return Number(value.toPrecision(3));
}
