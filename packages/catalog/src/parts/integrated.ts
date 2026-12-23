import { fromModel } from '../models.ts';
import { dualInLine, inLine } from '../packages.ts';
import type { PartDefinition, SymbolDefinition, TerminalDefinition } from '../types.ts';

const regulatorTerminals = (common: string): TerminalDefinition[] => [
  { id: 'in', label: 'Input', at: { x: -3, y: 0 }, leaves: 'left' },
  { id: 'common', label: common, at: { x: 0, y: 2 }, leaves: 'down' },
  { id: 'out', label: 'Output', at: { x: 3, y: 0 }, leaves: 'right' },
];

const regulatorSymbol: SymbolDefinition = {
  bounds: { x: -3, y: -2, width: 6, height: 4 },
  conductors: [
    { d: 'M-3 0H-2', from: 'in' },
    { d: 'M0 2V1.2', from: 'common' },
    { d: 'M3 0H2', from: 'out' },
  ],
  strokes: [{ d: 'M-2 -1.2H2V1.2H-2Z', fill: 'body' }],
  marks: [
    { text: 'in', at: { x: -1.4, y: 0 } },
    { text: 'out', at: { x: 1.3, y: 0 } },
  ],
};

const regulatorMain = {
  voltage: { label: 'Output voltage', range: [1.25, 24] as [number, number] },
  current_limit: { label: 'Current limit', range: [0.1, 10] as [number, number] },
};

export const regulator: PartDefinition = {
  type: 'regulator',
  name: 'Voltage regulator',
  prefix: 'U',
  category: 'integrated',
  keywords: ['7805', '7809', '7812', '78l05', '78l09', 'lm317', 'supply', 'stabilizer', 'linear'],
  terminals: regulatorTerminals('Common / adjust'),
  ...fromModel('regulator', regulatorMain),
  symbol: regulatorSymbol,
  packageFor: (_, preset = '') => {
    // The small ones have their legs the other way around.
    if (preset.startsWith('78L')) return inLine('TO-92', ['out', 'common', 'in']);
    return inLine('TO-220', preset === 'LM317' ? ['common', 'out', 'in'] : ['in', 'common', 'out']);
  },
  explanation: {
    summary: 'Turns a higher, uneven voltage into a steady one.',
    howItWorks:
      'It holds a fixed voltage between its output and its common terminal. The input has to stay about 2 V higher. The difference between input and output, times the current, becomes heat.',
    inDepth:
      'Inside, a reference is compared with the output, and the error drives a pass transistor. An LM317 holds 1.25 V between output and adjust, so two resistors set any voltage: 1.25 V × (1 + R2 / R1). Regulators need a capacitor close by at the input, and one at the output keeps fast load changes in check.',
  },
};

export const negativeRegulator: PartDefinition = {
  type: 'regulator-negative',
  name: 'Negative regulator',
  prefix: 'U',
  category: 'integrated',
  keywords: ['7905', '7912', 'lm337', 'supply', 'stabilizer', 'linear', 'dual supply'],
  terminals: regulatorTerminals('Common / adjust'),
  ...fromModel('regulator_negative', regulatorMain),
  symbol: regulatorSymbol,
  packageFor: () => inLine('TO-220', ['common', 'in', 'out']),
  explanation: {
    summary: 'A voltage regulator for the negative side of a dual supply.',
    howItWorks:
      'It holds its output a fixed voltage below its common terminal. Together with a positive regulator it makes the ±12 V or ±15 V that audio op-amps like.',
    inDepth:
      'It is not a positive regulator turned around: current flows into its output. The 79xx pinout also differs from that of the 78xx, which is a classic way to destroy one. Negative types often need a capacitor at the output to be stable at all.',
  },
};

export const timer555: PartDefinition = {
  type: 'timer-555',
  name: '555 timer',
  prefix: 'U',
  category: 'integrated',
  keywords: ['ne555', 'oscillator', 'pulse', 'astable', 'monostable', 'clock', 'beep'],
  terminals: [
    { id: 'gnd', role: 'ground', label: 'Ground (1)', at: { x: -1, y: 4 }, leaves: 'down' },
    { id: 'trigger', label: 'Trigger (2)', at: { x: -4, y: 2 }, leaves: 'left' },
    { id: 'out', label: 'Output (3)', at: { x: 4, y: 0 }, leaves: 'right' },
    { id: 'reset', label: 'Reset (4)', at: { x: 1, y: -4 }, leaves: 'up' },
    { id: 'control', label: 'Control (5)', at: { x: 1, y: 4 }, leaves: 'down' },
    { id: 'threshold', label: 'Threshold (6)', at: { x: -4, y: 0 }, leaves: 'left' },
    { id: 'discharge', label: 'Discharge (7)', at: { x: -4, y: -2 }, leaves: 'left' },
    { id: 'vcc', label: 'Supply + (8)', role: 'supply', at: { x: -1, y: -4 }, leaves: 'up' },
  ],
  ...fromModel('timer_555', {}),
  symbol: {
    bounds: { x: -4, y: -4, width: 8, height: 8 },
    conductors: [
      { d: 'M-1 4V3', from: 'gnd' },
      { d: 'M-4 2H-3', from: 'trigger' },
      { d: 'M4 0H3', from: 'out' },
      { d: 'M1 -4V-3', from: 'reset' },
      { d: 'M1 4V3', from: 'control' },
      { d: 'M-4 0H-3', from: 'threshold' },
      { d: 'M-4 -2H-3', from: 'discharge' },
      { d: 'M-1 -4V-3', from: 'vcc' },
    ],
    strokes: [{ d: 'M-3 -3H3V3H-3Z', fill: 'body' }],
    marks: [
      { text: 'dis', at: { x: -2.3, y: -2 } },
      { text: 'thr', at: { x: -2.3, y: 0 } },
      { text: 'trg', at: { x: -2.3, y: 2 } },
      { text: 'v+', at: { x: -1, y: -2.5 } },
      { text: 'rst', at: { x: 1, y: -2.5 } },
      { text: 'gnd', at: { x: -1, y: 2.5 } },
      { text: 'ctl', at: { x: 1, y: 2.5 } },
      { text: 'out', at: { x: 2.3, y: 0 } },
    ],
  },
  packageFor: () =>
    dualInLine(['gnd', 'trigger', 'out', 'reset', 'control', 'threshold', 'discharge', 'vcc']),
  explanation: {
    summary: 'Makes single pulses or a steady square wave, timed by a resistor and a capacitor.',
    howItWorks:
      'It compares a capacitor voltage with one third and two thirds of the supply. Below one third at the trigger, the output goes high. Above two thirds at the threshold, it goes low, and the discharge pin empties the capacitor. Joining trigger and threshold makes it repeat.',
    inDepth:
      'As an oscillator its frequency is 1.44 / ((R1 + 2 × R2) × C), independent of the supply, because both thresholds scale with it. A voltage on the control pin moves the thresholds and so bends the pitch, which is how simple sirens and synthesizers use it. The bipolar version draws a sharp current spike each time the output switches, so give it a capacitor across the supply.',
  },
};

export const lm386: PartDefinition = {
  type: 'lm386',
  name: 'LM386 amplifier',
  prefix: 'U',
  category: 'audio',
  keywords: ['audio amplifier', 'power amp', 'speaker', 'headphone', 'practice amp', 'chip'],
  terminals: [
    { id: 'gain1', label: 'Gain (1)', at: { x: 0, y: -4 }, leaves: 'up' },
    { id: 'in-', label: 'Input − (2)', at: { x: -4, y: -1 }, leaves: 'left' },
    { id: 'in+', label: 'Input + (3)', at: { x: -4, y: 1 }, leaves: 'left' },
    { id: 'gnd', label: 'Ground (4)', at: { x: -2, y: 4 }, leaves: 'down' },
    { id: 'out', label: 'Output (5)', at: { x: 4, y: 0 }, leaves: 'right' },
    { id: 'vs', label: 'Supply + (6)', at: { x: -2, y: -4 }, leaves: 'up' },
    { id: 'bypass', label: 'Bypass (7)', at: { x: 0, y: 4 }, leaves: 'down' },
    { id: 'gain8', label: 'Gain (8)', at: { x: 2, y: -4 }, leaves: 'up' },
  ],
  ...fromModel('lm386', {}),
  symbol: {
    bounds: { x: -4, y: -4, width: 8, height: 8 },
    conductors: [
      { d: 'M0 -4V-1.71', from: 'gain1' },
      { d: 'M-4 -1H-2.8', from: 'in-' },
      { d: 'M-4 1H-2.8', from: 'in+' },
      { d: 'M-2 4V2.77', from: 'gnd' },
      { d: 'M4 0H3.2', from: 'out' },
      { d: 'M-2 -4V-2.77', from: 'vs' },
      { d: 'M0 4V1.71', from: 'bypass' },
      { d: 'M2 -4V-.64', from: 'gain8' },
    ],
    strokes: [
      { d: 'M-2.8 -3.2L3.2 0L-2.8 3.2Z', fill: 'body' },
      { d: 'M-2.5 -1H-2M-2.5 1H-2M-2.25 .75V1.25' },
    ],
  },
  packageFor: () => dualInLine(['gain1', 'in-', 'in+', 'gnd', 'out', 'vs', 'bypass', 'gain8']),
  explanation: {
    summary: 'A small audio power amplifier. It drives a speaker from a battery.',
    howItWorks:
      'It amplifies 20 times with nothing between its gain pins, and 200 times with 10 µF between them. Its output rests at half the supply, so the speaker needs a large capacitor in series to keep the DC out.',
    inDepth:
      'With 9 V and 8 Ω it delivers about half a watt before it clips. A capacitor on the bypass pin keeps supply hum out of the input. A 10 Ω resistor and 47 nF in series across the output stop it from oscillating into a long speaker cable. Many tiny guitar practice amplifiers are little more than this chip.',
  },
};
