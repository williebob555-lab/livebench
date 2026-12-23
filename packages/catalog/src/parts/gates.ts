import { fromModel } from '../models.ts';
import { drawGate, type GateKind } from '../pinout.ts';
import { gateTable } from '../truth.ts';
import type { Explanation, PartDefinition, Point, SymbolDefinition } from '../types.ts';

const BACK = -2;
const TIP = 1.6;
const HALF = 1.6;
/** Where the supply enters. */
const SUPPLY = -1;

function gateSymbol(kind: GateKind, inputs: Record<string, Point>): SymbolDefinition {
  const { strokes, out } = drawGate(kind, { x: BACK, y: 0 }, TIP, HALF);
  const hollow = kind.endsWith('or') ? 0.12 : 0;
  // The outline is lower where the supply lines meet it, except on an AND gate.
  const edge = kind.endsWith('and') ? HALF : kind.endsWith('or') ? 1.48 : 1.16;
  return {
    bounds: { x: -3, y: -3, width: 6, height: 6 },
    conductors: [
      ...Object.entries(inputs).map(([id, { x, y }]) => ({
        d: `M${x} ${y}H${BACK + hollow}`,
        from: id,
      })),
      { d: `M3 0H${out}`, from: 'y' },
      { d: `M${SUPPLY} -3V${-edge}`, from: 'vcc' },
      { d: `M${SUPPLY} 3V${edge}`, from: 'gnd' },
    ],
    strokes,
  };
}

function gate(
  kind: GateKind,
  name: string,
  keywords: string[],
  high: (inputs: boolean[]) => boolean,
  explanation: Explanation,
): PartDefinition {
  const inputs: Record<string, Point> =
    kind === 'not' || kind === 'buffer'
      ? { a: { x: -3, y: 0 } }
      : { a: { x: -3, y: -1 }, b: { x: -3, y: 1 } };
  const ids = Object.keys(inputs);
  return {
    type: `gate-${kind}`,
    name,
    prefix: 'G',
    category: 'logic',
    keywords: ['logic', 'gate', 'digital', 'boolean', ...keywords],
    terminals: [
      ...Object.entries(inputs).map(([id, at]) => ({
        id,
        label: ids.length === 1 ? 'Input' : `Input ${id.toUpperCase()}`,
        role: 'input' as const,
        at,
        leaves: 'left' as const,
      })),
      {
        id: 'y',
        label: 'Output',
        role: 'output',
        optional: true,
        at: { x: 3, y: 0 },
        leaves: 'right',
      },
      { id: 'vcc', label: 'Supply +', role: 'supply', at: { x: SUPPLY, y: -3 }, leaves: 'up' },
      { id: 'gnd', label: 'Ground', role: 'ground', at: { x: SUPPLY, y: 3 }, leaves: 'down' },
    ],
    ...fromModel(`gate_${kind}`, {}),
    symbol: gateSymbol(kind, inputs),
    truth: gateTable(high, [{ name, inputs: ids }]),
    explanation,
  };
}

const LEVELS =
  'High means a voltage near the supply, and low one near ground. With 5 V, the 74HC family switches at about 2.5 V. An input must never hang in the air, because then it picks up its level by chance.';

export const andGate = gate('and', 'AND gate', ['both', 'all'], ([a, b]) => !!a && !!b, {
  summary: 'Its output is high only while both inputs are high.',
  howItWorks: `Think of two switches in series: only when both are closed does the lamp light. It lets a signal through on one input while the other is high, and blocks it while the other is low.\n\n${LEVELS}`,
  inDepth:
    'Used as a valve for signals, it is the start of every counter with an enable input. Inside a CMOS chip an AND is really a NAND followed by an inverter, so it is a little slower than a NAND.',
});

export const orGate = gate('or', 'OR gate', ['either', 'any'], ([a, b]) => !!a || !!b, {
  summary: 'Its output is high while at least one input is high.',
  howItWorks: `Think of two switches in parallel: either one lights the lamp. It combines alarms, buttons or other signals of which any one should count.\n\n${LEVELS}`,
  inDepth:
    'Seen from the low side it is an AND: its output is low only while both inputs are low. That exchange is De Morgan’s law, and it lets a circuit be built from whichever gates are left over in a chip.',
});

export const notGate = gate('not', 'Inverter', ['not', 'invert', 'opposite'], ([a]) => !a, {
  summary: 'Its output is always the opposite of its input.',
  howItWorks: `Two transistors sit between the supply and ground. A high input opens the lower one and closes the upper one, so the output is pulled low, and the other way around. The small ring on the symbol always means “inverted”.\n\n${LEVELS}`,
  inDepth:
    'With a large resistor from output to input an inverter rests at half the supply and amplifies. That is how crystal oscillators and some guitar distortion pedals use it. In the middle both transistors conduct a little, so slow signals cost extra current. Choose the Schmitt type for those.',
});

export const nandGate = gate('nand', 'NAND gate', ['universal'], ([a, b]) => !(a && b), {
  summary: 'Its output is low only while both inputs are high.',
  howItWorks: `It is an AND with an inverted output. Every other gate can be built from NAND gates. With both inputs joined it is an inverter, and two of them, each feeding the other, remember one bit.\n\n${LEVELS}`,
  inDepth:
    'It needs only four transistors: two in series that pull down, and two in parallel that pull up. That makes it the cheapest and fastest gate in CMOS, and whole processors have been built from nothing else.',
});

export const norGate = gate('nor', 'NOR gate', ['universal'], ([a, b]) => !(a || b), {
  summary: 'Its output is high only while both inputs are low.',
  howItWorks: `It is an OR with an inverted output. Like the NAND, it can build every other gate. Two of them, each feeding the other, make a latch that is set and reset with high pulses.\n\n${LEVELS}`,
  inDepth:
    'The computer that flew to the moon was built from about 5600 NOR gates with three inputs each. In CMOS its two pull-up transistors are in series, which makes it a little slower than a NAND of the same size.',
});

export const xorGate = gate(
  'xor',
  'XOR gate',
  ['exclusive', 'differ', 'add'],
  ([a, b]) => a !== b,
  {
    summary: 'Its output is high while its inputs differ.',
    howItWorks: `It tells whether two signals are different. One input can also decide whether the other is passed on as it is or inverted.\n\n${LEVELS}`,
    inDepth:
      'It adds two binary digits without the carry, so together with an AND it is a half adder. Two square waves through an XOR give a new one with sums and differences of their frequencies, the metallic ring modulator sound of early synthesizers.',
  },
);

export const xnorGate = gate(
  'xnor',
  'XNOR gate',
  ['same', 'equal', 'compare'],
  ([a, b]) => a === b,
  {
    summary: 'Its output is high while its inputs are the same.',
    howItWorks: `It compares two bits. The outputs of eight of them, joined by an AND, tell whether two numbers of eight bits are equal.\n\n${LEVELS}`,
    inDepth:
      'It is an XOR with an inverted output. Holding one input low turns it into an inverter for the other, and holding it high makes it a buffer.',
  },
);

export const bufferGate = gate('buffer', 'Buffer', ['driver', 'repeat'], ([a]) => a === true, {
  summary: 'Repeats its input with a strong output.',
  howItWorks: `Its output follows its input. That sounds useless, but a weak signal can then drive many inputs or an LED without being pulled down.\n\n${LEVELS}`,
  inDepth:
    'Inside there are two inverters in a row. Each adds a few nanoseconds of delay, and the steep gain turns a tired edge into a clean one. For edges that are slow or noisy, the Schmitt type adds hysteresis.',
});
