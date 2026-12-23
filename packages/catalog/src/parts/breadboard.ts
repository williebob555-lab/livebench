import type { BoardHole, PartDefinition, TerminalDefinition } from '../types.ts';

// A half-size solderless breadboard, 30 columns of the standard 0.1 inch pitch. One grid step of
// the bench is one hole. The origin is near the middle, so that turning it keeps it in place.

export const COLUMNS = 30;
const LEFT = -14;

/** Letters of the two halves, from top to bottom, with the row each one lies in. */
const HALVES = [
  { rows: { j: -5, i: -4, h: -3, g: -2, f: -1 } },
  // The channel in between is as wide as a chip.
  { rows: { e: 2, d: 3, c: 4, b: 5, a: 6 } },
];

const RAILS = [
  { id: 'top-minus', label: 'Top minus rail', y: -9, sign: 'minus' },
  { id: 'top-plus', label: 'Top plus rail', y: -8, sign: 'plus' },
  { id: 'bottom-minus', label: 'Bottom minus rail', y: 9, sign: 'minus' },
  { id: 'bottom-plus', label: 'Bottom plus rail', y: 10, sign: 'plus' },
] as const;

const terminals: TerminalDefinition[] = [];
const holes: BoardHole[] = [];
const joined: string[][] = [];

function addStrip(name: string, strip: { id: string; x: number; y: number }[]): void {
  joined.push(strip.map((hole) => hole.id));
  for (const { id, x, y } of strip) {
    const leaves = y < 0 ? 'up' : 'down';
    terminals.push({ id, label: name, at: { x, y }, leaves, optional: true });
    holes.push({ id, at: { x, y }, strip: joined.length - 1 });
  }
}

for (const { rows } of HALVES) {
  const letters = Object.keys(rows).sort();
  for (let column = 1; column <= COLUMNS; column += 1) {
    addStrip(
      `Column ${column}, ${letters[0]} to ${letters.at(-1)}`,
      Object.entries(rows).map(([letter, y]) => ({
        id: `${letter}${column}`,
        x: LEFT + column - 1,
        y,
      })),
    );
  }
}
for (const { id, label, y } of RAILS) {
  // Groups of five holes with a gap after each, as on the real thing.
  const columns = Array.from({ length: COLUMNS }, (_, index) => index).filter((i) => i % 6 !== 5);
  addStrip(
    label,
    columns.map((index, position) => ({ id: `${id}-${position + 1}`, x: LEFT + index, y })),
  );
}

const bounds = { x: LEFT - 2, y: -10.5, width: COLUMNS + 3, height: 22 };
const right = bounds.x + bounds.width;

export const breadboard: PartDefinition = {
  type: 'breadboard',
  name: 'Breadboard',
  prefix: 'BB',
  category: 'instrument',
  keywords: ['protoboard', 'prototype', 'solderless', 'plug', 'holes', 'rail', 'strip'],
  terminals,
  joined,
  board: {
    holes,
    labels: [
      ...HALVES.flatMap(({ rows }) =>
        Object.entries(rows).flatMap(([text, y]) => [
          { text, at: { x: LEFT - 1, y } },
          { text, at: { x: LEFT + COLUMNS, y } },
        ]),
      ),
      ...[1, 5, 10, 15, 20, 25, 30].flatMap((column) => [
        { text: String(column), at: { x: LEFT + column - 1, y: -6 } },
        { text: String(column), at: { x: LEFT + column - 1, y: 7 } },
      ]),
    ],
    rails: RAILS.map(({ y, sign }) => ({
      sign,
      from: { x: LEFT - 0.5, y: sign === 'minus' ? y - 0.55 : y + 0.55 },
      to: { x: LEFT + COLUMNS - 1.5, y: sign === 'minus' ? y - 0.55 : y + 0.55 },
    })),
    channel: { x: bounds.x, y: 0, width: bounds.width, height: 1 },
  },
  params: [],
  symbol: {
    bounds,
    strokes: [
      {
        d: `M${bounds.x} ${bounds.y}H${right}V${bounds.y + bounds.height}H${bounds.x}Z`,
        fill: 'body',
        weight: 'heavy',
      },
      { d: `M${bounds.x} 0.5H${right}`, weight: 'heavy' },
      ...[-8.5, -5, -3, -1, 2, 4, 6, 9.5].map((y) => ({
        d: `M${LEFT} ${y}H${LEFT + COLUMNS - 1}`,
        weight: 'heavy' as const,
      })),
    ],
  },
  explanation: {
    summary: 'Build a circuit without solder: push parts and wires into the holes.',
    howItWorks:
      'Under the holes lie metal strips. The five holes of a column on one side of the channel are one strip, so everything plugged into them is connected. The two sides are separate. The long rails along the edges carry power to the whole board. Point at a hole to see what belongs to it.',
    inDepth:
      'The channel is exactly as wide as a chip, so that the pins of a chip on both sides of it stay apart. A part with both legs in one column does nothing, because the strip bypasses it.\n\nTransistors and chips show their real pins here. Makers do not always agree on the order of the pins, even for the same type, so check the data sheet of the one in your hand before you copy a circuit.\n\nReal boards have about 2 to 5 pF between neighbouring columns and up to 0.1 Ω per contact. That does not matter for audio, but it does for radio frequencies and for currents above about 1 A. This board is ideal and has neither.',
  },
  simulation: { kind: 'none' },
};
