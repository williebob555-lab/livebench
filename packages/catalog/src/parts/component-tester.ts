import type { BoardHole, PartDefinition, TerminalDefinition } from '../types.ts';

// A copy of the LCR-T4 at its real size: one grid step is 0.1 inch, so its board of 73 by 60 mm is
// 28.6 by 23.6 steps. Parts are plugged into its socket like into a breadboard.

/** The numbers printed over the socket, from left to right. Both rows are the same. */
export const TESTER_CONTACTS = [1, 2, 3, 1, 1, 1, 1] as const;
const LEFT = -10;
const ROWS = [7, 10] as const;

const strips: string[][] = [[], [], []];
const terminals: TerminalDefinition[] = [];
const holes: BoardHole[] = [];
ROWS.forEach((y, row) => {
  TESTER_CONTACTS.forEach((contact, column) => {
    const id = `${contact}-${row + 1}${column + 1}`;
    const at = { x: LEFT + column, y };
    strips[contact - 1]?.push(id);
    terminals.push({
      id,
      label: `Contact ${contact}`,
      at,
      leaves: row === 0 ? 'up' : 'down',
      optional: true,
    });
    holes.push({ id, at, strip: contact - 1 });
  });
});

const BUTTON = { x: 11.46, y: 8.04, radius: 2.26 };
const bounds = { x: -14.3, y: -12.2, width: 28.6, height: 23.6 };
const screen = { x: -11.1, y: -10.06, width: 22, height: 12.6 };

export const componentTester: PartDefinition = {
  type: 'lcr-t4',
  name: 'Component tester (LCR-T4)',
  prefix: 'Tester',
  category: 'instrument',
  keywords: ['transistor tester', 'identify', 'pinout', 'hfe', 'esr', 'capacitance', 'unknown'],
  terminals,
  joined: strips,
  board: {
    holes,
    hasOwnLook: true,
    needsNoGround: true,
    labels: TESTER_CONTACTS.map((contact, column) => ({
      text: String(contact),
      at: { x: LEFT + column, y: 4.3 },
    })),
    rails: [],
    channel: { x: 0, y: 0, width: 0, height: 0 },
  },
  screen,
  controls: [
    {
      kind: 'press',
      area: {
        x: BUTTON.x - BUTTON.radius,
        y: BUTTON.y - BUTTON.radius,
        width: 2 * BUTTON.radius,
        height: 2 * BUTTON.radius,
      },
    },
  ],
  params: [],
  symbol: {
    bounds,
    strokes: [
      { d: 'M-14.3 -12.2H14.3V11.4H-14.3Z', fill: 'body', weight: 'heavy' },
      { d: 'M-11.1 -10.06H10.9V2.54H-11.1Z', weight: 'heavy' },
    ],
  },
  explanation: {
    summary: 'Tells you what a part is, which pin is which, and its values. Plug it in and press.',
    howItWorks:
      'Put a part with its pins on contacts 1, 2 and 3, in any order. A part with two legs needs two different numbers. Then press the blue button. The tester ties each contact to 0 V or 5 V, directly or through a resistor, and works out the part from the voltages that follow. It measures resistors from 0.1 Ω to 50 MΩ, capacitors from 25 pF to 100 mF and coils from 10 µH, and it finds the pins of transistors and diodes. What it found is explained here in words.',
    inDepth:
      'Take the part out of its circuit first. Anything else that is connected takes part in the measurement, and the result is wrong or makes no sense.\n\nIt measures with 5 V and a few milliamperes. A power transistor shows less gain here than at 1 A, a Zener diode above about 4.5 V looks like a plain diode, and a voltage regulator or another chip is taken for something else, or for nothing. A burnt part shows as what is left of it: a transistor with a short between its pins becomes a resistor.\n\nIt cannot tell the plus side of an electrolytic capacitor, so read that from its case. Discharge large capacitors before you plug them into the real one: a charged capacitor can destroy it.',
  },
  simulation: { kind: 'none' },
};

/** The first terminal of each contact, from 1 to 3. */
export const testerTerminals = strips.map(([first]) => first as string);
export { BUTTON as TESTER_BUTTON };
