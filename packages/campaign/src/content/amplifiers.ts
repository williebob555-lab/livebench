import type { Skill } from '../model/types.ts';

export const amplifiers: Skill[] = [
  {
    id: 'small-moves-big',
    path: 'amplifiers',
    title: 'Small moves big',
    summary: 'In a transistor, a small current controls a large one.',
    after: ['let-the-music-through'],
    at: { x: 0, y: 0 },
    glyph: 'M3 12h7M10 6v12M10 9l7-4M10 15l7 4M17 5V2M17 19v3M13 19l4 0-2-3.5',
    parts: ['npn', 'voltage-source'],
    challenge: {
      brief:
        'A control signal of 3.3 V can only give a few milliamps. The lamp needs 100 mA at 12 V. **Let the small signal switch the lamp.**',
      lesson:
        'A **transistor** has three legs. A small current into the **base** lets a much larger one flow from **collector** to **emitter**, often a hundred times larger. The ratio is called **β**, or current gain.\n\nThe base behaves like a diode to the emitter: it takes about 0.7 V and then as much current as it can get. So it needs a resistor, just like your LED did.\n\nFor switching, give the base several times more than β asks for. The transistor then **saturates**: almost no voltage is left across it, and it stays cool. Something in between is what an amplifier uses, and there the transistor gets warm.',
      hints: [
        'Lamp between 12 V and the collector, emitter to ground, control signal to the base.',
        'The base takes 0.7 V. For 3 mA, the resistor needs (3.3 V − 0.7 V) ÷ 3 mA.',
        'The lamp takes far more than 100 mA for a moment while it is cold. A 2N2222 can handle that.',
        'For the bonus, let one transistor feed the base of another.',
      ],
      given: [
        {
          id: 'supply',
          type: 'voltage-source',
          role: 'Supply',
          at: { x: 24, y: 0 },
          rotation: 90,
          params: { voltage: 12 },
        },
        {
          id: 'control',
          type: 'voltage-source',
          role: 'Control signal',
          at: { x: 0, y: 4 },
          rotation: 90,
          params: { voltage: 3.3 },
        },
        {
          id: 'lamp',
          type: 'lamp',
          role: 'Lamp',
          at: { x: 14, y: -4 },
          rotation: 90,
          params: { voltage: 12, power: 1.2 },
        },
        { id: 'ground', type: 'ground', role: 'Ground', at: { x: 14, y: 8 } },
      ],
      wired: [
        ['supply.minus', 'ground.gnd'],
        ['control.minus', 'ground.gnd'],
        ['supply.plus', 'lamp.a'],
      ],
      tests: [
        {
          id: 'on',
          set: [{ part: 'control', param: 'voltage', value: 3.3 }],
          begin: 'power_on',
          settle: 1,
          window: 0.1,
        },
        {
          id: 'off',
          set: [{ part: 'control', param: 'voltage', value: 0 }],
          begin: 'power_on',
          settle: 1,
          window: 0.1,
        },
      ],
      goals: [
        {
          id: 'lit',
          text: 'The lamp is bright while the control signal is on',
          test: 'on',
          measure: {
            quantity: 'mean',
            signal: { kind: 'state', part: 'lamp', state: 'brightness' },
          },
          min: 0.7,
          unit: '%',
        },
        {
          id: 'dark',
          text: 'The lamp is dark while it is off',
          test: 'off',
          measure: {
            quantity: 'max',
            signal: { kind: 'state', part: 'lamp', state: 'brightness' },
          },
          max: 0.01,
          unit: '%',
        },
        {
          id: 'control',
          text: 'The control signal gives at most 5 mA',
          test: 'on',
          measure: { quantity: 'mean', signal: { kind: 'current', into: 'control.minus' } },
          max: 0.005,
          unit: 'A',
        },
      ],
      bonuses: [
        {
          id: 'feather',
          text: 'Do it with less than 0.2 mA of control current',
          reward: 10,
          goals: [
            {
              id: 'control',
              test: 'on',
              measure: { quantity: 'mean', signal: { kind: 'current', into: 'control.minus' } },
              max: 0.0002,
              unit: 'A',
            },
          ],
        },
      ],
      reward: 25,
      solutions: {
        goals: {
          parts: {
            q: { type: 'npn', preset: '2N2222' },
            r: { type: 'resistor', params: { resistance: 820 } },
          },
          wires: [
            ['control.plus', 'r.a'],
            ['r.b', 'q.base'],
            ['q.emitter', 'ground.gnd'],
            ['q.collector', 'lamp.b'],
          ],
        },
        bonuses: {
          parts: {
            q1: { type: 'npn', preset: '2N3904' },
            q2: { type: 'npn', preset: '2N2222' },
            r: { type: 'resistor', params: { resistance: 12_000 } },
          },
          wires: [
            ['control.plus', 'r.a'],
            ['r.b', 'q1.base'],
            ['q1.emitter', 'q2.base'],
            ['q1.collector', 'lamp.b'],
            ['q2.emitter', 'ground.gnd'],
            ['q2.collector', 'lamp.b'],
          ],
        },
      },
    },
  },
  {
    id: 'gain-you-can-trust',
    path: 'amplifiers',
    title: 'Gain you can trust',
    summary: 'An op-amp with feedback amplifies by exactly what two resistors say.',
    after: ['let-the-music-through'],
    at: { x: 0, y: 1 },
    glyph: 'M6 4v16l13-8zM2 8h4M2 16h4M19 12h3',
    parts: ['opamp'],
  },
  {
    id: 'make-it-bigger',
    path: 'amplifiers',
    title: 'Make it bigger',
    summary: 'Hold a transistor halfway open, and it copies a small wave as a large one.',
    after: ['small-moves-big'],
    at: { x: 1, y: 0 },
    glyph: 'M2 12c1-2 2-2 3 0s2 2 3 0M10 12h2M13 12c1.5-9 3-9 4.5 0s3 9 4.5 0',
    parts: ['pnp'],
  },
  {
    id: 'push-harder',
    path: 'amplifiers',
    title: 'Push harder',
    summary: 'A follower adds no voltage, only the strength to drive a real load.',
    after: ['small-moves-big', 'gain-you-can-trust'],
    at: { x: 1, y: 1 },
    glyph: 'M3 8h10M3 12h16M3 16h10M15 8l4 4-4 4',
    parts: [],
  },
  {
    id: 'build-headphone-amp',
    path: 'amplifiers',
    title: 'Build: headphone amp',
    summary: 'Clean, quiet and strong enough for 32 Ω. Plug your own music into it.',
    after: ['make-it-bigger', 'push-harder'],
    at: { x: 2, y: 0.5 },
    glyph: 'M4 15v-3a8 8 0 0 1 16 0v3M4 14h3v6H4zM17 14h3v6h-3z',
    parts: [],
  },
];
