import type { Skill } from '../model/types.ts';

const output = { kind: 'voltage', plus: 'input.a', minus: 'input.b' } as const;

export const distortion: Skill[] = [
  {
    id: 'clip-the-tops',
    path: 'distortion',
    title: 'Clip the tops',
    summary: 'Cut the peaks off a wave, and new notes appear above it.',
    after: ['let-the-music-through'],
    at: { x: 0, y: 0.5 },
    glyph: 'M2 12l2-5h5l3 5 2 5h5l3-5M2 4h20M2 20h20',
    parts: ['diode'],
    challenge: {
      brief:
        'Most fuzz and overdrive pedals come down to one trick. **Cut off everything beyond about 0.6 V, on both sides, but leave quiet notes clean.**',
      lesson:
        'A diode does nothing until it sees roughly half a volt, and then it conducts. Two of them from the signal to ground, one each way round, hold the wave between −0.6 and +0.6 V. The resistor in front takes the rest. This is **clipping**.\n\nA wave with flat tops is no longer a pure tone. It contains the original note plus its multiples, called **harmonics**, and that is what we hear as distortion. Look at the spectrum before and after.\n\nHow the wave is cut decides the character. Equal cuts on both sides only add odd harmonics. Different types of diodes cut at different voltages and bend more softly or sharply.',
      hints: [
        'A resistor in line, then diodes from the signal to ground.',
        'One diode only cuts one side. The other has to face the opposite way.',
        'For the bonus, two diodes in a row cut at twice the voltage.',
      ],
      given: [
        {
          id: 'guitar',
          type: 'signal-source',
          role: 'Boosted guitar',
          at: { x: 0, y: 0 },
          rotation: 90,
          params: { frequency: 440, amplitude: 3, output_resistance: 1000 },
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
        ['guitar.ref', 'ground.gnd'],
        ['input.b', 'guitar.ref'],
      ],
      tests: [
        {
          id: 'loud',
          set: [{ part: 'guitar', param: 'amplitude', value: 3 }],
          settle: 0.05,
          window: 10 / 440,
        },
        {
          id: 'quiet',
          set: [{ part: 'guitar', param: 'amplitude', value: 0.1 }],
          settle: 0.05,
          window: 10 / 440,
        },
      ],
      goals: [
        {
          id: 'top',
          text: 'Loud notes stop between +0.4 and +0.8 V',
          test: 'loud',
          measure: { quantity: 'max', signal: output },
          min: 0.4,
          max: 0.8,
          unit: 'V',
        },
        {
          id: 'bottom',
          text: 'And between −0.8 and −0.4 V',
          test: 'loud',
          measure: { quantity: 'min', signal: output },
          min: -0.8,
          max: -0.4,
          unit: 'V',
        },
        {
          id: 'quiet',
          text: 'Quiet notes stay below 2 % distortion',
          test: 'quiet',
          measure: { quantity: 'distortion', signal: output, frequency: 440 },
          max: 0.02,
          unit: '%',
        },
      ],
      bonuses: [
        {
          id: 'fuzz',
          text: 'Go for fuzz: more than 28 % distortion on loud notes',
          reward: 10,
          goals: [
            {
              id: 'loud',
              test: 'loud',
              measure: { quantity: 'distortion', signal: output, frequency: 440 },
              min: 0.28,
              unit: '%',
            },
          ],
        },
      ],
      reward: 25,
      solutions: {
        goals: {
          parts: {
            r: { type: 'resistor', params: { resistance: 4700 } },
            d1: { type: 'diode', preset: '1N4148' },
            d2: { type: 'diode', preset: '1N4148' },
          },
          wires: [
            ['guitar.out', 'r.a'],
            ['r.b', 'input.a'],
            ['input.a', 'd1.anode'],
            ['d1.cathode', 'ground.gnd'],
            ['input.a', 'd2.cathode'],
            ['d2.anode', 'ground.gnd'],
          ],
        },
      },
    },
  },
  {
    id: 'clip-one-side',
    path: 'distortion',
    title: 'Clip one side',
    summary: 'Uneven clipping adds even harmonics, which sound warmer.',
    after: ['clip-the-tops'],
    at: { x: 1, y: 0 },
    glyph: 'M2 12l2-4h5l3 4c2 9 5 9 8 0h2M2 4h20',
    parts: [],
  },
  {
    id: 'bend-it-softly',
    path: 'distortion',
    title: 'Bend it softly',
    summary: 'Diodes in the feedback of an op-amp round the peaks off instead of cutting them.',
    after: ['clip-the-tops'],
    at: { x: 1, y: 1 },
    glyph: 'M2 12c1-6 8-6 10 0s9 6 10 0',
    parts: ['opamp'],
  },
  {
    id: 'glow',
    path: 'distortion',
    title: 'Glow',
    summary: 'A vacuum tube bends the wave gently on one side and hard on the other.',
    after: ['clip-one-side', 'bend-it-softly'],
    at: { x: 2, y: 0 },
    glyph: 'M7 20V9a5 5 0 0 1 10 0v11zM9 9h6M9 13h2M13 13h2M10 17h4',
    parts: ['triode'],
  },
  {
    id: 'build-overdrive',
    path: 'distortion',
    title: 'Build: overdrive pedal',
    summary: 'Drive, tone and level, from a 9 V battery. Play your guitar through it.',
    after: ['clip-one-side', 'bend-it-softly'],
    at: { x: 2, y: 1 },
    glyph: 'M6 2h12v20H6zM9 6h1M14 6h1M12 14a2 2 0 1 0 0 4 2 2 0 0 0 0-4',
    parts: [],
  },
];
