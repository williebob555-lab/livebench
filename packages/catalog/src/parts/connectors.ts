import type { PartDefinition } from '../types.ts';

/** Terminal blocks with one screw for each wire, 5.08 mm apart: two holes of a breadboard. */
function screwTerminal(ways: 2 | 3): PartDefinition {
  const places = Array.from({ length: ways }, (_, index) => 2 * index - 2 * Math.floor(ways / 2));
  const left = (places[0] ?? 0) - 1;
  const width = 2 * ways;
  return {
    type: `screw-terminal-${ways}`,
    name: `Screw terminal, ${ways} wires`,
    prefix: 'J',
    category: 'electromechanical',
    keywords: ['terminal block', 'connector', 'phoenix', 'clamp', 'speaker', 'supply'],
    terminals: places.map((x, index) => ({
      id: String(index + 1),
      label: `Clamp ${index + 1}`,
      at: { x, y: 2 },
      leaves: 'down',
      optional: true,
    })),
    params: [],
    symbol: {
      bounds: { x: left, y: -2, width, height: 4 },
      conductors: places.map((x, index) => ({ d: `M${x} 2V.5`, from: String(index + 1) })),
      strokes: [
        { d: `M${left} -1.5H${left + width}V1.5H${left}Z`, fill: 'body' },
        ...places.map((x) => ({
          d: `M${x - 0.5} 0A.5 .5 0 1 1 ${x + 0.5} 0A.5 .5 0 1 1 ${x - 0.5} 0M${x - 0.35} .35L${x + 0.35} -.35`,
        })),
      ],
    },
    explanation: {
      summary: 'Holds bare wires under screws, for a supply or a speaker that comes off again.',
      howItWorks:
        'Each clamp is one connection. All wires that go to the same clamp are joined, and neighboring clamps are separate. Strip about 6 mm of the wire, push it in and tighten the screw.',
      inDepth:
        'Do not tin the ends of stranded wire. Solder gives way under pressure over time, and the clamp becomes loose and warm. Use a crimped sleeve instead. This one is ideal: it has no resistance and no limit to its current.',
    },
    simulation: { kind: 'none' },
  };
}

export const screwTerminal2 = screwTerminal(2);
export const screwTerminal3 = screwTerminal(3);

const PINS = [-2, -1, 0, 1, 2, 3];

export const pinHeader: PartDefinition = {
  type: 'pin-header-6',
  name: 'Pin header, 6 pins',
  prefix: 'J',
  category: 'electromechanical',
  keywords: ['connector', 'jumper', 'strip', 'male', '2.54 mm', 'dupont'],
  terminals: PINS.map((x, index) => ({
    id: String(index + 1),
    label: `Pin ${index + 1}`,
    at: { x, y: 1 },
    leaves: 'down',
    optional: true,
  })),
  params: [],
  symbol: {
    bounds: { x: -2.5, y: -1, width: 6, height: 2 },
    conductors: PINS.map((x, index) => ({ d: `M${x} 1V0`, from: String(index + 1) })),
    strokes: [
      { d: 'M-2.5 -.5H3.5V.5H-2.5Z', fill: 'body' },
      ...PINS.map((x) => ({ d: `M${x - 0.15} -.15H${x + 0.15}V.15H${x - 0.15}Z` })),
    ],
  },
  explanation: {
    summary: 'A row of pins for jumper wires, to bring signals off a board or to measure them.',
    howItWorks:
      'Each pin is one connection, and neighboring pins are separate. The pins are 2.54 mm apart, like the holes of a breadboard. They come in strips of 40 that you break to length.',
    inDepth:
      'A pin carries about 3 A at most, but thin jumper wires carry less. A row of pins is a good place for test points: give the ground a pin at each end, so that a probe always finds one close by. This one is ideal and has no resistance.',
  },
  simulation: { kind: 'none' },
};
