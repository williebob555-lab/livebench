import type { GivenPart, Skill, Solution } from '../model/types.ts';
import { ground, signalSource, supply, voltage } from './bench.ts';

const amplifier = { kind: 'voltage', plus: 'amplifier.out', minus: 'amplifier.ref' } as const;
const tweeter = { kind: 'voltage', plus: 'tweeter.plus', minus: 'tweeter.minus' } as const;

const woofer = voltage('woofer.plus', 'woofer.minus');

const wooferPart = (y: number, x = 24): GivenPart => ({
  id: 'woofer',
  type: 'loudspeaker',
  role: 'Woofer',
  at: { x, y },
  preset: '6.5 inch woofer',
});

const tweeterPart = (y: number, x = 24): GivenPart => ({
  id: 'tweeter',
  type: 'loudspeaker',
  role: 'Tweeter',
  at: { x, y },
  preset: '1 inch tweeter',
});

/** Second order for the tweeter. The woofer gets a coil, and with `steep` also a capacitor. */
const crossover = (from: `${string}.${string}`, steep: boolean): Solution => ({
  parts: {
    c: { type: 'capacitor', params: { capacitance: 1e-5 } },
    lt: { type: 'inductor', params: { inductance: 0.0005, resistance: 0.2 } },
    lw: { type: 'inductor', params: { inductance: 0.001, resistance: 0.3 } },
    ...(steep && { cw: { type: 'capacitor', params: { capacitance: 1.5e-5 } } }),
  },
  wires: [
    [from, 'c.a'],
    ['c.b', 'tweeter.plus'],
    ['lt.a', 'tweeter.plus'],
    ['lt.b', 'tweeter.minus'],
    [from, 'lw.a'],
    ['lw.b', 'woofer.plus'],
    ...((steep
      ? [
          ['cw.a', 'woofer.plus'],
          ['cw.b', 'woofer.minus'],
        ]
      : []) as Solution['wires']),
  ],
});

const pushPull: Solution['parts'] = {
  q1: { type: 'npn', preset: 'TIP41C' },
  q2: { type: 'pnp', preset: 'TIP42C' },
};

/** The same two on heat sinks. */
const cooledPushPull: Solution['parts'] = {
  q1: { type: 'npn', preset: 'TIP41C', params: { case_to_ambient: 8 } },
  q2: { type: 'pnp', preset: 'TIP42C', params: { case_to_ambient: 8 } },
};

const heatSink =
  'On its own, a TIP41C gets rid of about 2 W. For more it needs a heat sink: select the transistor and lower "Heat path, case to air" to 8 K/W.';

export const speakers: Skill[] = [
  {
    id: 'save-the-tweeter',
    path: 'speakers',
    title: 'Save the tweeter',
    summary: 'Small speakers break when they get bass, so keep it away from them.',
    after: ['let-the-music-through'],
    at: { x: 8.5, y: 4.2 },
    picture: [{ type: 'loudspeaker', scale: 0.72 }],
    parts: ['loudspeaker', 'inductor'],
    challenge: {
      brief:
        'A tweeter is light and quick, which makes it good at high notes. Loud bass would destroy it. **Keep 100 Hz away from it, and let 5 kHz through.**',
      lesson:
        'A speaker is a coil in a magnet, glued to a cone. To the amplifier it looks like a resistor of a few ohms, though its real **impedance** changes with frequency. With so few ohms, the capacitor that blocks the bass has to be large: C = 1 ÷ (2π × 8 Ω × f).\n\nThis is half of a **crossover**, the circuit inside every two-way speaker. The other half is a coil in line with the woofer, which keeps the treble out.\n\nA capacitor alone lets a tenth of the signal through at a tenth of the corner frequency. Add a coil across the tweeter and it becomes a hundredth, because the coil shorts out what bass is left.',
      hints: [
        'It is the filter from your coupling capacitor again, only with 8 Ω instead of 10 kΩ.',
        'With the corner at about 1.2 kHz, the capacitor comes out between 15 and 22 µF.',
        'For the bonus, add a coil of about 1 mH across the tweeter.',
      ],
      debrief: {
        shown:
          'One capacitor stands between a tweeter and its end. Many cheap speakers have exactly one, and nothing else.',
        tries: [
          'Watch the cone at 100 Hz, with the capacitor and without it.',
          'Set the amplifier to 1 kHz, close to the corner, and see how much still gets through.',
        ],
        real: "Use a film capacitor, or an electrolytic one marked bipolar. An ordinary electrolytic one does not survive a speaker's alternating voltage for long.",
      },
      listen: [{ signal: 'tweeter.plus', loudest: 4 }],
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
          preset: '1 inch tweeter',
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
          text: 'At 100 Hz, the tweeter gets at most 10 % of the amplifier’s voltage.',
          test: 'bass',
          measure: { quantity: 'gain', input: amplifier, output: tweeter, frequency: 100 },
          max: 0.1,
          unit: '%',
        },
        {
          id: 'treble',
          text: 'At 5 kHz, the tweeter gets at least 85 % of the amplifier’s voltage.',
          test: 'treble',
          measure: { quantity: 'gain', input: amplifier, output: tweeter, frequency: 5000 },
          min: 0.85,
          unit: '%',
        },
      ],
      bonuses: [
        {
          id: 'second-order',
          text: 'At 100 Hz, the tweeter gets at most 2 % of the amplifier’s voltage.',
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
    at: { x: 6.5, y: 10.5 },
    picture: [{ type: 'loudspeaker' }],
    parts: ['loudspeaker', 'inductor'],
    challenge: {
      brief:
        "The label says 8 Ω, but this speaker asks for less and less current as the notes get higher. Some amplifiers don't like that. **Make it look the same at 10 kHz as at 1 kHz.**",
      lesson:
        "A speaker's **impedance** is what the amplifier feels, and it is different for every note. The voice coil is a coil after all, so its impedance climbs with frequency. At the bottom there is a second surprise: at its **resonance** the cone swings so willingly that it generates a voltage of its own, and pushes back against the amplifier. There the impedance can be five times the number on the label.\n\nYou can balance the climb. A resistor and a capacitor in a row, across the speaker, take exactly the current that the coil refuses. This is called a **Zobel network**. Take R close to the resistance of the voice coil, and C = L ÷ R².\n\nIt matters for crossovers, which are calculated for a fixed number of ohms, and it keeps some amplifiers from oscillating.",
      hints: [
        'Connect the speaker to the amplifier and compare the current at 1 kHz and 10 kHz.',
        'Then a resistor and a capacitor in a row, across the speaker.',
        'The voice coil has 6.4 Ω and 0.5 mH, so C = 0.0005 ÷ 6.4², about 12 µF.',
        'For the bonus, balance the resonance with a coil, a capacitor and a resistor in a row: about 12 mH, 800 µF and 7 Ω in total.',
      ],
      debrief: {
        shown:
          'You measured what the label hides, and evened it out with two parts. Many power amplifiers have the same pair at their output, to stay calm.',
        tries: [
          'Set the amplifier to 50 Hz and look at the current. At its resonance the speaker hardly takes any.',
          'Take your network away and compare 1 kHz with 10 kHz.',
        ],
        real: 'To measure it on a real speaker, put 10 Ω in line and compare the voltages across the resistor and the speaker with your scope. The resistor of the network needs a few watts.',
      },
      listen: [{ signal: 'woofer.plus', loudest: 1 }],
      given: [
        signalSource(
          'amplifier',
          'Amplifier',
          { x: 0, y: 0 },
          { frequency: 1000, amplitude: 1, output_resistance: 0.05 },
        ),
        wooferPart(1),
        ground({ x: 0, y: 4 }),
      ],
      wired: [
        ['amplifier.ref', 'ground.gnd'],
        ['woofer.minus', 'amplifier.ref'],
      ],
      tests: [
        {
          id: 'middle',
          set: [{ part: 'amplifier', param: 'frequency', value: 1000 }],
          settle: 0.1,
          window: 0.01,
        },
        {
          id: 'high',
          set: [{ part: 'amplifier', param: 'frequency', value: 10000 }],
          settle: 0.1,
          window: 0.001,
        },
        {
          id: 'resonance',
          set: [{ part: 'amplifier', param: 'frequency', value: 50 }],
          settle: 1,
          window: 0.1,
        },
      ],
      goals: [
        {
          id: 'middle',
          text: 'At 1 kHz, the amplifier gives 0.25 to 0.4 A from peak to peak.',
          test: 'middle',
          measure: { quantity: 'peak_to_peak', signal: { kind: 'current', into: 'amplifier.ref' } },
          min: 0.25,
          max: 0.4,
          unit: 'A',
        },
        {
          id: 'high',
          text: 'At 10 kHz, the amplifier also gives 0.25 to 0.4 A from peak to peak.',
          test: 'high',
          measure: { quantity: 'peak_to_peak', signal: { kind: 'current', into: 'amplifier.ref' } },
          min: 0.25,
          max: 0.4,
          unit: 'A',
        },
        {
          id: 'sound',
          text: 'At 1 kHz, the woofer gets at least 1.8 V from peak to peak.',
          test: 'middle',
          measure: { quantity: 'peak_to_peak', signal: woofer },
          min: 1.8,
          unit: 'V',
        },
      ],
      bonuses: [
        {
          id: 'resonance',
          text: 'At 50 Hz, the woofer’s resonance, the amplifier also gives 0.25 to 0.4 A from peak to peak.',
          reward: 15,
          goals: [
            {
              id: 'resonance',
              test: 'resonance',
              measure: {
                quantity: 'peak_to_peak',
                signal: { kind: 'current', into: 'amplifier.ref' },
              },
              min: 0.25,
              max: 0.4,
              unit: 'A',
            },
          ],
        },
      ],
      reward: 30,
      solutions: {
        goals: {
          parts: {
            r: { type: 'resistor', params: { resistance: 6.8 } },
            c: { type: 'capacitor', params: { capacitance: 1.2e-5 } },
          },
          wires: [
            ['amplifier.out', 'woofer.plus'],
            ['r.a', 'woofer.plus'],
            ['r.b', 'c.a'],
            ['c.b', 'woofer.minus'],
          ],
        },
        bonuses: {
          parts: {
            r: { type: 'resistor', params: { resistance: 6.8 } },
            c: { type: 'capacitor', params: { capacitance: 1.2e-5 } },
            r2: { type: 'resistor', params: { resistance: 6.8 } },
            l: { type: 'inductor', params: { inductance: 0.0125, resistance: 0.7 } },
            c2: { type: 'capacitor', params: { capacitance: 8e-4 } },
          },
          wires: [
            ['amplifier.out', 'woofer.plus'],
            ['r.a', 'woofer.plus'],
            ['r.b', 'c.a'],
            ['c.b', 'woofer.minus'],
            ['r2.a', 'woofer.plus'],
            ['r2.b', 'l.a'],
            ['l.b', 'c2.a'],
            ['c2.b', 'woofer.minus'],
          ],
        },
      },
    },
  },
  {
    id: 'share-the-work',
    path: 'speakers',
    title: 'Share the work',
    summary: 'A crossover sends each speaker the notes it is good at.',
    after: ['save-the-tweeter', 'what-a-speaker-asks'],
    at: { x: 15, y: 6.5 },
    picture: [{ type: 'inductor' }, { type: 'capacitor', params: { capacitance: 1e-5 } }],
    parts: ['loudspeaker', 'inductor'],
    challenge: {
      brief:
        'The woofer is strong but slow, the tweeter quick but fragile. **Send the low notes to one and the high notes to the other.**',
      lesson:
        'A **crossover** is two filters that start from the same point. The tweeter gets its capacitor, as before. The woofer gets the opposite: a coil in line, which lets the bass through and holds the treble back.\n\nWhere the two meet is the **crossover frequency**. Both speakers play there together, so their sound adds up. That is also where most of the art lies: the filters shift the timing of the waves, and if they do it differently, the two speakers can work against each other in that region.\n\nWith one part per speaker, each filter falls gently. With two parts, twice as steep: a coil across the tweeter, a capacitor across the woofer.',
      hints: [
        'Both branches start at the amplifier: a capacitor to the tweeter, a coil to the woofer.',
        'Take 10 µF for the tweeter and 1 mH for the woofer.',
        'If too much bass reaches the tweeter, put 0.5 mH across it.',
        'For the bonus, put about 15 µF across the woofer.',
      ],
      debrief: {
        shown:
          'Each speaker now gets what it is good at. Open any two-way speaker, and you will find these parts on a small board behind the terminals.',
        tries: [
          'Connect your speakers: the woofer plays on the left and the tweeter on the right. Sweep the note upwards and hear it change sides.',
          'Go to the crossover frequency and compare how much each one gets.',
          'Take out the coil across the tweeter, or put one in, and turn the note down to 200 Hz. The coil gives the bass a way around the tweeter.',
        ],
        real: 'The coils carry the full current of the speaker, so they need thick wire. The small ones that look like resistors would overheat.',
      },
      listen: [
        { signal: 'woofer.plus', loudest: 3, side: 'left' },
        { signal: 'tweeter.plus', loudest: 3, side: 'right' },
      ],
      given: [
        signalSource(
          'amplifier',
          'Amplifier',
          { x: 0, y: 0 },
          { frequency: 1000, amplitude: 3, output_resistance: 0.05 },
        ),
        tweeterPart(-7),
        wooferPart(1),
        ground({ x: 0, y: 4 }),
      ],
      wired: [
        ['amplifier.ref', 'ground.gnd'],
        ['woofer.minus', 'amplifier.ref'],
        ['tweeter.minus', 'woofer.minus'],
      ],
      tests: [
        {
          id: 'bass',
          set: [{ part: 'amplifier', param: 'frequency', value: 100 }],
          settle: 0.3,
          window: 0.05,
        },
        {
          id: 'treble',
          set: [{ part: 'amplifier', param: 'frequency', value: 8000 }],
          settle: 0.1,
          window: 0.0025,
        },
        {
          id: 'middle',
          set: [{ part: 'amplifier', param: 'frequency', value: 1500 }],
          settle: 0.1,
          window: 0.01,
        },
      ],
      goals: [
        {
          id: 'woofer-bass',
          text: 'At 100 Hz, the woofer gets at least 85 % of the amplifier’s voltage.',
          test: 'bass',
          measure: { quantity: 'gain', input: amplifier, output: woofer, frequency: 100 },
          min: 0.85,
          unit: '%',
        },
        {
          id: 'tweeter-bass',
          text: 'At 100 Hz, the tweeter gets at most 5 % of it.',
          test: 'bass',
          measure: { quantity: 'gain', input: amplifier, output: tweeter, frequency: 100 },
          max: 0.05,
          unit: '%',
        },
        {
          id: 'tweeter-treble',
          text: 'At 8 kHz, the tweeter gets at least 85 % of the amplifier’s voltage.',
          test: 'treble',
          measure: { quantity: 'gain', input: amplifier, output: tweeter, frequency: 8000 },
          min: 0.85,
          unit: '%',
        },
        {
          id: 'woofer-treble',
          text: 'At 8 kHz, the woofer gets at most 40 % of it.',
          test: 'treble',
          measure: { quantity: 'gain', input: amplifier, output: woofer, frequency: 8000 },
          max: 0.4,
          unit: '%',
        },
        {
          id: 'middle',
          text: 'At 1.5 kHz, where they meet, both get at least 45 % of the amplifier’s voltage.',
          test: 'middle',
          measure: {
            woofer: { quantity: 'gain', input: amplifier, output: woofer, frequency: 1500 },
            tweeter: { quantity: 'gain', input: amplifier, output: tweeter, frequency: 1500 },
          },
          min: 0.45,
          unit: '%',
        },
      ],
      bonuses: [
        {
          id: 'steep',
          text: 'At 8 kHz, the woofer gets at most 5 % of the amplifier’s voltage.',
          reward: 10,
          goals: [
            {
              id: 'woofer',
              test: 'treble',
              measure: { quantity: 'gain', input: amplifier, output: woofer, frequency: 8000 },
              max: 0.05,
              unit: '%',
            },
          ],
        },
      ],
      reward: 30,
      solutions: {
        goals: crossover('amplifier.out', false),
        bonuses: crossover('amplifier.out', true),
      },
    },
  },
  {
    id: 'push-and-pull',
    path: 'speakers',
    title: 'Push and pull',
    summary: 'One transistor pushes the cone out, the other pulls it back.',
    after: ['what-a-speaker-asks'],
    at: { x: 13, y: 12.5 },
    picture: [
      { type: 'npn', preset: 'TIP41C' },
      { type: 'pnp', preset: 'TIP42C' },
    ],
    parts: ['npn', 'pnp', 'loudspeaker', 'diode', 'voltage-source'],
    challenge: {
      brief:
        'This preamp has the voltage for a loud speaker, but not the current. **Add two power transistors, one that pushes and one that pulls.** Small ones burn at this current: choose the type in the inspector.',
      lesson:
        'A **transistor** lets a small current at its base control a large one. A speaker needs current in both directions, so it takes two kinds. An **NPN** transistor from the positive supply pushes, and a **PNP** from the negative supply pulls. Both follow the same input, and each rests while the other works. This is **class B**, and it wastes far less than a stage that is always on.\n\nIt has one famous flaw. Neither transistor does anything until its base is 0.65 V away from zero, so the wave has a flat step where they hand over. This **crossover distortion** is worst on quiet notes, exactly where you hear it most.\n\nThe cure is to keep both of them just barely awake. Two diodes between the bases hold them 1.3 V apart, so that one starts before the other stops. That is **class AB**, and nearly every audio amplifier works this way.',
      hints: [
        'NPN: collector to +12 V. PNP: collector to −12 V. Both emitters to the speaker.',
        'The transistors have to carry half an ampere: choose TIP41C and TIP42C, not the small ones.',
        'Both bases to the preamp is enough for the goals. Look at the wave near zero on the scope.',
        'For the bonus: a 470 Ω resistor from each supply to its base, two diodes in a row between the bases, and the preamp in the middle of the diodes. Add 0.5 Ω at each emitter.',
        heatSink,
      ],
      debrief: {
        shown:
          'Two transistors took turns and moved a speaker that one op-amp could never move. Nearly every amplifier you have heard ends like this.',
        tries: [
          'Turn the preamp down to 1 V. The flat step stays the same size, so it takes up more of the wave and sounds much worse.',
          'Slow time down near zero and watch one transistor hand over to the other.',
        ],
        real: 'The TIP41C and the TIP42C have a metal tab, and both need a heat sink. The tab is joined to the collector, so the two must not touch each other or share a sink without insulation. Limit the current on your supply to about 1 A for the first test.',
      },
      listen: [{ signal: 'woofer.plus', loudest: 4 }],
      given: [
        signalSource(
          'preamp',
          'Preamp',
          { x: 0, y: 0 },
          { frequency: 1000, amplitude: 4, output_resistance: 47 },
        ),
        supply('positive', '+12 V supply', { x: 8, y: 0 }, { voltage: 12 }),
        supply('negative', '−12 V supply', { x: 8, y: 8 }, { voltage: 12 }),
        wooferPart(1, 30),
        ground({ x: 0, y: 4 }),
      ],
      wired: [
        ['preamp.ref', 'ground.gnd'],
        ['positive.minus', 'preamp.ref'],
        ['negative.plus', 'positive.minus'],
        ['woofer.minus', 'positive.minus'],
      ],
      tests: [{ id: 'on', settle: 0.3, window: 0.01 }],
      goals: [
        {
          id: 'loud',
          text: 'The woofer gets at least 5 V from peak to peak.',
          test: 'on',
          measure: { quantity: 'peak_to_peak', signal: woofer },
          min: 5,
          unit: 'V',
        },
        {
          id: 'clean',
          text: 'The distortion at the woofer is at most 12 %.',
          test: 'on',
          measure: { quantity: 'distortion', signal: woofer, frequency: 1000 },
          max: 0.12,
          unit: '%',
        },
        {
          id: 'centred',
          text: 'The steady voltage across the woofer is at most 50 mV.',
          test: 'on',
          measure: { quantity: 'mean', signal: woofer },
          min: -0.05,
          max: 0.05,
          unit: 'V',
        },
      ],
      bonuses: [
        {
          id: 'clean',
          text: 'The distortion at the woofer is at most 1 %.',
          reward: 15,
          goals: [
            {
              id: 'clean',
              test: 'on',
              measure: { quantity: 'distortion', signal: woofer, frequency: 1000 },
              max: 0.01,
              unit: '%',
            },
          ],
        },
      ],
      reward: 30,
      solutions: {
        goals: {
          parts: pushPull,
          wires: [
            ['preamp.out', 'q1.base'],
            ['preamp.out', 'q2.base'],
            ['positive.plus', 'q1.collector'],
            ['negative.minus', 'q2.collector'],
            ['q1.emitter', 'woofer.plus'],
            ['q2.emitter', 'woofer.plus'],
          ],
        },
        bonuses: {
          parts: {
            ...cooledPushPull,
            d1: { type: 'diode', preset: '1N4148' },
            d2: { type: 'diode', preset: '1N4148' },
            r1: { type: 'resistor', params: { resistance: 470, power_rating: 1 } },
            r2: { type: 'resistor', params: { resistance: 470, power_rating: 1 } },
            e1: { type: 'resistor', params: { resistance: 0.5, power_rating: 1 } },
            e2: { type: 'resistor', params: { resistance: 0.5, power_rating: 1 } },
          },
          wires: [
            ['positive.plus', 'q1.collector'],
            ['negative.minus', 'q2.collector'],
            ['positive.plus', 'r1.a'],
            ['r1.b', 'q1.base'],
            ['q1.base', 'd1.anode'],
            ['d1.cathode', 'preamp.out'],
            ['preamp.out', 'd2.anode'],
            ['d2.cathode', 'q2.base'],
            ['q2.base', 'r2.a'],
            ['r2.b', 'negative.minus'],
            ['q1.emitter', 'e1.a'],
            ['e1.b', 'woofer.plus'],
            ['q2.emitter', 'e2.a'],
            ['e2.b', 'woofer.plus'],
          ],
        },
      },
    },
  },
  {
    id: 'build-powered-speaker',
    path: 'speakers',
    title: 'Build: powered speaker',
    summary: 'Amplifier, crossover and two speakers, tuned by ear and by measurement.',
    after: ['share-the-work', 'push-and-pull'],
    at: { x: 20.5, y: 10.5 },
    picture: 'powered-speaker',
    parts: [
      'npn',
      'pnp',
      'opamp',
      'loudspeaker',
      'inductor',
      'diode',
      'electrolytic-capacitor',
      'voltage-source',
    ],
    challenge: {
      brief:
        'The box that turns a phone into a sound system. **An amplifier, a crossover and two speakers, all yours.** When it works, connect your own music and listen.',
      lesson:
        'Everything on this path comes together. New is the **op-amp**, which moves its output until its two inputs are equal. Send it a fraction of the output, and it amplifies by exactly that ratio: 1 + R2 ÷ R1. Two transistors add the strength, and the crossover follows behind them.\n\nThe important wire is the **feedback**. Take it from the emitters of the transistors, where the speaker is connected, and not from the output of the op-amp. Then the op-amp sees the gap between the transistors as an error and jumps across it. What was 10 % distortion becomes a fraction of a percent.\n\nThe op-amp has to be fast for that. The gap lasts only microseconds, and at high notes there is less time and less spare gain. That is why real amplifiers combine both cures: feedback, and diodes that keep the transistors awake.',
      hints: [
        'Op-amp with a gain of about 14: 1 kΩ to ground and 13 kΩ as feedback.',
        'Its output drives both bases. TIP41C to +12 V, TIP42C to −12 V.',
        'Take the feedback from the emitters.',
        'Then the crossover from "Share the work", starting at the emitters.',
        heatSink,
        'For the bonuses, keep the transistors awake: two diodes between the bases, 2.2 kΩ from +12 V to the upper one, and the op-amp at the lower one. 47 µF across the diodes passes the fast changes. A resistor of 2.2 Ω at each emitter keeps the resting current small.',
      ],
      debrief: {
        shown:
          'Amplifier, crossover and speakers, working as one. This is what is inside every active monitor.',
        tries: [
          'Put a recording from the parts list in place of the phone. The woofer plays on the left and the tweeter on the right.',
          "Take the feedback from the op-amp's output again and compare the distortion.",
          'Turn the phone up until the wave hits the supplies, and find out how loud it can go.',
        ],
        real: 'Build it in steps: first the amplifier with a resistor of 8 Ω and at least 10 W as its load, then the crossover, and the speakers last. Measure for a steady voltage at the output before you connect them.',
      },
      listen: [
        { signal: 'woofer.plus', loudest: 6, side: 'left' },
        { signal: 'tweeter.plus', loudest: 6, side: 'right' },
      ],
      given: [
        signalSource(
          'phone',
          'Phone',
          { x: 0, y: 0 },
          { frequency: 1000, amplitude: 0.3, output_resistance: 50 },
        ),
        supply('positive', '+12 V supply', { x: 8, y: 0 }, { voltage: 12 }),
        supply('negative', '−12 V supply', { x: 8, y: 8 }, { voltage: 12 }),
        tweeterPart(-7, 38),
        wooferPart(1, 38),
        ground({ x: 0, y: 4 }),
      ],
      wired: [
        ['phone.ref', 'ground.gnd'],
        ['positive.minus', 'phone.ref'],
        ['negative.plus', 'positive.minus'],
        ['woofer.minus', 'positive.minus'],
        ['tweeter.minus', 'woofer.minus'],
      ],
      tests: [
        {
          id: 'bass',
          set: [{ part: 'phone', param: 'frequency', value: 100 }],
          settle: 0.5,
          window: 0.05,
        },
        {
          id: 'treble',
          set: [{ part: 'phone', param: 'frequency', value: 8000 }],
          settle: 0.1,
          window: 0.0025,
        },
        {
          id: 'silence',
          set: [{ part: 'phone', param: 'amplitude', value: 0 }],
          settle: 0.1,
          window: 0.01,
        },
      ],
      goals: [
        {
          id: 'woofer',
          text: 'At 100 Hz, the woofer gets at least 6 V from peak to peak.',
          test: 'bass',
          measure: { quantity: 'peak_to_peak', signal: woofer },
          min: 6,
          unit: 'V',
        },
        {
          id: 'tweeter-safe',
          text: 'At 100 Hz, the tweeter gets at most 0.5 V from peak to peak.',
          test: 'bass',
          measure: { quantity: 'peak_to_peak', signal: tweeter },
          max: 0.5,
          unit: 'V',
        },
        {
          id: 'tweeter',
          text: 'At 8 kHz, the tweeter gets at least 6 V from peak to peak.',
          test: 'treble',
          measure: { quantity: 'peak_to_peak', signal: tweeter },
          min: 6,
          unit: 'V',
        },
        {
          id: 'clean',
          text: 'At 100 Hz, the distortion at the woofer is at most 1 %.',
          test: 'bass',
          measure: { quantity: 'distortion', signal: woofer, frequency: 100 },
          max: 0.01,
          unit: '%',
        },
        {
          id: 'silent',
          text: 'In silence, the steady voltage across the woofer is at most 20 mV.',
          test: 'silence',
          measure: { quantity: 'mean', signal: woofer },
          min: -0.02,
          max: 0.02,
          unit: 'V',
        },
      ],
      bonuses: [
        {
          id: 'hifi',
          text: 'At 8 kHz, the distortion at the tweeter is at most 0.5 %.',
          reward: 10,
          goals: [
            {
              id: 'crisp',
              test: 'treble',
              measure: { quantity: 'distortion', signal: tweeter, frequency: 8000 },
              max: 0.005,
              unit: '%',
            },
          ],
        },
        {
          id: 'cool',
          text: 'In silence, the +12 V supply gives at most 40 mA, and at 8 kHz the distortion at the tweeter is at most 0.5 %.',
          reward: 10,
          goals: [
            {
              id: 'idle',
              test: 'silence',
              measure: { quantity: 'mean', signal: { kind: 'current', into: 'positive.minus' } },
              max: 0.04,
              unit: 'A',
            },
            {
              id: 'crisp',
              test: 'treble',
              measure: { quantity: 'distortion', signal: tweeter, frequency: 8000 },
              max: 0.005,
              unit: '%',
            },
          ],
        },
      ],
      reward: 60,
      solutions: {
        goals: {
          parts: {
            ...cooledPushPull,
            ...crossover('q1.emitter', false).parts,
            u: { type: 'opamp', preset: 'RC4558' },
            r1: { type: 'resistor', params: { resistance: 1000 } },
            r2: { type: 'resistor', params: { resistance: 13_000 } },
          },
          wires: [
            ['phone.out', 'u.in+'],
            ['positive.plus', 'u.v+'],
            ['negative.minus', 'u.v-'],
            ['u.out', 'q1.base'],
            ['u.out', 'q2.base'],
            ['positive.plus', 'q1.collector'],
            ['negative.minus', 'q2.collector'],
            ['q1.emitter', 'q2.emitter'],
            ['q1.emitter', 'r2.a'],
            ['r2.b', 'u.in-'],
            ['r1.a', 'u.in-'],
            ['r1.b', 'ground.gnd'],
            ...crossover('q1.emitter', false).wires,
          ],
        },
        bonuses: {
          parts: {
            ...cooledPushPull,
            ...crossover('e1.b', false).parts,
            u: { type: 'opamp', preset: 'RC4558' },
            r1: { type: 'resistor', params: { resistance: 1000 } },
            r2: { type: 'resistor', params: { resistance: 13_000 } },
            feed: { type: 'resistor', params: { resistance: 2200 } },
            d1: { type: 'diode', preset: '1N4148' },
            d2: { type: 'diode', preset: '1N4148' },
            bridge: { type: 'electrolytic-capacitor', params: { capacitance: 4.7e-5 } },
            e1: { type: 'resistor', params: { resistance: 2.2, power_rating: 1 } },
            e2: { type: 'resistor', params: { resistance: 2.2, power_rating: 1 } },
          },
          wires: [
            ['phone.out', 'u.in+'],
            ['positive.plus', 'u.v+'],
            ['negative.minus', 'u.v-'],
            ['positive.plus', 'feed.a'],
            ['feed.b', 'q1.base'],
            ['q1.base', 'd1.anode'],
            ['d1.cathode', 'd2.anode'],
            ['d2.cathode', 'q2.base'],
            ['bridge.plus', 'q1.base'],
            ['bridge.minus', 'q2.base'],
            ['u.out', 'q2.base'],
            ['positive.plus', 'q1.collector'],
            ['negative.minus', 'q2.collector'],
            ['q1.emitter', 'e1.a'],
            ['q2.emitter', 'e2.a'],
            ['e2.b', 'e1.b'],
            ['e1.b', 'r2.a'],
            ['r2.b', 'u.in-'],
            ['r1.a', 'u.in-'],
            ['r1.b', 'ground.gnd'],
            ...crossover('e1.b', false).wires,
          ],
        },
      },
    },
  },
];
