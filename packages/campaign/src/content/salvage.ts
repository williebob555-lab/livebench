import type { GivenPart, Skill, Solution } from '../model/types.ts';
import { ground, resistor, signalSource, supply, voltage } from './bench.ts';

// Parts from the drawer whose print is gone. Only the component tester can say what they are.

/** Below the circuit, where the unknown part does not have far to go. */
const tester = (x: number, y: number): GivenPart => ({
  id: 'tester',
  type: 'lcr-t4',
  role: 'Tester',
  at: { x, y },
});

const collector = voltage('rc.b', 'ground.gnd');

const highSide = (base: number): Solution => ({
  parts: { rb: { type: 'resistor', params: { resistance: base } } },
  wires: [
    ['supply.plus', 'q.1'],
    ['q.2', 'series.a'],
    ['q.3', 'rb.a'],
    ['rb.b', 'button.a'],
  ],
});

const highPass = (resistors: number[]): Solution => ({
  parts: Object.fromEntries(
    resistors.map((resistance, i) => [`r${i}`, { type: 'resistor', params: { resistance } }]),
  ),
  wires: [
    ['guitar.out', 'worn.a'],
    ['worn.b', 'input.a'],
    ['worn.b', 'r0.a'],
    ...resistors.slice(1).map((_, i): Solution['wires'][number] => [`r${i}.b`, `r${i + 1}.a`]),
    [`r${resistors.length - 1}.b`, 'ground.gnd'],
  ],
});

const biased = (base: number, coupled: boolean): Solution => ({
  parts: {
    rb: { type: 'resistor', params: { resistance: base } },
    ...(coupled && { c: { type: 'capacitor', params: { capacitance: 1e-5 } } }),
  },
  wires: [
    ['supply.plus', 'rb.a'],
    ['rb.b', 'q.2'],
    ['rc.b', 'q.3'],
    ['q.1', 'ground.gnd'],
    ...((coupled
      ? [
          ['guitar.out', 'c.a'],
          ['c.b', 'q.2'],
        ]
      : []) as Solution['wires']),
  ],
});

export const salvage: Skill[] = [
  {
    id: 'which-leg-is-which',
    path: 'amplifiers',
    title: 'Which leg is which?',
    summary: 'A transistor without print gives itself away when you measure it.',
    after: ['small-moves-big'],
    at: { x: -7.5, y: -15.5 },
    picture: [{ type: 'unmarked-transistor-a' }],
    parts: ['pnp'],
    challenge: {
      brief:
        'A transistor from the drawer has lost its print. It still works, but which kind is it, and which leg does what? **Find out, and let it switch the light with the button.**',
      tip: 'Drag the transistor onto the socket of the component tester, so that its legs are on contacts 1, 2 and 3. Then press the blue button. The numbers on the screen are the contacts. Afterwards, pull the transistor back out before you use it.',
      lesson:
        'There are two kinds of bipolar transistor. An **NPN** opens when current flows **into** its base, and it usually sits between the load and ground. A **PNP** is its mirror image: current has to flow **out of** its base. It sits between the plus side and the load, with its emitter at plus.\n\nBoth come in the same cases, and even the order of the legs is not a standard. The tester does what you could do by hand with a multimeter and patience: it connects every leg to plus and to ground in turn, and sees which of them opens the way between the other two.\n\nCollector and emitter can be mixed up more easily than you might think. A transistor that is the wrong way round still amplifies a little, but only a few times, and it can break. If a circuit works badly instead of not at all, check for that first.',
      hints: [
        'Test it first. If the tester is on contacts 1, 2 and 3 in the same order as the legs, its numbers are the numbers of the legs.',
        'It is a PNP. So its emitter goes to 9 V, and its collector to the resistor in front of the LED.',
        'Its base has to be pulled down to open it. That is what the button is for, with a resistor in between.',
        'Leg 1 is the emitter, leg 2 the collector and leg 3 the base. From leg 3, take 10 kΩ to the free side of the button.',
        'For the bonus, a larger resistor is enough. The transistor passes on more than a hundred times what its base gets.',
      ],
      debrief: {
        shown:
          'You found out what a nameless part is and put it to work. Nobody who can do that has to throw away a drawer full of old transistors.',
        tries: [
          'Swap legs 1 and 2 and start the circuit without touching the button. The transistor breaks at once: between base and emitter it can only take a few volts the wrong way round.',
          'Put one of your own transistors into the tester and compare the order of its legs with its data sheet.',
        ],
        real: 'Your LCR-T4 does the same with a real one. Make it a habit before you solder: a 2N3906 and an A1015 are both small PNP transistors, and their legs are in a different order.',
      },
      given: [
        supply('supply', '9 V supply', { x: 0, y: 0 }, { voltage: 9 }),
        { id: 'button', type: 'push-button', role: 'Button', at: { x: 9, y: 4 } },
        {
          id: 'q',
          type: 'unmarked-transistor-a',
          role: 'Unknown transistor',
          at: { x: 9, y: -4 },
        },
        resistor('series', 'LED resistor', { x: 20, y: -4 }, { resistance: 330 }),
        {
          id: 'led',
          type: 'led',
          role: 'Light',
          at: { x: 20, y: 4 },
          rotation: 90,
          preset: 'green',
        },
        ground({ x: 20, y: 8 }),
        tester(10, 24),
      ],
      wired: [
        ['supply.minus', 'ground.gnd'],
        ['button.b', 'ground.gnd'],
        ['series.b', 'led.anode'],
        ['led.cathode', 'ground.gnd'],
      ],
      tests: [
        {
          id: 'pressed',
          set: [{ part: 'button', param: 'pressed', value: true }],
          settle: 0.1,
          window: 0.02,
        },
        {
          id: 'released',
          set: [{ part: 'button', param: 'pressed', value: false }],
          settle: 0.1,
          window: 0.02,
        },
      ],
      goals: [
        {
          id: 'lit',
          text: 'With the button pressed, at least 15 mA flow through the light and the unknown transistor.',
          test: 'pressed',
          measure: {
            LED: { quantity: 'mean', signal: { kind: 'current', into: 'led.anode' } },
            Transistor: { quantity: 'mean', signal: { kind: 'current', into: 'q.1' } },
          },
          min: 0.015,
          unit: 'A',
        },
        {
          id: 'dark',
          text: 'With the button released, the light is off.',
          test: 'released',
          measure: { quantity: 'max', signal: { kind: 'current', into: 'led.anode' } },
          max: 1e-5,
          unit: 'A',
        },
        {
          id: 'button',
          text: 'The button carries at most 2 mA.',
          test: 'pressed',
          measure: { quantity: 'mean', signal: { kind: 'current', into: 'button.a' } },
          max: 0.002,
          unit: 'A',
        },
      ],
      bonuses: [
        {
          id: 'light-touch',
          text: 'The button carries at most 0.25 mA.',
          reward: 10,
          goals: [
            {
              id: 'button',
              test: 'pressed',
              measure: { quantity: 'mean', signal: { kind: 'current', into: 'button.a' } },
              max: 0.00025,
              unit: 'A',
            },
          ],
        },
      ],
      reward: 25,
      solutions: { goals: highSide(10_000), bonuses: highSide(47_000) },
    },
  },
  {
    id: 'the-worn-print',
    path: 'tone',
    title: 'The worn print',
    summary: 'When a capacitor no longer says what it is, measure it and calculate the rest.',
    after: ['find-the-note'],
    at: { x: -15, y: -17.6 },
    picture: [{ type: 'worn-capacitor' }],
    parts: [],
    challenge: {
      brief:
        'You are repairing an old treble booster. Its input capacitor is good, but nobody can read its value any more. **Measure it, and choose the resistor that puts the corner at 1 kHz.**',
      tip: 'Drag the capacitor onto the socket of the component tester. Its legs need two different numbers. Then press the blue button.',
      lesson:
        'A treble booster is a guitar effect from the 1960s, and half of its sound is a capacitor that is "too small". Together with the resistance behind it, it forms a **high-pass filter** and thins out the low notes before they are amplified.\n\nTwo parts decide where the corner is: f = 1 ÷ (2π × R × C). If you know one of them and the corner, the other one follows. That is how most repairs and most designs go: something is given, and you calculate the rest.\n\nMeasure a capacitor **outside** of its circuit. The tester charges and discharges it and watches the time. Every other part that is still connected would take some of that current, and the result would be wrong without looking wrong.',
      hints: [
        'Test the capacitor first, with nothing else connected to it.',
        'Then turn the formula around: R = 1 ÷ (2π × f × C).',
        'Guitar to the capacitor, capacitor to the amplifier input, and your resistor from there to ground.',
        'The tester shows about 82 nF. That makes 1.94 kΩ, and 2 kΩ is close enough.',
        'For the bonus, put two resistors one after the other: 1.8 kΩ and 150 Ω.',
      ],
      debrief: {
        shown:
          'You measured one part and calculated the other. With a tester and one formula, a part without a name is as good as a new one.',
        tries: [
          'Leave the capacitor in the circuit and test it there. The tester is misled by the resistor.',
          'Set the guitar to 100 Hz and see how little is left. Then try 5 kHz.',
          'Measure a few capacitors from the parts list whose values you know. The tester is off by a little, like every instrument.',
        ],
        real: 'Your LCR-T4 can do this from about 25 pF. Short the legs of a capacitor together before you test it, because a charged one can destroy the tester. Old film capacitors are usually still good, and old electrolytic ones often are not.',
      },
      given: [
        signalSource(
          'guitar',
          'Guitar',
          { x: 0, y: 0 },
          { frequency: 1000, amplitude: 0.2, output_resistance: 10 },
        ),
        {
          id: 'worn',
          type: 'worn-capacitor',
          role: 'Unknown capacitor',
          at: { x: 9, y: -4 },
        },
        resistor('input', 'Amplifier input', { x: 22, y: 0 }, { resistance: 1e6 }),
        ground({ x: 0, y: 4 }),
        tester(10, 21),
      ],
      wired: [
        ['guitar.ref', 'ground.gnd'],
        ['input.b', 'guitar.ref'],
      ],
      tests: [
        {
          id: 'corner',
          set: [{ part: 'guitar', param: 'frequency', value: 1000 }],
          settle: 0.05,
          window: 0.01,
        },
        {
          id: 'low',
          set: [{ part: 'guitar', param: 'frequency', value: 100 }],
          settle: 0.1,
          window: 0.05,
        },
      ],
      goals: [
        {
          id: 'corner',
          text: 'At 1 kHz, the amplifier input gets 68 to 73 % of the guitar’s voltage. That puts the corner at 1 kHz.',
          test: 'corner',
          measure: {
            quantity: 'gain',
            input: voltage('guitar.out', 'guitar.ref'),
            output: voltage('input.a', 'input.b'),
            frequency: 1000,
          },
          min: 0.68,
          max: 0.73,
          unit: '%',
        },
        {
          id: 'low',
          text: 'At 100 Hz, the amplifier input gets at most 12 % of the guitar’s voltage.',
          test: 'low',
          measure: {
            quantity: 'gain',
            input: voltage('guitar.out', 'guitar.ref'),
            output: voltage('input.a', 'input.b'),
            frequency: 100,
          },
          max: 0.12,
          unit: '%',
        },
        {
          id: 'used',
          text: 'The signal goes through the unknown capacitor: at least 40 µA at 1 kHz.',
          test: 'corner',
          measure: { quantity: 'ac_rms', signal: { kind: 'current', into: 'worn.a' } },
          min: 4e-5,
          unit: 'A',
        },
      ],
      bonuses: [
        {
          id: 'exact',
          text: 'At 1 kHz, the amplifier input gets 70.2 to 71.2 % of the guitar’s voltage.',
          reward: 10,
          goals: [
            {
              id: 'corner',
              test: 'corner',
              measure: {
                quantity: 'gain',
                input: voltage('guitar.out', 'guitar.ref'),
                output: voltage('input.a', 'input.b'),
                frequency: 1000,
              },
              min: 0.702,
              max: 0.712,
              unit: '%',
            },
          ],
        },
      ],
      reward: 25,
      solutions: { goals: highPass([2000]), bonuses: highPass([1800, 150]) },
    },
  },
  {
    id: 'made-to-measure',
    path: 'amplifiers',
    title: 'Made to measure',
    summary: 'Measure how much a transistor amplifies, and one resistor sets it up.',
    after: ['which-leg-is-which', 'make-it-bigger'],
    at: { x: -4, y: -21.5 },
    picture: [{ type: 'unmarked-transistor-b' }],
    parts: ['npn', 'capacitor'],
    challenge: {
      brief:
        'The first fuzz pedals set their transistor up with a single resistor. That only works if you know how much **this** transistor amplifies. **Measure it, and let its collector rest in the middle of the 9 V.**',
      tip: 'The tester shows the gain as hFE, beside the kind of transistor and its legs.',
      lesson:
        'To amplify, a transistor has to be held half open, so that the wave has room in both directions. Its collector then rests at about half of the supply.\n\nThe shortest way there is one resistor from plus to the base. It lets a tiny current flow, and the transistor multiplies it by its **current gain**, which is called β or **hFE**. That larger current flows through the collector resistor and takes its share of the voltage.\n\nThe catch is the multiplier. Two transistors with the same name can differ by a factor of three, and heat changes it as well. So makers of fuzz pedals measure every transistor and choose the resistor to match. All other amplifiers use a divider and a resistor at the emitter, as in "Make it bigger", which work with any transistor.',
      hints: [
        'Test the transistor and write down its legs and its hFE.',
        'Half of 9 V is left for the collector resistor of 2.2 kΩ. That makes about 2 mA.',
        'The base needs 2 mA ÷ hFE, and the resistor has to take 9 V − 0.65 V at that current.',
        'The tester shows a gain of about 274. That makes 1.12 MΩ: take 1.1 MΩ, or 1 MΩ and 100 kΩ one after the other.',
        'For the bonus, bring the guitar to the base through a capacitor of 10 µF, so that it does not disturb the resting point.',
      ],
      debrief: {
        shown:
          'You measured one transistor and built a stage around it. In a fuzz pedal, two of these in a row make the sound.',
        tries: [
          'Make the base resistor 390 kΩ. The collector sinks to almost 0 V, and one half of the wave is cut off. That is the start of a fuzz.',
          'Replace the transistor with an S9018 without changing the resistor, and see where the collector ends up.',
          'Turn the guitar up to 50 mV and look at the wave on the scope.',
        ],
        real: 'Your LCR-T4 shows hFE at a small current, which suits a stage like this one. The warmth of your fingers changes it, so let the transistor cool down before you read it. Use a trimmer of 1 MΩ in line with 100 kΩ for the base, and turn it until the collector is at 4.5 V.',
      },
      given: [
        supply('supply', '9 V supply', { x: 24, y: -2 }, { voltage: 9 }),
        signalSource(
          'guitar',
          'Guitar',
          { x: 0, y: 2 },
          { frequency: 1000, amplitude: 0.01, output_resistance: 1000 },
        ),
        resistor('rc', 'Collector resistor', { x: 15, y: -6 }, { resistance: 2200 }),
        {
          id: 'q',
          type: 'unmarked-transistor-b',
          role: 'Unknown transistor',
          at: { x: 9, y: 2 },
        },
        ground({ x: 15, y: 8 }),
        tester(11, 24),
      ],
      wired: [
        ['supply.minus', 'ground.gnd'],
        ['guitar.ref', 'ground.gnd'],
        ['supply.plus', 'rc.a'],
      ],
      tests: [
        {
          id: 'playing',
          set: [{ part: 'guitar', param: 'amplitude', value: 0.01 }],
          settle: 1,
          window: 0.02,
        },
      ],
      goals: [
        {
          id: 'rest',
          text: 'The collector of the unknown transistor rests between 3.8 and 5.2 V.',
          test: 'playing',
          measure: { quantity: 'mean', signal: collector },
          min: 3.8,
          max: 5.2,
          unit: 'V',
        },
        {
          id: 'through',
          text: 'About 2 mA flow through the unknown transistor (1.6 to 2.5 mA).',
          test: 'playing',
          measure: { quantity: 'mean', signal: { kind: 'current', into: 'q.3' } },
          min: 0.0016,
          max: 0.0025,
          unit: 'A',
        },
      ],
      bonuses: [
        {
          id: 'play',
          text: 'At 1 kHz, the signal at the collector is at least 50 times larger than the guitar’s.',
          reward: 15,
          goals: [
            {
              id: 'gain',
              test: 'playing',
              measure: {
                quantity: 'gain',
                input: voltage('guitar.out', 'guitar.ref'),
                output: collector,
                frequency: 1000,
              },
              min: 50,
              unit: '×',
            },
          ],
        },
      ],
      reward: 35,
      solutions: { goals: biased(1_100_000, false), bonuses: biased(1_100_000, true) },
    },
  },
];
