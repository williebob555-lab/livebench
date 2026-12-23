import type { PartDefinition, Point } from '../types.ts';

// Boards to solder a finished circuit on. Every hole has a tinned ring of its own on both sides and
// is connected with nothing. The holes are 0.1 inch apart, one grid step of the bench. Hole counts
// and mounting holes are those of the boards that Adafruit sells as 4785, 4786 and 4858. The board of
// 3 by 7 cm is sold with 240 holes, and its mounting holes are assumed to be like the others'.

interface Size {
  /** In centimetres, as it is sold. */
  size: [short: number, long: number];
  holes: [rows: number, columns: number];
  /** Between the mounting holes, in millimetres. */
  spacing: [short: number, long: number];
}

const PITCH = 2.54;

function perfboard({ size, holes: [rows, columns], spacing }: Size): PartDefinition {
  const left = -Math.floor((columns - 1) / 2);
  const top = -Math.floor((rows - 1) / 2);
  const middle: Point = { x: left + (columns - 1) / 2, y: top + (rows - 1) / 2 };
  const [height, width] = size.map((length) => (length * 10) / PITCH) as [number, number];
  const bounds = { x: middle.x - width / 2, y: middle.y - height / 2, width, height };
  const right = bounds.x + width;
  const bottom = bounds.y + height;
  const places = Array.from({ length: rows }, (_, row) =>
    Array.from({ length: columns }, (_, column) => ({
      id: `${letterOf(row)}${column + 1}`,
      at: { x: left + column, y: top + row },
    })),
  ).flat();
  const [aside, along] = spacing.map((length) => length / PITCH / 2) as [number, number];
  const mounts = [-along, along].flatMap((x) =>
    [-aside, aside].map((y) => ({ x: middle.x + x, y: middle.y + y })),
  );
  const isBesideMount = ({ at }: { at: Point }) =>
    mounts.some(({ x, y }) => Math.hypot(at.x - x, at.y - y) < 0.75);
  return {
    type: `perfboard-${size.join('x')}`,
    name: `Prototype board, ${size.join(' × ')} cm`,
    prefix: 'PB',
    category: 'instrument',
    keywords: ['perfboard', 'protoboard', 'solder', 'soldering', 'PCB', 'holes', 'veroboard'],
    terminals: places.map(({ id, at }) => ({
      id,
      label: `Hole ${id.toUpperCase()}`,
      at,
      leaves: at.y < middle.y ? 'up' : 'down',
      optional: true,
    })),
    joined: places.map(({ id }) => [id]),
    board: {
      holes: places.map(({ id, at }, strip) => ({ id, at, strip })),
      hasOwnLook: true,
      isSoldered: true,
      labels: [
        ...Array.from({ length: rows }, (_, row) => letterOf(row).toUpperCase()).flatMap(
          (text, row) => [
            { text, at: { x: left - 1.05, y: top + row } },
            { text, at: { x: left + columns + 0.05, y: top + row } },
          ],
        ),
        ...Array.from({ length: columns }, (_, column) => column + 1)
          .filter((column) => column === 1 || column % 5 === 0)
          .flatMap((column) => [
            { text: String(column), at: { x: left + column - 1, y: top - 0.9 } },
            { text: String(column), at: { x: left + column - 1, y: top + rows - 0.1 } },
          ]),
      ].filter((label) => !isBesideMount(label)),
      rails: [],
      mounts,
    },
    params: [],
    symbol: {
      bounds,
      strokes: [
        {
          d: `M${bounds.x} ${bounds.y}H${right}V${bottom}H${bounds.x}Z`,
          fill: 'body',
          weight: 'heavy',
        },
        ...places
          .filter((_, index) => index % columns === 0)
          .map(({ at }) => ({ d: `M${left} ${at.y}H${left + columns - 1}` })),
      ],
    },
    explanation: {
      summary: `Solder a finished circuit on it, so that it lasts. ${rows} by ${columns} holes, none of them connected.`,
      howItWorks:
        'A breadboard joins the holes of a column for you. Here every hole has only its own ring of tin, so nothing is connected until you connect it. Put the parts in, then run wires from hole to hole. For neighboring holes, people bend a leg over and solder it to the next ring.',
      inDepth:
        'Lay a circuit out here the way it will be on the real board, before you heat the iron. Give ground its own long wire along one edge, and keep the input of an amplifier away from its output.\n\nThe holes go through and are plated, so solder on one side also holds on the other. A soldered part is hard to take out again, so put chips into a socket. Undoing solder is free on this bench.',
    },
    simulation: { kind: 'none' },
  };
}

const letterOf = (row: number): string => String.fromCharCode(97 + row);

export const perfboards: PartDefinition[] = [
  perfboard({ size: [2, 8], holes: [6, 28], spacing: [16, 76] }),
  perfboard({ size: [3, 7], holes: [10, 24], spacing: [26, 66] }),
  perfboard({ size: [4, 6], holes: [14, 20], spacing: [35.2, 55.2] }),
  perfboard({ size: [5, 7], holes: [18, 24], spacing: [46.4, 66] }),
];
