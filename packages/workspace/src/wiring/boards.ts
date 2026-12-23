import type { Catalog, Point } from '@livebench/catalog';
import {
  type CircuitDocument,
  type Endpoint,
  newId,
  type Part,
  packageOf,
  partToBench,
} from '@livebench/document';
import { boxContains, partBox, placedTerminals, pointKey } from './geometry.ts';

// Breadboards. A part lies on a board if its origin does. Each of its pins that is exactly over a
// hole is plugged in, which the document holds as a wire of no length between the two.

export const isBoard = (catalog: Catalog, part: Part | undefined): boolean =>
  part !== undefined && catalog.get(part.type)?.board !== undefined;

const boardsOf = (document: CircuitDocument, catalog: Catalog): Part[] =>
  Object.values(document.parts).filter((part) => isBoard(catalog, part));

const partOf = (end: Endpoint): string | undefined => ('part' in end ? end.part : undefined);

/** The parts that are plugged into boards among these items. They move with their board. */
export function riders(
  document: CircuitDocument,
  catalog: Catalog,
  ids: ReadonlySet<string>,
): Set<string> {
  const boards = new Set([...ids].filter((id) => isBoard(catalog, document.parts[id])));
  const found = new Set<string>();
  if (boards.size === 0) return found;
  for (const wire of Object.values(document.wires)) {
    if (!wire.plugged) continue;
    const from = partOf(wire.from);
    const to = partOf(wire.to);
    if (from && to && boards.has(to)) found.add(from);
  }
  return found;
}

/** Takes parts out of their holes. Wires that were drawn stay. */
export function unplug(draft: CircuitDocument, ids: ReadonlySet<string>): void {
  for (const wire of Object.values(draft.wires)) {
    if (wire.plugged && ids.has(partOf(wire.from) ?? '')) delete draft.wires[wire.id];
  }
}

/** Shows a part as its real package while it lies on a board, and as a symbol elsewhere. */
export function fitToBoard(
  draft: CircuitDocument,
  catalog: Catalog,
  part: Part,
  boards = boardsOf(draft, catalog),
): void {
  const definition = catalog.get(part.type);
  if (!definition || definition.board || definition.face) return;
  const lies = boards.some((board) => {
    const its = catalog.get(board.type);
    return its !== undefined && boxContains(partBox(board, its), part.at);
  });
  if (!lies) {
    delete part.onBoard;
    return;
  }
  part.onBoard = true;
  // A real package has no mirror image.
  if (packageOf(part, definition)) part.mirrored = false;
}

/** Plugs parts into the holes they are over. If a board is among them, all parts are looked at. */
export function plugIn(draft: CircuitDocument, catalog: Catalog, ids: ReadonlySet<string>): void {
  const boards = boardsOf(draft, catalog);
  const chosen = new Set(
    boards.some((board) => ids.has(board.id)) ? Object.keys(draft.parts) : ids,
  );
  unplug(draft, chosen);
  const holes = new Map<string, Endpoint>();
  for (const board of boards) {
    const definition = catalog.get(board.type);
    if (!definition) continue;
    for (const { at, end } of placedTerminals(board, definition)) holes.set(pointKey(at), end);
  }
  for (const id of chosen) {
    const part = draft.parts[id];
    const definition = part && catalog.get(part.type);
    if (!part || !definition || definition.board) continue;
    fitToBoard(draft, catalog, part, boards);
    if (holes.size === 0) continue;
    for (const { at, end } of placedTerminals(part, definition)) {
      const hole = holes.get(pointKey(at));
      if (!hole) continue;
      // Not with addWire: a wire that was drawn between the two stays what it is, or it would be
      // gone when the part is pulled out.
      const wire = { id: newId(), from: end, to: { ...hole }, via: [], plugged: true as const };
      draft.wires[wire.id] = wire;
    }
  }
}

/** Rows of holes from the middle of a board to the edge of its halves. */
const HALF = 6;
/** Steps that a part goes to the side so that all of its legs are in holes. */
const NUDGES = [-2, -1, 0, 1, 2]
  .flatMap((x) => [-2, -1, 0, 1, 2].map((y) => ({ x, y })))
  .sort((a, b) => Math.hypot(a.x, a.y) - Math.hypot(b.x, b.y));

/**
 * How far a part on a board has to move to fit into its holes. A chip goes across the groove,
 * because anywhere else its legs would hang over the groove or be joined with each other. Other
 * parts that have only some of their legs in holes go to where all of them are. No way at all is no
 * movement.
 */
export function towardsHoles(draft: CircuitDocument, catalog: Catalog, id: string): Point {
  const stay = { x: 0, y: 0 };
  const part = draft.parts[id];
  const definition = part && catalog.get(part.type);
  if (!part || !definition || definition.board || definition.face) return stay;
  fitToBoard(draft, catalog, part);
  const chipLegs = packageOf(part, definition)?.legs?.map((leg) => partToBench(part, leg)) ?? [];
  const isChip = chipLegs.length > 0;
  const legs = isChip ? chipLegs : placedTerminals(part, definition).map(({ at }) => at);
  const board = boardsOf(draft, catalog).find((other) => {
    const its = catalog.get(other.type);
    return its !== undefined && boxContains(partBox(other, its), part.at);
  });
  const its = board && catalog.get(board.type);
  if (legs.length === 0 || !board || !its?.board) return stay;
  const strips = new Map(
    its.board.holes.map(({ at, strip }) => [pointKey(partToBench(board, at)), strip]),
  );
  const under = ({ x, y }: Point) =>
    legs.map((leg) => strips.get(pointKey({ x: leg.x + x, y: leg.y + y })));
  const fits = (by: Point) => !under(by).includes(undefined);
  const isApart = (by: Point) => new Set(under(by)).size === legs.length;
  if (!isChip) {
    const isBeside = under(stay).every((strip) => strip === undefined);
    if (isBeside || fits(stay)) return stay;
    return NUDGES.find((by) => fits(by) && isApart(by)) ?? NUDGES.find(fits) ?? stay;
  }
  const isUpright = board.rotation % 180 === 0;
  for (let distance = 0; distance <= HALF; distance += 1) {
    for (const step of distance === 0 ? [0] : [-distance, distance]) {
      const by = isUpright ? { x: 0, y: step } : { x: step, y: 0 };
      if (fits(by) && isApart(by)) return by;
    }
  }
  return stay;
}

/** Which strip of a board a hole belongs to, with all holes of it. */
export function stripAt(
  document: CircuitDocument,
  catalog: Catalog,
  end: Endpoint,
): { board: Part; strip: number } | undefined {
  if ('junction' in end) return undefined;
  const board = document.parts[end.part];
  const hole = board && catalog.get(board.type)?.board?.holes.find(({ id }) => id === end.terminal);
  return board && hole && { board, strip: hole.strip };
}

/** The strips these parts are plugged into. */
export function stripsOf(
  document: CircuitDocument,
  catalog: Catalog,
  ids: ReadonlySet<string>,
): { board: Part; strip: number }[] {
  return Object.values(document.wires).flatMap((wire) => {
    if (!wire.plugged || !ids.has(partOf(wire.from) ?? '')) return [];
    const found = stripAt(document, catalog, wire.to);
    return found ? [found] : [];
  });
}

/** Parts with two pins in one strip, which joins those pins. Hardly ever meant that way. */
export function bridgedParts(document: CircuitDocument, catalog: Catalog): Part[] {
  const seen = new Map<string, Set<string>>();
  const bridged = new Set<Part>();
  for (const wire of Object.values(document.wires)) {
    const id = wire.plugged && partOf(wire.from);
    const part = id ? document.parts[id] : undefined;
    const found = part && stripAt(document, catalog, wire.to);
    if (!part || !found) continue;
    const strips = seen.get(part.id) ?? new Set();
    const key = `${found.board.id}/${found.strip}`;
    if (strips.has(key)) bridged.add(part);
    seen.set(part.id, strips.add(key));
  }
  return [...bridged];
}
