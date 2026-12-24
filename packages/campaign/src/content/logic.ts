import type { ChallengeTest, GivenPart, Measure, Skill, Solution } from '../model/types.ts';
import { ground, resistor, supply, voltage } from './bench.ts';

const five = (at: GivenPart['at']) => supply('supply', '5 V supply', at, { voltage: 5 });

const output = voltage('input.a', 'input.b');

/** Someone who presses the button again and again, ten times a second. */
const presses = (count: number): ChallengeTest['actions'] =>
  Array.from({ length: count }, (_, i) => [
    { at: 0.1 + i * 0.1, part: 'button', param: 'pressed', value: true },
    { at: 0.15 + i * 0.1, part: 'button', param: 'pressed', value: false },
  ]).flat();

/** Power and the unused inputs of a 74HC14 of which some gates are in use. */
const schmitt = (used: number[]): Solution['wires'] => [
  ['supply.plus', 'inverter.vcc'],
  ['inverter.gnd', 'ground.gnd'],
  ...[1, 2, 3, 4, 5, 6]
    .filter((gate) => !used.includes(gate))
    .map((gate): Solution['wires'][number] => [`inverter.${gate}a`, 'ground.gnd']),
];

/** A 74HC74 that changes over with every rise of its clock. The second half rests. */
const divider: Solution['wires'] = [
  ['supply.plus', 'flipflop.vcc'],
  ['flipflop.gnd', 'ground.gnd'],
  ['flipflop./1q', 'flipflop.1d'],
  ['flipflop./1pre', 'supply.plus'],
];
const secondHalfRests: Solution['wires'] = [
  ['flipflop.2d', 'ground.gnd'],
  ['flipflop.2clk', 'ground.gnd'],
  ['flipflop./2pre', 'supply.plus'],
  ['flipflop./2clr', 'supply.plus'],
];

const oscillator = (resistors: number[], capacitance: number): Solution => ({
  parts: {
    inverter: { type: '74HC14' },
    c: { type: 'capacitor', params: { capacitance } },
    ...Object.fromEntries(
      resistors.map((resistance, i) => [`r${i}`, { type: 'resistor', params: { resistance } }]),
    ),
  },
  wires: [
    ...schmitt([1]),
    ['inverter.1a', 'c.a'],
    ['c.b', 'ground.gnd'],
    ['inverter.1y', 'r0.a'],
    ...resistors.slice(1).map((_, i): Solution['wires'][number] => [`r${i}.b`, `r${i + 1}.a`]),
    [`r${resistors.length - 1}.b`, 'inverter.1a'],
    ['inverter.1y', 'input.a'],
  ],
});

/** Debounced and squared up, then divided by two. With a reset, it always wakes up off. */
const footSwitch = (reset: boolean): Solution => ({
  parts: {
    inverter: { type: '74HC14' },
    flipflop: { type: '74HC74' },
    pull: { type: 'resistor', params: { resistance: 10_000 } },
    slow: { type: 'resistor', params: { resistance: 1000 } },
    c: { type: 'capacitor', params: { capacitance: 1e-6 } },
    ...(reset && {
      rr: { type: 'resistor', params: { resistance: 100_000 } },
      cr: { type: 'capacitor', params: { capacitance: 1e-7 } },
    }),
  },
  wires: [
    ...schmitt([1]),
    ['supply.plus', 'pull.a'],
    ['pull.b', 'button.a'],
    ['button.a', 'slow.a'],
    ['slow.b', 'c.a'],
    ['c.b', 'ground.gnd'],
    ['c.a', 'inverter.1a'],
    ...divider,
    ...secondHalfRests,
    ['inverter.1y', 'flipflop.1clk'],
    ['flipflop.1q', 'input.a'],
    ...((reset
      ? [
          ['supply.plus', 'rr.a'],
          ['rr.b', 'flipflop./1clr'],
          ['cr.a', 'flipflop./1clr'],
          ['cr.b', 'ground.gnd'],
        ]
      : [['flipflop./1clr', 'supply.plus']]) as Solution['wires']),
  ],
});

/** A counter whose three lower bits pick one of eight outputs. */
const counterAndDecoder: Solution['wires'] = [
  ['supply.plus', 'counter.vcc'],
  ['counter.gnd', 'ground.gnd'],
  ['counter./load', 'supply.plus'],
  ['counter.enp', 'supply.plus'],
  ['counter.ent', 'supply.plus'],
  ['counter.a', 'ground.gnd'],
  ['counter.b', 'ground.gnd'],
  ['counter.c', 'ground.gnd'],
  ['counter.d', 'ground.gnd'],
  ['supply.plus', 'decoder.vcc'],
  ['decoder.gnd', 'ground.gnd'],
  ['decoder.g1', 'supply.plus'],
  ['decoder./g2a', 'ground.gnd'],
  ['decoder./g2b', 'ground.gnd'],
  ['counter.qa', 'decoder.a'],
  ['counter.qb', 'decoder.b'],
  ['counter.qc', 'decoder.c'],
];

const eight = [0, 1, 2, 3, 4, 5, 6, 7];

const forEachLight = (measure: (light: number) => Measure): Record<string, Measure> =>
  Object.fromEntries(eight.map((n) => [`Light ${n + 1}`, measure(n + 1)]));

const runningLights = (resistance: number): Solution => ({
  parts: {
    counter: { type: '74HC163' },
    decoder: { type: '74HC138' },
    r: { type: 'resistor', params: { resistance } },
  },
  wires: [
    ...counterAndDecoder,
    ['beat.out', 'counter.clk'],
    ['counter./clr', 'supply.plus'],
    ['supply.plus', 'r.a'],
    ...eight.flatMap((n): Solution['wires'] => [
      ['r.b', `lights.a${n + 1}`],
      [`lights.k${n + 1}`, `decoder./y${n}`],
    ]),
  ],
});

const stages = ['qa', 'qb', 'qc', 'qd', 'qe', 'qf', 'qg', 'qh'];

/** A ring of eight bits that fills and empties, added up through one resistor per bit. */
const ring = (resistors: number[]): Solution => ({
  parts: {
    register: { type: '74HC595' },
    inverter: { type: '74HC14' },
    rr: { type: 'resistor', params: { resistance: 100_000 } },
    cr: { type: 'capacitor', params: { capacitance: 1e-7 } },
    ...Object.fromEntries(
      resistors.map((resistance, i) => [`r${i}`, { type: 'resistor', params: { resistance } }]),
    ),
  },
  wires: [
    ...schmitt([1]),
    ['supply.plus', 'register.vcc'],
    ['register.gnd', 'ground.gnd'],
    ['register./oe', 'ground.gnd'],
    ['clock.out', 'register.srclk'],
    ['clock.out', 'register.rclk'],
    ["register.qh'", 'inverter.1a'],
    ['inverter.1y', 'register.ser'],
    ['supply.plus', 'rr.a'],
    ['rr.b', 'register./srclr'],
    ['cr.a', 'register./srclr'],
    ['cr.b', 'ground.gnd'],
    ...stages.flatMap((stage, i): Solution['wires'] => [
      [`register.${stage}`, `r${i}.a`],
      [`r${i}.b`, 'input.a'],
    ]),
  ],
});

/** With a capacitor that takes the edges off. */
const smooth = ({ parts, wires }: Solution): Solution => ({
  parts: { ...parts, edge: { type: 'capacitor', params: { capacitance: 1e-7 } } },
  wires: [...wires, ['edge.a', 'input.a'], ['edge.b', 'ground.gnd']],
});

/** One knob per step pulls at the control pin of a 555 while its step is on. */
const sequencer = (knobs: number[]): Solution => ({
  parts: {
    counter: { type: '74HC163' },
    decoder: { type: '74HC138' },
    timer: { type: 'timer-555' },
    ra: { type: 'resistor', params: { resistance: 68_000 } },
    rb: { type: 'resistor', params: { resistance: 4700 } },
    c: { type: 'capacitor', params: { capacitance: 1e-7 } },
    ...Object.fromEntries(
      knobs.flatMap((resistance, i) => [
        [`knob${i}`, { type: 'resistor', params: { resistance } }],
        [`d${i}`, { type: 'diode', preset: '1N4148' }],
      ]),
    ),
  },
  wires: [
    ...counterAndDecoder,
    ['tempo.out', 'counter.clk'],
    ['start.out', 'counter./clr'],
    ['supply.plus', 'timer.vcc'],
    ['supply.plus', 'timer.reset'],
    ['timer.gnd', 'ground.gnd'],
    ['supply.plus', 'ra.a'],
    ['ra.b', 'timer.discharge'],
    ['timer.discharge', 'rb.a'],
    ['rb.b', 'timer.threshold'],
    ['timer.trigger', 'timer.threshold'],
    ['c.a', 'timer.threshold'],
    ['c.b', 'ground.gnd'],
    ['timer.out', 'input.a'],
    ...knobs.flatMap((_, i): Solution['wires'] => [
      ['timer.control', `knob${i}.a`],
      [`knob${i}.b`, `d${i}.anode`],
      [`d${i}.cathode`, `decoder./y${i}`],
    ]),
  ],
});

/** The tempo in the check of the sequencer, in beats per second. */
const TEMPO = 5;
/** Start is pressed halfway between two beats, and the next beat is the second step. */
const START = 0.9;
/** Listens to the second half of a step, so that counters for either edge are on it by then. */
const step = (number: number): ChallengeTest => ({
  id: `step${number}`,
  set: [
    { part: 'tempo', param: 'frequency', value: TEMPO },
    { part: 'start', param: 'level', value: 0 },
  ],
  begin: 'power_on',
  actions: [{ at: START, part: 'start', param: 'level', value: 1 }],
  settle: START + 0.1 + (number - 2) / TEMPO + 0.105,
  window: 0.09,
});

/** A note on a step, as close as `tolerance` allows. */
const note = (number: number, frequency: number, tolerance: number) => ({
  id: `step${number}`,
  test: `step${number}`,
  measure: { quantity: 'frequency', signal: output, level: 1.5 } as const,
  min: frequency * (1 - tolerance),
  max: frequency * (1 + tolerance),
  unit: 'Hz',
});

export const logic: Skill[] = [
  {
    id: 'a-gate-decides',
    path: 'logic',
    title: 'A gate decides',
    summary: 'A logic gate looks at yes and no, and answers with yes or no.',
    after: ['let-the-music-through'],
    at: { x: -18, y: 11.4 },
    picture: { chip: '74HC00' },
    parts: ['74HC00', 'logic-toggle', 'led', 'voltage-source'],
    challenge: {
      brief:
        'An amplifier should only show its green light when it is switched on **and** a cable is plugged in. **Light the LED only while both switches are on.**',
      lesson:
        'Digital circuits only know two answers: **high**, close to the supply, and **low**, close to ground. A gate reads its inputs and sets its output by a fixed rule.\n\nThe 74HC00 holds four **NAND** gates. A NAND gives low only when both inputs are high, and high in every other case. That sounds like an odd choice, but any other rule can be built from it. Join both inputs of a NAND, and it turns every signal around. Put that behind another NAND, and the two together say **AND**.\n\nA chip works only with its supply connected: here VCC to 5 V and GND to ground, which is already done.\n\n**Open inputs** are neither high nor low. They catch whatever is nearby and drift. On a real board that means strange behaviour and wasted current, so tie every input that you do not need to one side.',
      hints: [
        'Both switches go to the two inputs of one gate, for example 1A and 1B.',
        'Its output 1Y is low when both are on. That is the wrong way round, so send it through a second gate with both inputs joined.',
        'An LED still needs its resistor: 330 Ω from 2Y to the LED.',
        'For the bonus, connect 3A, 3B, 4A and 4B to ground.',
      ],
      debrief: {
        shown:
          'Two switches, one rule, one answer. A processor does the same thing with billions of gates.',
        tries: [
          'Rewire the gates for OR: turn each switch around with a gate of its own, then put both into a third.',
          'Watch the supply current while an input is open.',
        ],
        real: 'Keep to 5 V, because a 74HC chip does not survive 9 V. A L7805 behind your battery gives exactly that. Put 0.1 µF between VCC and GND, close to the chip.',
      },
      given: [
        five({ x: 0, y: 0 }),
        { id: 'cable', type: 'logic-toggle', role: 'Cable plugged in', at: { x: 8, y: -4 } },
        { id: 'power', type: 'logic-toggle', role: 'Switched on', at: { x: 8, y: 6 } },
        { id: 'chip', type: '74HC00', role: 'Four NAND gates', at: { x: 20, y: 0 } },
        {
          id: 'led',
          type: 'led',
          role: 'Light',
          at: { x: 38, y: 0 },
          rotation: 90,
          preset: 'green',
        },
        ground({ x: 0, y: 12 }),
      ],
      wired: [
        ['supply.minus', 'ground.gnd'],
        ['cable.gnd', 'ground.gnd'],
        ['power.gnd', 'ground.gnd'],
        ['led.cathode', 'ground.gnd'],
        ['supply.plus', 'chip.vcc'],
        ['chip.gnd', 'ground.gnd'],
      ],
      tests: (
        [
          ['both', 1, 1],
          ['cable', 1, 0],
          ['power', 0, 1],
          ['none', 0, 0],
        ] as const
      ).map(([id, cable, power]) => ({
        id,
        set: [
          { part: 'cable', param: 'level', value: cable },
          { part: 'power', param: 'level', value: power },
        ],
        settle: 0.05,
        window: 0.02,
      })),
      goals: [
        {
          id: 'both',
          text: 'With the amplifier switched on and the cable plugged in, the light is on.',
          test: 'both',
          measure: {
            quantity: 'mean',
            signal: { kind: 'state', part: 'led', state: 'brightness' },
          },
          min: 0.1,
          unit: '%',
        },
        ...(
          [
            ['cable', 'With only the cable plugged in, the light is off.'],
            ['power', 'With only the amplifier switched on, the light is off.'],
            ['none', 'With neither of the two, the light is off.'],
          ] as const
        ).map(([id, text]) => ({
          id,
          text,
          test: id,
          measure: {
            quantity: 'max' as const,
            signal: { kind: 'state' as const, part: 'led', state: 'brightness' },
          },
          max: 0.01,
          unit: '%',
        })),
        {
          id: 'gentle',
          text: 'The light takes at most 15 mA.',
          test: 'both',
          measure: { quantity: 'max', signal: { kind: 'current', into: 'led.anode' } },
          max: 0.015,
          unit: 'A',
        },
      ],
      bonuses: [
        {
          id: 'tidy',
          text: 'No input of the chip is left open.',
          reward: 5,
          goals: [
            {
              id: 'open',
              test: 'both',
              measure: {
                quantity: 'max',
                signal: { kind: 'state', part: 'chip', state: 'floating_inputs' },
              },
              max: 0.5,
              unit: '',
            },
          ],
        },
      ],
      reward: 20,
      solutions: {
        goals: {
          parts: { r: { type: 'resistor', params: { resistance: 330 } } },
          wires: [
            ['cable.out', 'chip.1a'],
            ['power.out', 'chip.1b'],
            ['chip.1y', 'chip.2a'],
            ['chip.1y', 'chip.2b'],
            ['chip.2y', 'r.a'],
            ['r.b', 'led.anode'],
          ],
        },
        bonuses: {
          parts: { r: { type: 'resistor', params: { resistance: 330 } } },
          wires: [
            ['cable.out', 'chip.1a'],
            ['power.out', 'chip.1b'],
            ['chip.1y', 'chip.2a'],
            ['chip.1y', 'chip.2b'],
            ['chip.2y', 'r.a'],
            ['r.b', 'led.anode'],
            ['chip.3a', 'ground.gnd'],
            ['chip.3b', 'ground.gnd'],
            ['chip.4a', 'ground.gnd'],
            ['chip.4b', 'ground.gnd'],
          ],
        },
      },
    },
  },
  {
    id: 'a-clock-you-can-hear',
    path: 'logic',
    title: 'A clock you can hear',
    summary: 'A gate that chases its own answer never comes to rest.',
    after: ['a-gate-decides'],
    at: { x: -24.5, y: 15.2 },
    picture: { chip: '74HC14' },
    parts: ['74HC14', 'capacitor'],
    challenge: {
      brief:
        'Every digital circuit needs a beat. At a few beats a second you can watch it, and at a few hundred you can hear it. **Build an oscillator that plays an A: about 440 Hz.**',
      lesson:
        'The 74HC14 holds six inverters: high in, low out, and the other way round. What makes them special is **hysteresis**. With 5 V, the input has to rise to about 2.7 V to count as high, but then it has to fall to about 1.6 V to count as low again.\n\nNow connect the output to its own input through a resistor, with a capacitor from the input to ground. The output is high, so the capacitor fills, until the inverter says "high" and switches its output low. The capacitor empties, until the inverter says "low". It never finds peace, and that is the clock.\n\nThe larger the resistor and the capacitor, the longer each trip: about f = 1 ÷ (0.9 × R × C).\n\nReal chips differ a lot in their two voltages, so the same circuit on your breadboard may play a few notes higher or lower. That is why real synthesizers have a tuning knob.',
      hints: [
        'One inverter, one resistor from its output back to its input, one capacitor from the input to ground.',
        'Take the sound from the output, not from the capacitor.',
        'R × C should be about 2.5 ms: with 100 nF, that is about 25 kΩ.',
        'For the bonus, add a small resistor in line with a larger one, or use a potentiometer.',
      ],
      debrief: {
        shown:
          'One gate, one resistor and one capacitor, and it sings. Cheap synthesizers are built from a handful of these.',
        tries: [
          'Use a potentiometer as the resistor and play it.',
          'Make the capacitor 10 µF. The tone slows down to beats that you can see.',
          'Use a photoresistor in place of the resistor, and play it with light.',
        ],
        real: 'Do not connect a speaker to the chip directly, because it can only give a few milliamps. Go through 1 kΩ and a capacitor into an amplifier. Tie the inputs of the five unused gates to ground, because open ones drift and waste current.',
      },
      listen: [{ signal: 'input.a', loudest: 5 }],
      given: [
        five({ x: 0, y: 0 }),
        resistor('input', 'Amplifier input', { x: 34, y: 0 }, { resistance: 10_000 }),
        ground({ x: 0, y: 8 }),
      ],
      wired: [
        ['supply.minus', 'ground.gnd'],
        ['input.b', 'ground.gnd'],
      ],
      tests: [{ id: 'on', begin: 'power_on', settle: 0.1, window: 0.1 }],
      goals: [
        {
          id: 'tone',
          text: 'The tone at the amplifier input is between 400 and 480 Hz.',
          test: 'on',
          measure: { quantity: 'frequency', signal: output, level: 2.5 },
          min: 400,
          max: 480,
          unit: 'Hz',
        },
        {
          id: 'swing',
          text: 'The voltage at the amplifier input swings by at least 4.5 V, from low to high.',
          test: 'on',
          measure: { quantity: 'peak_to_peak', signal: output },
          min: 4.5,
          unit: 'V',
        },
      ],
      bonuses: [
        {
          id: 'tuned',
          text: 'The tone is almost exactly 440 Hz (437 to 443 Hz).',
          reward: 10,
          goals: [
            {
              id: 'tone',
              test: 'on',
              measure: { quantity: 'frequency', signal: output, level: 2.5 },
              min: 437,
              max: 443,
              unit: 'Hz',
            },
          ],
        },
      ],
      reward: 25,
      solutions: {
        goals: oscillator([27_000], 1e-7),
        bonuses: oscillator([22_000, 2700], 1e-7),
      },
    },
  },
  {
    id: 'one-press-one-step',
    path: 'logic',
    title: 'One press, one step',
    summary: 'A flip-flop remembers. A button lies, until you teach it patience.',
    after: ['a-gate-decides'],
    at: { x: -14.5, y: 20.6 },
    picture: [{ type: 'push-button' }],
    parts: ['push-button', '74HC74', '74HC14', 'capacitor'],
    challenge: {
      brief:
        'The foot switch of a pedal: press once and the effect is on, press again and it is off. **Every press must change it exactly once.**',
      lesson:
        'A **flip-flop** is one bit of memory. The 74HC74 looks at its input D at the moment when its clock goes from low to high, shows that at its output Q, and holds it until the next time. /Q always shows the opposite. Feed /Q back to D, and every clock changes Q over.\n\nThe trouble is the button. Two pieces of metal hit each other and **bounce** for a few milliseconds. You feel one press, but the flip-flop sees four or five, and where it ends is luck.\n\nThe cure is a capacitor that is too slow to follow: a resistor pulls it up, the button pulls it down, and the bouncing disappears in the slope. A slow slope is a bad clock, though, so a 74HC14 makes it steep again.\n\nA flip-flop also wakes up at random. Its inputs /CLR and /PRE set it to low or high at once, and they act when they are **low**. Unused, they belong at 5 V.',
      hints: [
        'Join /1Q and 1D, take the effect from 1Q, and connect /1PRE and /1CLR to 5 V.',
        'From 5 V, 10 kΩ goes to the free side of the button. That gives low when pressed and high when not.',
        'From there, 1 kΩ leads to a capacitor of 1 µF to ground, and the capacitor to an inverter of the 74HC14. Its output is the clock.',
        'For the bonus, hold /1CLR low for a moment after power-on: 100 kΩ to 5 V and 100 nF to ground.',
      ],
      debrief: {
        shown:
          'Your circuit remembers, and it does not fall for a bouncing button. Every effect pedal with a soft switch has to solve the same two problems.',
        tries: [
          'Take the capacitor away and press a few times.',
          'Let the output drive an LED, so that you can see the state.',
        ],
        real: 'The push buttons in kits bounce more as they age. If a press still counts twice, make the capacitor larger. Tie the inputs of the unused gates and of the second flip-flop to ground or 5 V, even though the test does not ask for it.',
      },
      given: [
        five({ x: 0, y: 0 }),
        { id: 'button', type: 'push-button', role: 'Foot switch', at: { x: 10, y: 4 } },
        resistor('input', 'Effect on', { x: 44, y: 0 }, { resistance: 10_000 }),
        ground({ x: 0, y: 8 }),
      ],
      wired: [
        ['supply.minus', 'ground.gnd'],
        ['button.b', 'ground.gnd'],
        ['input.b', 'ground.gnd'],
      ],
      tests: [
        { id: 'pressed', actions: presses(14), settle: 0.32, window: 1 },
        { id: 'waking', begin: 'power_on', settle: 0.2, window: 0.1 },
      ],
      goals: [
        {
          id: 'half',
          text: 'The test presses the foot switch ten times a second. The effect turns on five times a second.',
          test: 'pressed',
          measure: { quantity: 'frequency', signal: output, level: 2.5 },
          min: 4.9,
          max: 5.1,
          unit: 'Hz',
        },
        {
          id: 'even',
          text: 'While it is pressed like that, the effect is on for half of the time.',
          test: 'pressed',
          measure: { quantity: 'mean', signal: output },
          min: 2.3,
          max: 2.7,
          unit: 'V',
        },
      ],
      bonuses: [
        {
          id: 'waking',
          text: 'After the power comes on, the effect is off.',
          reward: 10,
          goals: [
            {
              id: 'off',
              test: 'waking',
              measure: { quantity: 'max', signal: output },
              max: 0.5,
              unit: 'V',
            },
          ],
        },
      ],
      reward: 30,
      solutions: { goals: footSwitch(false), bonuses: footSwitch(true) },
    },
  },
  {
    id: 'one-octave-down',
    path: 'logic',
    title: 'One octave down',
    summary: 'Half the frequency is the same note, one octave lower.',
    after: ['a-clock-you-can-hear', 'one-press-one-step'],
    at: { x: -23.5, y: 21.2 },
    picture: { chip: '74HC74' },
    parts: ['74HC74', 'logic-clock'],
    challenge: {
      brief:
        'Octave pedals put a deep voice below the guitar, and the old ones do it with a single chip. **Whatever tone comes in, play it one octave lower.**',
      lesson:
        'You know this circuit: it is the foot switch. A flip-flop that changes over with every clock needs two clocks for one full round, so its output has exactly **half the frequency**. For the ear, half the frequency is the same note an octave lower.\n\nBecause it counts instead of filtering, it follows any note without tuning. It also turns every sound into a square wave, which gives these pedals their rough, buzzing voice.\n\nOne after the other, flip-flops go on halving: an octave, two octaves, three. That is also how a **binary counter** works, and how a wristwatch turns 32 768 beats a second into one.',
      hints: [
        'The tone goes to 1CLK. /1Q goes back to 1D.',
        '/1PRE and /1CLR act when low, so connect them to 5 V.',
        'For the bonus, the second flip-flop of the same chip takes 1Q as its clock.',
      ],
      debrief: {
        shown:
          'You halved a frequency by counting. The same chip does it for a watch, a synthesizer and the clock of a computer.',
        tries: [
          'Listen to both voices: one octave down on the left, two on the right.',
          'Change the tone while it runs. The octave follows at once.',
        ],
        real: 'A real guitar has to be turned into a square wave first. A comparator such as your LM393 does that. If you leave the second flip-flop unused, tie its inputs to ground or 5 V.',
      },
      listen: [
        { signal: 'input.a', loudest: 5, side: 'left' },
        { signal: 'deep.a', loudest: 5, side: 'right' },
      ],
      given: [
        five({ x: 0, y: 0 }),
        {
          id: 'tone',
          type: 'logic-clock',
          role: 'Guitar, squared up',
          at: { x: 8, y: 0 },
          params: { frequency: 880 },
        },
        resistor('input', 'One octave down', { x: 36, y: 0 }, { resistance: 10_000 }),
        resistor('deep', 'Two octaves down', { x: 44, y: 0 }, { resistance: 10_000 }),
        ground({ x: 0, y: 10 }),
      ],
      wired: [
        ['supply.minus', 'ground.gnd'],
        ['tone.gnd', 'ground.gnd'],
        ['input.b', 'ground.gnd'],
        ['deep.b', 'ground.gnd'],
      ],
      tests: [
        {
          id: 'high',
          set: [{ part: 'tone', param: 'frequency', value: 880 }],
          settle: 0.02,
          window: 0.05,
        },
        {
          id: 'low',
          set: [{ part: 'tone', param: 'frequency', value: 220 }],
          settle: 0.02,
          window: 0.1,
        },
      ],
      goals: [
        {
          id: 'high',
          text: 'When the guitar plays 880 Hz, “One octave down” gives 440 Hz.',
          test: 'high',
          measure: { quantity: 'frequency', signal: output, level: 2.5 },
          min: 439,
          max: 441,
          unit: 'Hz',
        },
        {
          id: 'low',
          text: 'When the guitar plays 220 Hz, “One octave down” gives 110 Hz.',
          test: 'low',
          measure: { quantity: 'frequency', signal: output, level: 2.5 },
          min: 109.5,
          max: 110.5,
          unit: 'Hz',
        },
        {
          id: 'swing',
          text: 'The voltage at “One octave down” swings by at least 4.5 V.',
          test: 'high',
          measure: { quantity: 'peak_to_peak', signal: output },
          min: 4.5,
          unit: 'V',
        },
      ],
      bonuses: [
        {
          id: 'deep',
          text: 'When the guitar plays 880 Hz, “Two octaves down” gives 220 Hz.',
          reward: 10,
          goals: [
            {
              id: 'deep',
              test: 'high',
              measure: { quantity: 'frequency', signal: voltage('deep.a', 'deep.b'), level: 2.5 },
              min: 219,
              max: 221,
              unit: 'Hz',
            },
          ],
        },
      ],
      reward: 25,
      solutions: {
        goals: {
          parts: { flipflop: { type: '74HC74' } },
          wires: [
            ...divider,
            ...secondHalfRests,
            ['flipflop./1clr', 'supply.plus'],
            ['tone.out', 'flipflop.1clk'],
            ['flipflop.1q', 'input.a'],
          ],
        },
        bonuses: {
          parts: { flipflop: { type: '74HC74' } },
          wires: [
            ...divider,
            ['flipflop./1clr', 'supply.plus'],
            ['tone.out', 'flipflop.1clk'],
            ['flipflop.1q', 'input.a'],
            ['flipflop.1q', 'flipflop.2clk'],
            ['flipflop./2q', 'flipflop.2d'],
            ['flipflop./2pre', 'supply.plus'],
            ['flipflop./2clr', 'supply.plus'],
            ['flipflop.2q', 'deep.a'],
          ],
        },
      },
    },
  },
  {
    id: 'running-lights',
    path: 'logic',
    title: 'Running lights',
    summary: 'A counter knows the number. A decoder points at it.',
    after: ['one-octave-down', 'a-clock-you-can-hear'],
    at: { x: -30.5, y: 17 },
    picture: { chip: '74HC163' },
    parts: ['74HC163', '74HC138', 'led-bar', 'logic-clock'],
    challenge: {
      brief:
        'Eight lights, one after the other, and then from the start. It looks like decoration, but it is the heart of every drum machine. **Let one light at a time run along the first eight lights, one step per beat.**',
      lesson:
        'The 74HC163 is a **binary counter**. Its four outputs QA to QD count the beats: QA changes with every beat, QB with every second one, QC with every fourth. Together, the first three count from 0 to 7 and start again.\n\nThe 74HC138 is a **decoder**. It reads such a number at A, B and C and switches exactly one of its eight outputs. Its outputs are **active low**: the chosen one goes low, and the others stay high. The bar over their names says so.\n\nSo turn the LEDs around: plus side to 5 V, minus side to the output. The chosen output pulls current through its light. Because only one is lit at a time, all eight can share a single resistor.\n\nBoth chips have inputs that allow them to work. The counter runs only with /CLR, /LOAD, ENP and ENT high. The decoder answers only with G1 high and both /G2 low.',
      hints: [
        'Beat to CLK of the counter. /CLR, /LOAD, ENP and ENT to 5 V.',
        'QA, QB and QC of the counter go to A, B and C of the decoder. G1 to 5 V, /G2A and /G2B to ground.',
        'One resistor of 330 Ω from 5 V to all eight plus sides (A1 to A8), and each minus side (K1 to K8) to its own output, /Y0 to /Y7.',
        'For the bonus, a light can do with much less current than you think. Try 1.5 kΩ.',
      ],
      debrief: {
        shown:
          'A counter and a decoder turned beats into places. A drum machine puts a sound where you have a light.',
        tries: [
          'Connect /Y5 to /CLR of the counter. It starts again after six lights.',
          'Slow the beat to 2 Hz and read the binary number at QA, QB and QC.',
        ],
        real: 'Tie every enable input to 5 V or ground, as you did here. On a breadboard, a forgotten one is the most common reason why nothing moves.',
      },
      given: [
        five({ x: 0, y: 0 }),
        {
          id: 'beat',
          type: 'logic-clock',
          role: 'Beat',
          at: { x: 8, y: 0 },
          params: { frequency: 4 },
        },
        { id: 'lights', type: 'led-bar', role: 'Lights', at: { x: 54, y: 0 } },
        ground({ x: 0, y: 14 }),
      ],
      wired: [
        ['supply.minus', 'ground.gnd'],
        ['beat.gnd', 'ground.gnd'],
      ],
      tests: [
        {
          id: 'on',
          set: [{ part: 'beat', param: 'frequency', value: 80 }],
          settle: 0.2,
          window: 0.4,
        },
      ],
      goals: [
        {
          id: 'each',
          text: 'Each of the eight lights flashes once in eight beats. The test gives 80 beats a second, so each light flashes 10 times a second.',
          test: 'on',
          measure: forEachLight((light) => ({
            quantity: 'frequency',
            // The voltage across it: about 2 V when lit, and below zero when dark.
            signal: voltage(`lights.a${light}`, `lights.k${light}`),
            level: 0.5,
          })),
          min: 9.8,
          max: 10.2,
          unit: 'Hz',
        },
        {
          id: 'alone',
          text: 'Each light is on for one beat and off for the other seven.',
          test: 'on',
          measure: forEachLight((light) => ({
            quantity: 'mean',
            signal: { kind: 'state', part: 'lights', state: String(light) },
          })),
          min: 0.005,
          max: 0.16,
          unit: '%',
        },
      ],
      bonuses: [
        {
          id: 'thrifty',
          text: 'The 5 V supply gives at most 4 mA.',
          reward: 10,
          goals: [
            {
              id: 'current',
              test: 'on',
              measure: { quantity: 'mean', signal: { kind: 'current', into: 'supply.minus' } },
              max: 0.004,
              unit: 'A',
            },
          ],
        },
      ],
      reward: 35,
      solutions: { goals: runningLights(330), bonuses: runningLights(1500) },
    },
  },
  {
    id: 'a-wave-from-bits',
    path: 'logic',
    title: 'A wave from bits',
    summary: 'Eight bits and eight resistors draw a curve that no single bit could.',
    after: ['one-octave-down'],
    at: { x: -30.5, y: 23.6 },
    picture: { chip: '74HC595' },
    parts: ['74HC595', '74HC14', 'logic-clock'],
    challenge: {
      brief:
        'Bits are only high or low, and yet all your music is made of them. **Turn a fast clock into a soft 440 Hz tone, sixteen steps for each wave.**',
      lesson:
        'A **shift register** is a row of flip-flops. With every beat, each one takes over the bit of its neighbour, and a new bit enters at SER. The 74HC595 has eight of them, and a second row behind that shows them all at once.\n\nTake the last bit, turn it around, and feed it back into the start. Eight beats long the row fills with highs, then eight beats long with lows. That is a **ring**, and one round takes sixteen beats.\n\nNow add up all eight outputs through resistors. The voltage climbs step by step and comes down again: a triangle, from nothing but bits. This is a **digital-to-analog converter**.\n\nIf the steps in the middle are large and those at the ends small, the triangle rounds into a sine. The resistors decide how much each bit counts: small resistor, large step.\n\nOne trap remains. The row wakes up with random bits, and the ring would carry that mess around forever. Clear it once at power-on.',
      hints: [
        "The clock goes to SRCLK and RCLK. /OE to ground. QH' goes through an inverter to SER.",
        'Clear at power-on: /SRCLR through 100 kΩ to 5 V, with 100 nF to ground.',
        'Eight resistors of 10 kΩ, one from each output QA to QH, all joined at the amplifier input.',
        'For the bonus, from QA to QH: 47, 18, 12, 10, 10, 12, 18 and 47 kΩ. That leaves the edges of the sixteen steps, far above the tone, and 100 nF from the output to ground rounds them off.',
      ],
      debrief: {
        shown:
          'You made a smooth wave from ones and zeros. The converter in your phone is a faster and finer version of it.',
        tries: [
          'Compare the triangle with the sine by ear.',
          'Change the clock. The tone follows, and its shape stays the same.',
          'Look at the wave with a small capacitor from the output to ground and without one.',
          'Take out the resistors at QA and QH. The triangle loses its tips, and that brings it closer to a sine.',
        ],
      },
      listen: [{ signal: 'input.a', loudest: 2.5 }],
      given: [
        five({ x: 0, y: 0 }),
        {
          id: 'clock',
          type: 'logic-clock',
          role: 'Clock',
          at: { x: 8, y: 0 },
          params: { frequency: 7040 },
        },
        resistor('input', 'Amplifier input', { x: 50, y: 0 }, { resistance: 100_000 }),
        ground({ x: 0, y: 12 }),
      ],
      wired: [
        ['supply.minus', 'ground.gnd'],
        ['clock.gnd', 'ground.gnd'],
        ['input.b', 'ground.gnd'],
      ],
      tests: [{ id: 'on', begin: 'power_on', settle: 0.2, window: 0.05 }],
      goals: [
        {
          id: 'tone',
          text: 'The tone at the amplifier input is 440 Hz (438 to 442 Hz), one sixteenth of the clock.',
          test: 'on',
          measure: { quantity: 'frequency', signal: output, level: 2.3 },
          min: 438,
          max: 442,
          unit: 'Hz',
        },
        {
          id: 'soft',
          text: 'The distortion is at most 18 %. A square wave has 46 %.',
          test: 'on',
          measure: { quantity: 'distortion', signal: output, frequency: 440 },
          max: 0.18,
          unit: '%',
        },
        {
          id: 'swing',
          text: 'The voltage at the amplifier input swings by at least 2 V from peak to peak.',
          test: 'on',
          measure: { quantity: 'peak_to_peak', signal: output },
          min: 2,
          unit: 'V',
        },
      ],
      bonuses: [
        {
          id: 'sine',
          text: 'The distortion is at most 2 %, so the wave is nearly a sine.',
          reward: 15,
          goals: [
            {
              id: 'soft',
              test: 'on',
              measure: { quantity: 'distortion', signal: output, frequency: 440 },
              max: 0.02,
              unit: '%',
            },
          ],
        },
      ],
      reward: 35,
      solutions: {
        goals: ring(Array(8).fill(10_000)),
        bonuses: smooth(ring([47_000, 18_000, 12_000, 10_000, 10_000, 12_000, 18_000, 47_000])),
      },
    },
  },
  {
    id: 'build-sequencer',
    path: 'logic',
    title: 'Build: sequencer',
    summary: 'Eight steps, eight knobs, and a melody that plays itself.',
    after: ['running-lights', 'a-wave-from-bits'],
    at: { x: -37.5, y: 20.4 },
    picture: 'sequencer',
    parts: ['74HC163', '74HC138', 'timer-555', 'diode', 'potentiometer', 'led-bar', 'logic-clock'],
    challenge: {
      brief:
        'The machine behind a thousand bass lines. A counter walks through eight steps, and a knob on every step sets its note. **Play your own melody, with four notes in the right places: A, C, E and a high A.**',
      lesson:
        'You have built every piece of this. The running light picks one step at a time. New is only the voice.\n\nA **555** is an oscillator too: its capacitor travels between two limits, and its control pin moves them. Pull that pin down, and the trip gets shorter and the note higher. So the voltage at that pin **is** the melody. Voltage as pitch is the idea that all analog synthesizers are built on.\n\nThe chosen output of the decoder is low. Through a knob, it pulls at the control pin, and the knob decides how hard. The other seven outputs are high and would push against it, so a **diode** on each step lets them only pull. Together, the eight diodes are a gate again: whoever is low, wins.\n\nThe start switch holds the counter at zero through /CLR. When you let go, the next beat is step two, so step one is the note that you hear while it waits.',
      hints: [
        'Counter and decoder as in "Running lights", but /CLR of the counter goes to the start switch.',
        'The 555: 68 kΩ from 5 V to discharge, 4.7 kΩ from there to threshold and trigger, 100 nF from those to ground. Reset to 5 V, output to the amplifier.',
        'For each step: from the control pin through a knob of 50 kΩ to the plus side of a diode, and its minus side to one of /Y0 to /Y7.',
        'Hold the start switch at low to tune step one. Then slow the tempo down, or stop time, and read the frequency on the scope for each step.',
        'A smaller resistance gives a higher note. The high A needs around 3 kΩ, and the low one around 30 kΩ.',
      ],
      debrief: {
        shown:
          'You built an instrument. Early analog sequencers worked on the same principle: one knob for each step, and a voltage for each note.',
        tries: [
          'Change the tempo while it plays.',
          'Make the melody six steps long: connect /Y5 to /LOAD of the counter, and its inputs A to D to ground.',
          'Send the output through a filter from the tone path.',
        ],
        real: 'Build it in the same order: first the running lights, then the 555 on its own, and then one step at a time. Trimmers save space if you do not need to retune it often.',
      },
      listen: [{ signal: 'input.a', loudest: 5 }],
      given: [
        five({ x: 0, y: 0 }),
        {
          id: 'tempo',
          type: 'logic-clock',
          role: 'Tempo',
          at: { x: 8, y: -4 },
          params: { frequency: TEMPO },
        },
        {
          id: 'start',
          type: 'logic-toggle',
          role: 'Start',
          at: { x: 8, y: 6 },
          params: { level: true },
        },
        resistor('input', 'Amplifier input', { x: 70, y: 0 }, { resistance: 10_000 }),
        ground({ x: 0, y: 14 }),
      ],
      wired: [
        ['supply.minus', 'ground.gnd'],
        ['tempo.gnd', 'ground.gnd'],
        ['start.gnd', 'ground.gnd'],
        ['input.b', 'ground.gnd'],
      ],
      tests: [1, 3, 5, 8, 9].map(step),
      goals: [
        { ...note(1, 220, 0.04), text: 'Step 1 plays an A: 220 Hz, within 4 %.' },
        { ...note(3, 261.6, 0.04), text: 'Step 3 plays a C: 262 Hz, within 4 %.' },
        { ...note(5, 329.6, 0.04), text: 'Step 5 plays an E: 330 Hz, within 4 %.' },
        { ...note(8, 440, 0.04), text: 'Step 8 plays the high A: 440 Hz, within 4 %.' },
        { ...note(9, 220, 0.04), text: 'After step 8, step 1 plays again: 220 Hz, within 4 %.' },
      ],
      bonuses: [
        {
          id: 'in-tune',
          text: 'All four notes are within 1 %, so that they sound in tune.',
          reward: 20,
          goals: [
            note(1, 220, 0.01),
            note(3, 261.6, 0.01),
            note(5, 329.6, 0.01),
            note(8, 440, 0.01),
          ],
        },
      ],
      reward: 60,
      solutions: {
        goals: sequencer([29_700, 29_700, 12_870, 12_870, 6270, 6270, 6270, 3090]),
      },
    },
  },
];
