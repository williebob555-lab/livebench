import type { Catalog } from '@livebench/catalog';
import { addPart, type CircuitDocument, type Endpoint } from '@livebench/document';
import type { Assembly } from '@livebench/module';
import { drawWire, finishDrawing } from './drawing.ts';
import { freeSpot, removeAndSettle, type WireTarget } from './edits.ts';
import { boxesOverlap, partBox } from './geometry.ts';
import { Router } from './routing.ts';

/** Gives a part a name that says what it is, unless another part has it. */
export function nameIfFree(draft: CircuitDocument, id: string, name: string | undefined): void {
  const part = draft.parts[id];
  if (!part || !name) return;
  if (!Object.values(draft.parts).some((other) => other.name === name)) part.name = name;
}

/**
 * Takes out what is in the way, puts parts where they are wanted, or beside that, and lays tidy
 * wires between them.
 */
export function buildAssembly(
  draft: CircuitDocument,
  catalog: Catalog,
  { parts, wires, remove = [] }: Assembly,
  rightAngles: boolean,
): void {
  if (remove.length > 0) removeAndSettle(draft, catalog, new Set(remove));
  for (const { id, type, at, rotation = 0, mirrored = false, preset, params, name } of parts) {
    const definition = catalog.get(type);
    if (!definition || draft.parts[id]) continue;
    const others = Object.values(draft.parts);
    const part = addPart(draft, definition, at, {
      id,
      rotation,
      mirrored,
      ...(preset === undefined ? {} : { preset }),
      ...(params && { params: { ...params } }),
    });
    nameIfFree(draft, id, name);
    const isTaken = others.some((other) => {
      const known = catalog.get(other.type);
      return (
        known && !known.board && boxesOverlap(partBox(part, definition), partBox(other, known))
      );
    });
    if (isTaken) {
      const { [id]: _, ...rest } = draft.parts;
      part.at = freeSpot({ ...draft, parts: rest }, catalog, definition, at, 1);
    }
  }
  for (const [from, to] of wires) {
    const router = new Router(draft, catalog);
    const target = (end: Endpoint): WireTarget | undefined => {
      const place = router.end(end);
      return place && { kind: 'end', end, at: place.at };
    };
    const [start, end] = [target(from), target(to)];
    if (!start || !end) continue;
    const hand = { from: start, corners: [], shaped: false };
    const path = drawWire(hand, end, rightAngles ? router : undefined);
    const style = rightAngles ? {} : { direct: true };
    finishDrawing(draft, catalog, hand, end, path.slice(1, -1), style);
  }
}
