import type { BoardHole, PartDefinition, TerminalDefinition } from '../types.ts';

// Solderless breadboards with the standard 0.1 inch pitch. One grid step of the bench is one hole.
// The origin is near the middle, so that turning a board keeps it in place.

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

interface Size {
  columns: number;
  /** Rails along the edges, in groups of five holes with a gap after each. */
  rails?: { groups: number; firstColumn: number };
}

/** The numbers that are printed above the columns: the first and every fifth. */
const isNumbered = (column: number) => column === 1 || column % 5 === 0;

function solderless({ columns, rails }: Size) {
  const left = 1 - Math.floor(columns / 2);
  const terminals: TerminalDefinition[] = [];
  const holes: BoardHole[] = [];
  const joined: string[][] = [];
  const addStrip = (name: string, strip: { id: string; x: number; y: number }[]) => {
    joined.push(strip.map((hole) => hole.id));
    for (const { id, x, y } of strip) {
      const leaves = y < 0 ? 'up' : 'down';
      terminals.push({ id, label: name, at: { x, y }, leaves, optional: true });
      holes.push({ id, at: { x, y }, strip: joined.length - 1 });
    }
  };
  const all = Array.from({ length: columns }, (_, index) => index + 1);
  for (const { rows } of HALVES) {
    const letters = Object.keys(rows).sort();
    for (const column of all) {
      addStrip(
        `Column ${column}, ${letters[0]} to ${letters.at(-1)}`,
        Object.entries(rows).map(([letter, y]) => ({
          id: `${letter}${column}`,
          x: left + column - 1,
          y,
        })),
      );
    }
  }
  const railStart = left + (rails?.firstColumn ?? 1) - 1;
  const railEnd = railStart + 6 * (rails?.groups ?? 0) - 2;
  const lines = rails ? RAILS : [];
  for (const { id, label, y } of lines) {
    const places = Array.from({ length: 5 * (rails?.groups ?? 0) }, (_, index) => index);
    addStrip(
      label,
      places.map((index) => ({
        id: `${id}-${index + 1}`,
        x: railStart + index + Math.floor(index / 5),
        y,
      })),
    );
  }

  const margin = rails ? 2 : 1.25;
  const bounds = {
    x: left - margin,
    y: rails ? -10.5 : -6.4,
    width: columns - 1 + 2 * margin,
    height: rails ? 22 : 13.8,
  };
  const right = bounds.x + bounds.width;
  const beside = rails ? 1 : 0.75;
  return {
    terminals,
    joined,
    board: {
      holes,
      labels: [
        ...HALVES.flatMap(({ rows }) =>
          Object.entries(rows).flatMap(([text, y]) => [
            { text, at: { x: left - beside, y } },
            { text, at: { x: left + columns - 1 + beside, y } },
          ]),
        ),
        ...all.filter(isNumbered).flatMap((column) => [
          { text: String(column), at: { x: left + column - 1, y: rails ? -6 : -5.8 } },
          { text: String(column), at: { x: left + column - 1, y: rails ? 7 : 6.8 } },
        ]),
      ],
      rails: lines.map(({ y, sign }) => ({
        sign,
        from: { x: railStart - 0.5, y: sign === 'minus' ? y - 0.55 : y + 0.55 },
        to: { x: railEnd + 0.5, y: sign === 'minus' ? y - 0.55 : y + 0.55 },
      })),
      channel: { x: bounds.x, y: 0, width: bounds.width, height: 1 },
    },
    symbol: {
      bounds,
      strokes: [
        {
          d: `M${bounds.x} ${bounds.y}H${right}V${bounds.y + bounds.height}H${bounds.x}Z`,
          fill: 'body' as const,
          weight: 'heavy' as const,
        },
        { d: `M${bounds.x} 0.5H${right}`, weight: 'heavy' as const },
        ...(rails ? [-8.5, -5, -3, -1, 2, 4, 6, 9.5] : [-5, -3, -1, 2, 4, 6]).map((y) => ({
          d: `M${left} ${y}H${left + columns - 1}`,
          weight: 'heavy' as const,
        })),
      ],
    },
  };
}

const IN_DEPTH =
  'The channel is exactly as wide as a chip, so that the pins of a chip on both sides of it stay apart. A part with both legs in one column does nothing, because the strip bypasses it.\n\nTransistors and chips show their real pins here. Makers do not always agree on the order of the pins, even for the same type, so check the data sheet of the one in your hand before you copy a circuit.\n\nReal boards have about 2 to 5 pF between neighbouring columns and up to 0.1 Ω per contact. That does not matter for audio, but it does for radio frequencies and for currents above about 1 A. This board is ideal and has neither.';

const COLUMNS_JOIN =
  'Under the holes lie metal strips. The five holes of a column on one side of the channel are one strip, so everything plugged into them is connected. The two sides are separate.';

const common = {
  prefix: 'BB',
  category: 'instrument',
  params: [],
  simulation: { kind: 'none' },
} satisfies Partial<PartDefinition>;
const KEYWORDS = ['protoboard', 'prototype', 'solderless', 'plug', 'holes', 'rail', 'strip'];

export const breadboard: PartDefinition = {
  ...common,
  type: 'breadboard',
  name: 'Breadboard, half size',
  keywords: [...KEYWORDS, '400'],
  ...solderless({ columns: 30, rails: { groups: 5, firstColumn: 1 } }),
  explanation: {
    summary:
      'Build a circuit without solder: push parts and wires into the holes. 400 holes in 30 columns.',
    howItWorks: `${COLUMNS_JOIN} The long rails along the edges carry power to the whole board. Point at a hole to see what belongs to it.`,
    inDepth: IN_DEPTH,
  },
};

export const breadboardFull: PartDefinition = {
  ...common,
  type: 'breadboard-full',
  name: 'Breadboard, full size',
  keywords: [...KEYWORDS, '830', 'large', 'MB-102'],
  ...solderless({ columns: 63, rails: { groups: 10, firstColumn: 3 } }),
  explanation: {
    summary: 'The long one, for circuits with several chips. 830 holes in 63 columns.',
    howItWorks: `${COLUMNS_JOIN} The rails run along the whole board here. On some real boards of this size they are cut in the middle, often with a gap in the red and blue lines, and the far half has no power until a wire bridges it. Check yours with a multimeter.`,
    inDepth: IN_DEPTH,
  },
};

export const breadboardMini: PartDefinition = {
  ...common,
  type: 'breadboard-mini',
  name: 'Breadboard, mini',
  keywords: [...KEYWORDS, '170', 'small'],
  ...solderless({ columns: 17 }),
  explanation: {
    summary: 'Room for one or two chips and a few parts. 170 holes in 17 columns, without rails.',
    howItWorks: `${COLUMNS_JOIN} There are no rails, so keep one column for plus and one for ground, and run wires from there.`,
    inDepth: IN_DEPTH,
  },
};
