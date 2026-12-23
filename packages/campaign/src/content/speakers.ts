import type { Skill } from '../model/types.ts';

const amplifier = { kind: 'voltage', plus: 'amplifier.out', minus: 'amplifier.ref' } as const;
const tweeter = { kind: 'voltage', plus: 'tweeter.plus', minus: 'tweeter.minus' } as const;

export const speakers: Skill[] = [
  {
    id: 'save-the-tweeter',
    path: 'speakers',
    title: 'Save the tweeter',
    summary: 'Small speakers break when they get bass, so keep it away from them.',
    after: ['let-the-music-through'],
    at: { x: 7, y: 3 },
    glyph: 'M4 9h4l6-5v16l-6-5H4zM17 9l4 6M21 9l-4 6',
    parts: ['loudspeaker', 'inductor'],
    challenge: {
      brief:
        'A tweeter is light and quick, which makes it good at high notes. Bass would tear it apart. **Keep 100 Hz away from it, and let 5 kHz through.**',
      lesson:
        'A speaker is a coil in a magnet, glued to a cone. To the amplifier it looks like a resistor of a few ohms, though its real **impedance** changes with frequency. With so few ohms, the capacitor that blocks the bass has to be large: C = 1 ÷ (2π × 8 Ω × f).\n\nThis is half of a **crossover**, the circuit inside every two-way speaker. The other half is a coil in line with the woofer, which keeps the treble out.\n\nA capacitor alone lets a tenth of the signal through at a tenth of the corner frequency. Add a coil across the tweeter and it becomes a hundredth, because the coil shorts out what bass is left.',
      hints: [
        'It is the filter from your coupling capacitor again, only with 8 Ω instead of 10 kΩ.',
        'With the corner at about 1.2 kHz, the capacitor comes out between 15 and 22 µF.',
        'For the bonus, add a coil of about 1 mH across the tweeter.',
      ],
      given: [
        {
          id: 'amplifier',
          type: 'signal-source',
          role: 'Amplifier',
          at: { x: 0, y: 0 },
          rotation: 90,
          params: { frequency: 1000, amplitude: 4, output_resistance: 0.1 },
        },
        {
          id: 'tweeter',
          type: 'loudspeaker',
          role: 'Tweeter',
          at: { x: 20, y: 0 },
          params: {
            re: 6.4,
            le: 0.00005,
            bl: 2.5,
            mms: 0.0004,
            fs: 900,
            qms: 2,
            sd: 0.0007,
            xmax: 0.0005,
            power_rating: 20,
          },
        },
        { id: 'ground', type: 'ground', role: 'Ground', at: { x: 0, y: 4 } },
      ],
      wired: [
        ['amplifier.ref', 'ground.gnd'],
        ['tweeter.minus', 'amplifier.ref'],
      ],
      tests: [
        {
          id: 'bass',
          set: [{ part: 'amplifier', param: 'frequency', value: 100 }],
          settle: 0.1,
          window: 0.05,
        },
        {
          id: 'treble',
          set: [{ part: 'amplifier', param: 'frequency', value: 5000 }],
          settle: 0.05,
          window: 0.004,
        },
      ],
      goals: [
        {
          id: 'bass',
          text: 'At 100 Hz, at most 10 % reaches the tweeter',
          test: 'bass',
          measure: { quantity: 'gain', input: amplifier, output: tweeter, frequency: 100 },
          max: 0.1,
          unit: '%',
        },
        {
          id: 'treble',
          text: 'At 5 kHz, at least 85 % does',
          test: 'treble',
          measure: { quantity: 'gain', input: amplifier, output: tweeter, frequency: 5000 },
          min: 0.85,
          unit: '%',
        },
      ],
      bonuses: [
        {
          id: 'second-order',
          text: 'Leave at most 2 % at 100 Hz',
          reward: 10,
          goals: [
            {
              id: 'bass',
              test: 'bass',
              measure: { quantity: 'gain', input: amplifier, output: tweeter, frequency: 100 },
              max: 0.02,
              unit: '%',
            },
          ],
        },
      ],
      reward: 25,
      solutions: {
        goals: {
          parts: { c: { type: 'capacitor', params: { capacitance: 1.8e-5 } } },
          wires: [
            ['amplifier.out', 'c.a'],
            ['c.b', 'tweeter.plus'],
          ],
        },
        bonuses: {
          parts: {
            c: { type: 'capacitor', params: { capacitance: 1.5e-5 } },
            l: { type: 'inductor', params: { inductance: 0.001, resistance: 0.2 } },
          },
          wires: [
            ['amplifier.out', 'c.a'],
            ['c.b', 'tweeter.plus'],
            ['l.a', 'tweeter.plus'],
            ['l.b', 'tweeter.minus'],
          ],
        },
      },
    },
  },
  {
    id: 'what-a-speaker-asks',
    path: 'speakers',
    title: 'What a speaker asks for',
    summary: 'Eight ohms is only a nickname. Measure what the amplifier really sees.',
    after: ['let-the-music-through'],
    at: { x: 5, y: 8 },
    glyph: 'M3 17c4 0 4-11 6-11s2 9 5 9 4-3 7-5M3 20h18',
    parts: ['loudspeaker'],
  },
  {
    id: 'share-the-work',
    path: 'speakers',
    title: 'Share the work',
    summary: 'A crossover sends each speaker the notes it is good at.',
    after: ['save-the-tweeter', 'what-a-speaker-asks'],
    at: { x: 12, y: 5 },
    glyph: 'M2 12h6M8 12l6-6h8M8 12l6 6h8',
    parts: [],
  },
  {
    id: 'push-and-pull',
    path: 'speakers',
    title: 'Push and pull',
    summary: 'One transistor pushes the cone out, the other pulls it back.',
    after: ['what-a-speaker-asks'],
    at: { x: 10, y: 10 },
    glyph: 'M12 11V3M9 6l3-3 3 3M12 13v8M9 18l3 3 3-3',
    parts: ['npn', 'pnp'],
  },
  {
    id: 'build-powered-speaker',
    path: 'speakers',
    title: 'Build: powered speaker',
    summary: 'Amplifier, crossover and two speakers, tuned by ear and by measurement.',
    after: ['share-the-work', 'push-and-pull'],
    at: { x: 16.5, y: 8.5 },
    glyph: 'M6 2h12v20H6zM12 5a2 2 0 1 0 0 4 2 2 0 0 0 0-4M12 11a4 4 0 1 0 0 8 4 4 0 0 0 0-8',
    parts: [],
  },
];
