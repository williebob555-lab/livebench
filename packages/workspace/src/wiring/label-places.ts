import type { Catalog, PartDefinition, Point } from '@livebench/catalog';
import { type CircuitDocument, type Part, packageOf, partToBench } from '@livebench/document';
import { packageLook, partLook } from '@livebench/looks';
import { labelLines } from '../labels.ts';
import { type Box, boxesOverlap, noteBox, partBox, placedTerminals, wirePath } from './geometry.ts';

/**
 * Where a part's text is. 'around' is for large parts: the name above and the value below, on the
 * left or right of the terminals in the middle. 'line' is for stacks of parts with little room in
 * between: everything in one line, close to the part. 'left-high' and the like leave the middle of a
 * side free, where a wire arrives at the slider of a potentiometer.
 */
export type LabelSide =
  | 'above'
  | 'below'
  | 'line-above'
  | 'line-below'
  | 'left'
  | 'right'
  | BesideMiddle
  | 'around-left'
  | 'around-right';

type BesideMiddle = 'right-high' | 'right-low' | 'left-high' | 'left-low';

export interface LabelPlace {
  side: LabelSide;
  /** Roughly where its lines are. */
  boxes: Box[];
}

interface Labelled {
  part: Part;
  box: Box;
  sides: readonly LabelSide[];
  lines: readonly string[];
  onRight: number;
}

/** Roughly the width of a letter and the height of a line. */
const LETTER = 0.33;
const LINE = 0.8;
const GAP = 0.3;
export const TIGHT_LINE = 0.78;

const COST = { part: 12, label: 9, wire: 1 };

/** The usual side first. */
export function labelSides(part: Part, definition: PartDefinition): readonly LabelSide[] {
  const { width, height } = visibleBox(part, definition);
  // The holes above and below a chip on a breadboard are free more often than those beside it.
  if (packageOf(part, definition) && part.rotation % 180 === 0) {
    return ['above', 'below', 'line-above', 'line-below', 'right', 'left'];
  }
  if (width >= 4 && height >= 4) {
    // Name and value stay together where no wire arrives, as beside a transistor.
    const used = placedTerminals(part, definition).map(({ leaves }) => leaves.x);
    const free: LabelSide[] = [];
    if (!used.some((x) => x > 0)) free.push('right');
    if (!used.some((x) => x < 0)) free.push('left');
    return [...free, 'around-left', 'around-right', 'above', 'below'];
  }
  return height > width
    ? ['right', 'left', 'right-high', 'right-low', 'left-high', 'left-low']
    : ['above', 'below', 'line-above', 'line-below'];
}

/** How far the text beside a part is from being level with its middle. */
export function besideMiddle(side: LabelSide, lines: number): number {
  const away = (lines * LINE) / 2 + GAP;
  return side.endsWith('-high') ? -away : side.endsWith('-low') ? away : 0;
}

/** The gap between a part and the text on its right, which stays out of the part's shadow. */
export function gapOnRight(part: Part, definition: PartDefinition): number {
  const real = packageOf(part, definition);
  const look = real
    ? packageLook(definition, real, part.params, part.preset)
    : partLook(definition, part.params, part.preset);
  return Math.max(GAP, 0.48 * (look?.height ?? 0) + 0.1);
}

function boxesAt(side: LabelSide, part: Box, lines: readonly string[], onRight: number): Box[] {
  const widths = lines.map((line) => line.length * LETTER);
  const width = Math.max(...widths);
  const height = lines.length * LINE;
  const x = part.x + (part.width - width) / 2;
  const y = part.y + (part.height - height) / 2 + besideMiddle(side, lines.length);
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
    case 'left-high':
    case 'left-low':
      return [{ x: part.x - GAP - width, y, width, height }];
    case 'right':
    case 'right-high':
    case 'right-low':
      return [{ x: part.x + part.width + onRight, y, width, height }];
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
  const places = findPlaces(document, catalog);
  known.set(document, places);
  return places;
}

function findPlaces(document: CircuitDocument, catalog: Catalog): Map<string, LabelPlace> {
  const places = new Map<string, LabelPlace>();
  const labelled: Labelled[] = [];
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
    const sides = labelSides(part, definition);
    labelled.push({
      part,
      box,
      sides,
      lines: labelLines(part, definition),
      onRight: gapOnRight(part, definition),
    });
  }
  for (const wire of Object.values(document.wires)) {
    const path = wire.plugged ? [] : (wirePath(document, catalog, wire) ?? []);
    path.slice(1).forEach((end, index) => {
      taken.push({ box: between(path[index] as Point, end), cost: COST.wire });
    });
  }
  for (const note of Object.values(document.notes)) {
    taken.push({ box: noteBox(note), cost: COST.label });
  }
  const choose = ({ part, box, sides, lines, onRight }: Labelled): LabelPlace | undefined => {
    const others = [
      ...taken,
      ...[...places].flatMap(([of, { boxes }]) =>
        boxes.map((its) => ({ box: its, cost: COST.label, of })),
      ),
    ].filter(({ of }) => of !== part.id);
    let best: (LabelPlace & { cost: number }) | undefined;
    for (const side of sides) {
      const boxes = boxesAt(side, box, lines, onRight);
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
    for (const its of labelled) {
      const place = choose(its);
      if (place) places.set(its.part.id, place);
    }
  }
  return places;
}

/** Where all texts beside parts are, also in a circuit that is just being changed. */
export const labelBoxes = (document: CircuitDocument, catalog: Catalog): Box[] =>
  [...findPlaces(document, catalog).values()].flatMap(({ boxes }) => boxes);

/** Text comes at most this much closer to a slim part than its box allows. */
const SLIM = 0.4;

/** What can be seen of a part. */
export function visibleBox(part: Part, definition: PartDefinition): Box {
  const box = partBox(part, definition);
  const { x, y, width, height } = box;
  if (Math.min(width, height) !== 2 || packageOf(part, definition)) return box;
  const look = partLook(definition, part.params, part.preset);
  const free = look ? Math.min(SLIM, Math.max(0, 1 - look.extent.height / 2)) : SLIM;
  return width > height
    ? { x, y: y + free, width, height: height - 2 * free }
    : { x: x + free, y, width: width - 2 * free, height };
}

const between = (a: Point, b: Point): Box => ({
  x: Math.min(a.x, b.x),
  y: Math.min(a.y, b.y),
  width: Math.abs(a.x - b.x),
  height: Math.abs(a.y - b.y),
});
