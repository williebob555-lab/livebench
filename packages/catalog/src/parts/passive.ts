import type { PartDefinition, TerminalDefinition } from '../types.ts';

const twoTerminals: TerminalDefinition[] = [
  { id: 'a', label: 'A', at: { x: -2, y: 0 }, leaves: 'left' },
  { id: 'b', label: 'B', at: { x: 2, y: 0 }, leaves: 'right' },
];

export const resistor: PartDefinition = {
  type: 'resistor',
  name: 'Resistor',
  prefix: 'R',
  category: 'passive',
  keywords: ['ohm', 'resistance', 'limit current'],
  terminals: twoTerminals,
  params: [
    {
      kind: 'number',
      id: 'resistance',
      label: 'Resistance',
      help: 'Higher resistance lets less current through for the same voltage.',
      unit: 'Ω',
      default: 1000,
      min: 1e-3,
      max: 1e9,
      scale: 'log',
      series: 'E24',
    },
  ],
  symbol: {
    bounds: { x: -2, y: -0.6, width: 4, height: 1.2 },
    conductors: [
      { d: 'M-2 0H-1.2L-1 -.5L-.6 .5L-.2 -.5L.2 .5L.6 -.5L1 .5L1.2 0H2', from: 'a', to: 'b' },
    ],
  },
  explanation: {
    summary: 'Limits current. The voltage across it is proportional to the current through it.',
    howItWorks:
      "Ohm's law: V = I × R. With 5 V across 1 kΩ, 5 mA flows. The energy becomes heat, at P = V × I.",
    inDepth:
      'Real resistors have a power rating, a tolerance and a temperature coefficient. They also produce thermal noise with an RMS voltage of √(4kTRB), which is why low-noise audio inputs keep resistances low.',
  },
  label: ['resistance'],
  simulation: { kind: 'model', model: 'resistor' },
};

export const capacitor: PartDefinition = {
  type: 'capacitor',
  name: 'Capacitor',
  prefix: 'C',
  category: 'passive',
  keywords: ['farad', 'filter', 'coupling', 'decoupling', 'smoothing'],
  terminals: twoTerminals,
  params: [
    {
      kind: 'number',
      id: 'capacitance',
      label: 'Capacitance',
      help: 'Higher capacitance stores more charge and changes voltage more slowly.',
      unit: 'F',
      default: 1e-6,
      min: 1e-13,
      max: 1,
      scale: 'log',
      series: 'E12',
    },
  ],
  symbol: {
    bounds: { x: -2, y: -1, width: 4, height: 2 },
    conductors: [
      { d: 'M-2 0H-.25', from: 'a' },
      { d: 'M2 0H.25', from: 'b' },
    ],
    strokes: [{ d: 'M-.25 -1V1M.25 -1V1', weight: 'heavy' }],
  },
  explanation: {
    summary: 'Stores charge. It blocks steady voltage and passes changes.',
    howItWorks:
      'Current flows only while the voltage is changing: I = C × dV/dt. Fast changes pass easily and slow ones hardly at all, which makes it the basis of filters and lets audio through while blocking DC.',
    inDepth:
      'For a sine wave the impedance is 1/(2πfC) and the current leads the voltage by 90°. With a resistor R it forms a filter whose corner frequency is 1/(2πRC). Real capacitors add series resistance and leakage.',
  },
  label: ['capacitance'],
  simulation: { kind: 'model', model: 'capacitor' },
};

export const inductor: PartDefinition = {
  type: 'inductor',
  name: 'Inductor',
  prefix: 'L',
  category: 'passive',
  keywords: ['henry', 'coil', 'choke', 'crossover'],
  terminals: twoTerminals,
  params: [
    {
      kind: 'number',
      id: 'inductance',
      label: 'Inductance',
      help: 'Higher inductance resists changes in current more strongly.',
      unit: 'H',
      default: 1e-3,
      min: 1e-9,
      max: 1000,
      scale: 'log',
      series: 'E12',
    },
  ],
  symbol: {
    bounds: { x: -2, y: -0.6, width: 4, height: 1 },
    conductors: [
      {
        from: 'a',
        to: 'b',
        d: 'M-2 0H-1.2A.33 .36 0 0 1 -.6 0A.33 .36 0 0 1 0 0A.33 .36 0 0 1 .6 0A.33 .36 0 0 1 1.2 0H2',
      },
    ],
  },
  explanation: {
    summary: 'Stores energy in a magnetic field. It passes steady current and resists changes.',
    howItWorks:
      'The voltage across it depends on how fast the current changes: V = L × dI/dt. Low frequencies pass and high ones are held back, which is how a crossover keeps treble out of a woofer.',
    inDepth:
      'For a sine wave the impedance is 2πfL and the current lags the voltage by 90°. Interrupting the current suddenly produces a large voltage spike, so relays and motors need a diode across them. Real coils have wire resistance and saturating cores.',
  },
  label: ['inductance'],
  simulation: { kind: 'model', model: 'inductor' },
};
