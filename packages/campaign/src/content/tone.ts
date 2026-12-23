import type { Skill } from '../model/types.ts';

const output = { kind: 'voltage', plus: 'input.a', minus: 'input.b' } as const;
const source = { kind: 'voltage', plus: 'player.out', minus: 'player.ref' } as const;

export const tone: Skill[] = [
  {
    id: 'take-the-edge-off',
    path: 'tone',
    title: 'Take the edge off',
    summary: 'A resistor and a capacitor let the low notes pass and hold the high ones back.',
    after: ['let-the-music-through'],
    at: { x: -6, y: -3 },
    glyph: 'M3 7h8c4 0 5 5 7 11M3 20h18M3 20V4',
    parts: [],
    challenge: {
      brief:
        'This recording hisses. The music is mostly below 1 kHz and the hiss is above it. **Turn 10 kHz down to a tenth, and leave 100 Hz alone.**',
      lesson:
        'Put a resistor in line and a capacitor from its far end to ground. For slow changes the capacitor has time to follow and does nothing. For fast ones it is nearly a wire to ground, and takes the signal with it. That is a **low-pass filter**.\n\nThe turning point is the **corner frequency**, f = 1 ÷ (2π × R × C). There, 71 % of the signal is left, which is called −3 dB. From there on, every tenfold increase in frequency leaves a tenth.\n\nIf that is not steep enough, a second filter behind the first one makes it twice as steep. But the second one loads the first, so give it ten times the resistance.',
      hints: [
        'Resistor in line, capacitor to ground, amplifier input across the capacitor.',
        'The corner should lie between 210 Hz and 1 kHz. Pick 500 Hz and calculate C for R = 1 kΩ.',
        'For the bonus, follow the first filter with a second one that has a ten times larger resistor and a ten times smaller capacitor.',
      ],
      given: [
        {
          id: 'player',
          type: 'signal-source',
          role: 'Recording',
          at: { x: 0, y: 0 },
          rotation: 90,
          params: { frequency: 1000, amplitude: 1, output_resistance: 50 },
        },
        {
          id: 'input',
          type: 'resistor',
          role: 'Amplifier input',
          at: { x: 22, y: 0 },
          rotation: 90,
          params: { resistance: 1e6 },
        },
        { id: 'ground', type: 'ground', role: 'Ground', at: { x: 0, y: 4 } },
      ],
      wired: [
        ['player.ref', 'ground.gnd'],
        ['input.b', 'player.ref'],
      ],
      tests: [
        {
          id: 'music',
          set: [{ part: 'player', param: 'frequency', value: 100 }],
          settle: 0.05,
          window: 0.05,
        },
        {
          id: 'hiss',
          set: [{ part: 'player', param: 'frequency', value: 10_000 }],
          settle: 0.02,
          window: 0.002,
        },
      ],
      goals: [
        {
          id: 'music',
          text: 'At 100 Hz, at least 90 % is left',
          test: 'music',
          measure: { quantity: 'gain', input: source, output, frequency: 100 },
          min: 0.9,
          unit: '%',
        },
        {
          id: 'hiss',
          text: 'At 10 kHz, at most 10 % is left',
          test: 'hiss',
          measure: { quantity: 'gain', input: source, output, frequency: 10_000 },
          max: 0.1,
          unit: '%',
        },
      ],
      bonuses: [
        {
          id: 'steep',
          text: 'Leave at most 1 % at 10 kHz',
          reward: 10,
          goals: [
            {
              id: 'hiss',
              test: 'hiss',
              measure: { quantity: 'gain', input: source, output, frequency: 10_000 },
              max: 0.01,
              unit: '%',
            },
          ],
        },
      ],
      reward: 25,
      solutions: {
        goals: {
          parts: {
            r: { type: 'resistor', params: { resistance: 1000 } },
            c: { type: 'capacitor', params: { capacitance: 3.3e-7 } },
          },
          wires: [
            ['player.out', 'r.a'],
            ['r.b', 'input.a'],
            ['c.a', 'input.a'],
            ['c.b', 'ground.gnd'],
          ],
        },
        bonuses: {
          parts: {
            r1: { type: 'resistor', params: { resistance: 1000 } },
            c1: { type: 'capacitor', params: { capacitance: 2.2e-7 } },
            r2: { type: 'resistor', params: { resistance: 10_000 } },
            c2: { type: 'capacitor', params: { capacitance: 2.2e-8 } },
          },
          wires: [
            ['player.out', 'r1.a'],
            ['r1.b', 'c1.a'],
            ['c1.b', 'ground.gnd'],
            ['r1.b', 'r2.a'],
            ['r2.b', 'input.a'],
            ['c2.a', 'input.a'],
            ['c2.b', 'ground.gnd'],
          ],
        },
      },
    },
  },
  {
    id: 'clear-the-mud',
    path: 'tone',
    title: 'Clear the mud',
    summary: 'Swap the two parts, and the filter holds back the low notes instead.',
    after: ['let-the-music-through'],
    at: { x: -4, y: -7 },
    glyph: 'M3 18c2-6 3-11 7-11h11M3 20h18M3 20V4',
    parts: [],
  },
  {
    id: 'find-the-note',
    path: 'tone',
    title: 'Find the note',
    summary: 'A coil and a capacitor pass energy back and forth, and favour one frequency.',
    after: ['take-the-edge-off', 'clear-the-mud'],
    at: { x: -9, y: -9 },
    glyph: 'M3 18c6 0 7-1 9-13 2 12 3 13 9 13M3 20h18',
    parts: ['inductor'],
  },
  {
    id: 'turn-it-to-taste',
    path: 'tone',
    title: 'Turn it to taste',
    summary: 'A potentiometer blends between two filters.',
    after: ['take-the-edge-off', 'clear-the-mud'],
    at: { x: -11, y: -4 },
    glyph: 'M12 5a7 7 0 1 1 0 14 7 7 0 0 1 0-14M12 12l4-5M4 20l1-1M20 20l-1-1',
    parts: [],
  },
  {
    id: 'build-tone-stack',
    path: 'tone',
    title: 'Build: tone stack',
    summary: 'Bass, middle and treble, as in a classic guitar amplifier.',
    after: ['find-the-note', 'turn-it-to-taste'],
    at: { x: -15, y: -8 },
    glyph: 'M6 4v16M12 4v16M18 4v16M4 9h4M10 14h4M16 7h4',
    parts: [],
  },
];
