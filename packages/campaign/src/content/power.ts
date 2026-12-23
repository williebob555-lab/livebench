import type { Skill } from '../model/types.ts';

export const power: Skill[] = [
  {
    id: 'one-way-only',
    path: 'power',
    title: 'One way only',
    summary: 'A diode lets current through in one direction.',
    after: ['let-the-music-through'],
    at: { x: -6, y: 3 },
    glyph: 'M2 12h6M16 12h6M8 7v10l8-5zM16 7v10',
    parts: ['diode'],
    challenge: {
      brief:
        'A transformer gives a voltage that changes direction 50 times a second. Electronics want it to stay on one side. **Let the load only ever see positive voltage.**',
      lesson:
        'A **diode** conducts from anode to cathode and blocks the other way. In line with an alternating voltage it lets the positive half of each wave through and cuts off the rest. That is **rectifying**.\n\nIt costs something: a silicon diode keeps about 0.7 V for itself while it conducts. Compare both sides on the scope.\n\nWith one diode, half of the time nothing arrives. Four of them, arranged as a **bridge**, turn the negative half around instead of throwing it away. Then two diodes conduct at any moment, and the loss is 1.4 V.',
      hints: [
        'One diode between the transformer and the load is enough for the goal.',
        'For the bonus, both ends of the load must be free to swap ends of the transformer. Remove the wire that joins them.',
        'Bridge: from each end of the transformer, one diode points to the top of the load, and one points to it from the bottom.',
      ],
      given: [
        {
          id: 'mains',
          type: 'signal-source',
          role: 'Transformer',
          at: { x: 0, y: 0 },
          rotation: 90,
          params: { frequency: 50, amplitude: 10, output_resistance: 1 },
        },
        {
          id: 'load',
          type: 'resistor',
          role: 'Load',
          at: { x: 20, y: 0 },
          rotation: 90,
          params: { resistance: 1000, power_rating: 1 },
        },
        { id: 'ground', type: 'ground', role: 'Ground', at: { x: 20, y: 4 } },
      ],
      wired: [
        ['load.b', 'ground.gnd'],
        ['mains.ref', 'load.b'],
      ],
      tests: [{ id: 'on', settle: 0.1, window: 0.1 }],
      goals: [
        {
          id: 'positive',
          text: 'The load never goes below −0.1 V',
          test: 'on',
          measure: {
            quantity: 'min',
            signal: { kind: 'voltage', plus: 'load.a', minus: 'load.b' },
          },
          min: -0.1,
          unit: 'V',
        },
        {
          id: 'peak',
          text: 'The peaks still reach at least 8 V',
          test: 'on',
          measure: {
            quantity: 'max',
            signal: { kind: 'voltage', plus: 'load.a', minus: 'load.b' },
          },
          min: 8,
          unit: 'V',
        },
      ],
      bonuses: [
        {
          id: 'both-halves',
          text: 'Use both halves of the wave: at least 4.5 V on average',
          reward: 10,
          goals: [
            {
              id: 'mean',
              test: 'on',
              measure: {
                quantity: 'mean',
                signal: { kind: 'voltage', plus: 'load.a', minus: 'load.b' },
              },
              min: 4.5,
              unit: 'V',
            },
          ],
        },
      ],
      reward: 25,
      solutions: {
        goals: {
          parts: { d: { type: 'diode', preset: '1N4001' } },
          wires: [
            ['mains.out', 'd.anode'],
            ['d.cathode', 'load.a'],
          ],
        },
        bonuses: {
          parts: {
            d1: { type: 'diode', preset: '1N4001' },
            d2: { type: 'diode', preset: '1N4001' },
            d3: { type: 'diode', preset: '1N4001' },
            d4: { type: 'diode', preset: '1N4001' },
          },
          removes: [['mains.ref', 'load.b']],
          wires: [
            ['mains.out', 'd1.anode'],
            ['d1.cathode', 'load.a'],
            ['mains.ref', 'd2.anode'],
            ['d2.cathode', 'load.a'],
            ['load.b', 'd3.anode'],
            ['d3.cathode', 'mains.out'],
            ['load.b', 'd4.anode'],
            ['d4.cathode', 'mains.ref'],
          ],
        },
      },
    },
  },
  {
    id: 'fill-the-gaps',
    path: 'power',
    title: 'Fill the gaps',
    summary: 'A large capacitor carries the load between the peaks.',
    after: ['one-way-only'],
    at: { x: -11, y: 2 },
    glyph: 'M2 17l4-9 4 4 4-4 4 4 4-4M2 21h20',
    parts: ['electrolytic-capacitor', 'transformer'],
  },
  {
    id: 'hold-a-voltage',
    path: 'power',
    title: 'Hold a voltage',
    summary: 'A Zener diode breaks down on purpose, always at the same voltage.',
    after: ['one-way-only'],
    at: { x: -10, y: 6 },
    glyph: 'M2 12h6M16 12h6M8 7v10l8-5zM13 7h3v10h3',
    parts: ['zener'],
  },
  {
    id: 'keep-it-steady',
    path: 'power',
    title: 'Keep it steady',
    summary: 'A regulator holds its output still whatever the load does.',
    after: ['fill-the-gaps', 'hold-a-voltage'],
    at: { x: -15, y: 4 },
    glyph: 'M6 7h12v8H6zM2 11h4M18 11h4M12 15v5M9 11h6',
    parts: ['regulator', 'fuse'],
  },
  {
    id: 'build-bench-supply',
    path: 'power',
    title: 'Build: bench supply',
    summary: 'From the wall outlet to an adjustable voltage that survives a short circuit.',
    after: ['keep-it-steady'],
    at: { x: -19.5, y: 6 },
    glyph: 'M3 6h18v12H3zM6 9h7v4H6zM17 10h1M17 14h1M6 16h7',
    parts: [],
  },
];
