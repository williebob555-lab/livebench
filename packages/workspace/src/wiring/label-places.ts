import type { Catalog, PartDefinition, Point } from '@livebench/catalog';
import { type CircuitDocument, type Part, packageOf, partToBench } from '@livebench/document';
import { labelLines } from '../labels.ts';
import { type Box, boxesOverlap, partBox, wirePath } from './geometry.ts';

/**
 * Where a part's text is. 'around' is for large parts: the name above and the value below, on the
 * left or right of the terminals in the middle. 'line' is for stacks of parts with little room in
 * between: everything in one line, close to the part.
 */
export type LabelSide =
  | 'above'
  | 'below'
  | 'line-above'
  | 'line-below'
  | 'left'
  | 'right'
  | 'around-left'
  | 'around-right';

export interface LabelPlace {
  side: LabelSide;
  /** Roughly where its lines are. */
  boxes: Box[];
}

/** Roughly the width of a letter and the height of a line. */
const LETTER = 0.33;
const LINE = 0.8;
const GAP = 0.3;
export const TIGHT_LINE = 0.78;

const COST = { part: 12, label: 9, wire: 1 };

/** The usual side first. */
export function labelSides({ width, height }: Box): readonly LabelSide[] {
  if (width >= 4 && height >= 4) return ['around-left', 'around-right'];
  return height > width ? ['right', 'left'] : ['above', 'below', 'line-above', 'line-below'];
}

function boxesAt(side: LabelSide, part: Box, lines: readonly string[]): Box[] {
  const widths = lines.map((line) => line.length * LETTER);
  const width = Math.max(...widths);
  const height = lines.length * LINE;
  const x = part.x + (part.width - width) / 2;
  const y = part.y + (part.height - height) / 2;
  switch (side) {
    case 'above':
      return [{ x, y: part.y - GAP - height, width, height }];
    case 'below':
      return [{ x, y: part.y + part.height + GAP, width, height }];
    case 'line-above':
    case 'line-below': {
      const all = lines.join(' ').length * LETTER;
      const top = side === 'line-above' ? part.y - TIGHT_LINE : part.y + part.height;
      return [{ x: part.x + (part.width - all) / 2, y: top, width: all, height: TIGHT_LINE }];
    }
    case 'left':
      return [{ x: part.x - GAP - width, y, width, height }];
    case 'right':
      return [{ x: part.x + part.width + GAP, y, width, height }];
    default:
      return widths.map((its, index) => ({
        x: side === 'around-left' ? part.x : part.x + part.width - its,
        y: index === 0 ? part.y - GAP - LINE : part.y + part.height + GAP,
        width: its,
        height: LINE,
      }));
  }
}

/** What is printed on a board, such as the number of a column, takes up about this much. */
const PRINT = 0.7;

const known = new WeakMap<CircuitDocument, ReadonlyMap<string, LabelPlace>>();

/**
 * Finds a side for the text of every part, so that it does not cover a neighbor. It stays on its
 * usual side unless the other one is really better.
 */
export function placeLabels(
  document: CircuitDocument,
  catalog: Catalog,
): ReadonlyMap<string, LabelPlace> {
  const before = known.get(document);
  if (before) return before;
  const places = new Map<string, LabelPlace>();
  const labelled: { part: Part; box: Box; lines: string[] }[] = [];
  const taken: { box: Box; cost: number; of?: string }[] = [];
  for (const part of Object.values(document.parts)) {
    const definition = catalog.get(part.type);
    if (!definition) continue;
    if (definition.board) {
      for (const { at } of definition.board.labels) {
        const { x, y } = partToBench(part, at);
        const box = { x: x - PRINT / 2, y: y - PRINT / 2, width: PRINT, height: PRINT };
        taken.push({ box, cost: COST.label });
      }
      continue;
    }
    const box = visibleBox(part, definition);
    taken.push({ box, cost: COST.part, of: part.id });
    if (definition.simulation.kind === 'ground' || definition.face) continue;
    labelled.push({ part, box, lines: labelLines(part, definition) });
  }
  for (const wire of Object.values(document.wires)) {
    const path = wire.plugged ? [] : (wirePath(document, catalog, wire) ?? []);
    path.slice(1).forEach((end, index) => {
      taken.push({ box: between(path[index] as Point, end), cost: COST.wire });
    });
  }
  const choose = (part: Part, box: Box, lines: readonly string[]): LabelPlace | undefined => {
    const others = [
      ...taken,
      ...[...places].flatMap(([of, { boxes }]) =>
        boxes.map((its) => ({ box: its, cost: COST.label, of })),
      ),
    ].filter(({ of }) => of !== part.id);
    let best: (LabelPlace & { cost: number }) | undefined;
    for (const side of labelSides(box)) {
      const boxes = boxesAt(side, box, lines);
      const cost = others
        .filter((other) => boxes.some((its) => boxesOverlap(its, other.box)))
        .reduce((sum, other) => sum + other.cost, 0);
      if (!best || cost < best.cost) best = { side, boxes, cost };
      if (cost === 0) break;
    }
    return best;
  };
  // The first texts are placed before the others are known, so all of them get a second look.
  for (let round = 0; round < 2; round += 1) {
    for (const { part, box, lines } of labelled) {
      const place = choose(part, box, lines);
      if (place) places.set(part.id, place);
    }
  }
  known.set(document, places);
  return places;
}

/** Where all texts beside parts are. */
export const labelBoxes = (document: CircuitDocument, catalog: Catalog): Box[] =>
  [...placeLabels(document, catalog).values()].flatMap(({ boxes }) => boxes);

/** How much of its box a small part leaves free on its long sides. */
const SLIM = 0.4;

/** What can be seen of a part. Text can come closer to a slim part than its box allows. */
export function visibleBox(part: Part, definition: PartDefinition): Box {
  const box = partBox(part, definition);
  const { x, y, width, height } = box;
  if (Math.min(width, height) !== 2 || packageOf(part, definition)) return box;
  return width > height
    ? { x, y: y + SLIM, width, height: height - 2 * SLIM }
    : { x: x + SLIM, y, width: width - 2 * SLIM, height };
}

const between = (a: Point, b: Point): Box => ({
  x: Math.min(a.x, b.x),
  y: Math.min(a.y, b.y),
  width: Math.abs(a.x - b.x),
  height: Math.abs(a.y - b.y),
});
