import type { Skill, Solution } from '../model/types.ts';
import { ground, resistor, signalSource, supply, voltage } from './bench.ts';

const output = voltage('input.a', 'input.b');

const softClipper = (feedback: number, bassCut?: number): Solution => ({
  parts: {
    u: { type: 'opamp', preset: 'RC4558' },
    r1: { type: 'resistor', params: { resistance: 2200 } },
    r2: { type: 'resistor', params: { resistance: feedback } },
    d1: { type: 'diode', preset: '1N4148' },
    d2: { type: 'diode', preset: '1N4148' },
    ...(bassCut && { c: { type: 'capacitor', params: { capacitance: bassCut } } }),
  },
  wires: [
    ['guitar.out', 'u.in+'],
    ['positive.plus', 'u.v+'],
    ['negative.minus', 'u.v-'],
    ['u.out', 'input.a'],
    ['u.out', 'r2.a'],
    ['r2.b', 'u.in-'],
    ['d1.anode', 'u.out'],
    ['d1.cathode', 'u.in-'],
    ['d2.anode', 'u.in-'],
    ['d2.cathode', 'u.out'],
    ['r1.a', 'u.in-'],
    ...((bassCut
      ? [
          ['r1.b', 'c.a'],
          ['c.b', 'ground.gnd'],
        ]
      : [['r1.b', 'ground.gnd']]) as Solution['wires']),
  ],
});

const triodeStage = (bypassed: boolean): Solution => ({
  parts: {
    v: { type: 'triode', preset: '12AX7' },
    plate: { type: 'resistor', params: { resistance: 100_000, power_rating: 0.5 } },
    cathode: { type: 'resistor', params: { resistance: 1500 } },
    leak: { type: 'resistor', params: { resistance: 1e6 } },
    out: { type: 'capacitor', params: { capacitance: 2.2e-8, max_voltage: 400 } },
    ...(bypassed && { bypass: { type: 'capacitor', params: { capacitance: 2.2e-5 } } }),
  },
  wires: [
    ['guitar.out', 'v.grid'],
    ['leak.a', 'v.grid'],
    ['leak.b', 'ground.gnd'],
    ['high.plus', 'plate.a'],
    ['plate.b', 'v.plate'],
    ['v.cathode', 'cathode.a'],
    ['cathode.b', 'ground.gnd'],
    ['v.plate', 'out.a'],
    ['out.b', 'input.a'],
    ...((bypassed
      ? [
          ['bypass.a', 'v.cathode'],
          ['bypass.b', 'ground.gnd'],
        ]
      : []) as Solution['wires']),
  ],
});

const overdrive = (opamp: string, divider: number): Solution => ({
  parts: {
    u: { type: 'opamp', preset: opamp },
    top: { type: 'resistor', params: { resistance: divider } },
    bottom: { type: 'resistor', params: { resistance: divider } },
    half: { type: 'capacitor', params: { capacitance: 4.7e-5 } },
    in: { type: 'capacitor', params: { capacitance: 1e-7 } },
    bias: { type: 'resistor', params: { resistance: 1e6 } },
    r1: { type: 'resistor', params: { resistance: 4700 } },
    c1: { type: 'capacitor', params: { capacitance: 1e-6 } },
    d1: { type: 'diode', preset: '1N4148' },
    d2: { type: 'diode', preset: '1N4148' },
    out: { type: 'capacitor', params: { capacitance: 1e-6 } },
  },
  wires: [
    ['battery.plus', 'top.a'],
    ['top.b', 'bottom.a'],
    ['bottom.b', 'ground.gnd'],
    ['half.a', 'top.b'],
    ['half.b', 'ground.gnd'],
    ['bias.a', 'top.b'],
    ['bias.b', 'u.in+'],
    ['guitar.out', 'in.a'],
    ['in.b', 'u.in+'],
    ['battery.plus', 'u.v+'],
    ['u.v-', 'ground.gnd'],
    ['drive.a', 'u.out'],
    ['drive.wiper', 'u.in-'],
    ['d1.anode', 'u.out'],
    ['d1.cathode', 'u.in-'],
    ['d2.anode', 'u.in-'],
    ['d2.cathode', 'u.out'],
    ['r1.a', 'u.in-'],
    ['r1.b', 'c1.a'],
    ['c1.b', 'ground.gnd'],
    ['u.out', 'out.a'],
    ['out.b', 'level.b'],
    ['level.a', 'ground.gnd'],
    ['level.wiper', 'input.a'],
  ],
});

export const distortion: Skill[] = [
  {
    id: 'clip-the-tops',
    path: 'distortion',
    title: 'Clip the tops',
    summary: 'Cut the peaks off a wave, and new notes appear above it.',
    after: ['let-the-music-through'],
    at: { x: 10, y: -1.5 },
    picture: [
      { type: 'diode', preset: '1N4148' },
      { type: 'diode', preset: '1N4148', turned: true },
    ],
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
      debrief: {
        shown:
          'You bent a pure wave into one full of harmonics. That is all distortion is, and whole styles of music depend on it.',
        tries: [
          'Connect your speakers and swap the diodes for Schottky types, then for LEDs. Each has its own voice.',
          'Turn the guitar down from 3 V to 0.3 V. The buzz disappears, as it does when you turn down the volume on a real guitar.',
        ],
        real: 'A guitar alone gives 0.1 to 1 V, which hardly reaches the diodes. That is why pedals boost first and clip afterwards.',
      },
      listen: [{ signal: 'input.a', loudest: 0.8 }],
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
          text: 'On loud notes, the highest voltage at the amplifier input is between +0.4 and +0.8 V.',
          test: 'loud',
          measure: { quantity: 'max', signal: output },
          min: 0.4,
          max: 0.8,
          unit: 'V',
        },
        {
          id: 'bottom',
          text: 'On loud notes, the lowest voltage at the amplifier input is between −0.8 and −0.4 V.',
          test: 'loud',
          measure: { quantity: 'min', signal: output },
          min: -0.8,
          max: -0.4,
          unit: 'V',
        },
        {
          id: 'quiet',
          text: 'On quiet notes, the distortion is at most 2 %.',
          test: 'quiet',
          measure: { quantity: 'distortion', signal: output, frequency: 440 },
          max: 0.02,
          unit: '%',
        },
        {
          id: 'gives',
          text: 'On loud notes, the guitar gives at most 0.7 mA.',
          test: 'loud',
          measure: { quantity: 'max', signal: { kind: 'current', into: 'guitar.ref' } },
          max: 0.0007,
          unit: 'A',
        },
      ],
      bonuses: [
        {
          id: 'fuzz',
          text: 'On loud notes, the distortion is at least 28 %. That is fuzz.',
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
    at: { x: 16, y: -5.5 },
    picture: [{ type: 'led', preset: 'red', light: '#ff4a3d' }],
    parts: ['diode', 'led'],
    challenge: {
      brief:
        'Equal clipping on both sides sounds hollow and buzzy. **Cut one side at about 0.6 V, but let the other side go past 1 V.** That adds the octave above each note.',
      lesson:
        'A wave that is cut equally on both sides only gains **odd harmonics**: three, five and seven times the note. Cut the sides differently, and **even harmonics** join in. Two times the note is the same note an octave higher, so the result sounds fuller and closer to a tube amplifier.\n\nTo raise the limit on one side, put diodes in a row, because their voltages add up. An LED does the same with a single part: a red one only conducts at 1.6 to 1.8 V. Many famous pedals clip with LEDs, and yes, they light up while you play.\n\nThere is a side effect. An uneven wave has an average that is not zero, and it shifts with how loud you play. That is why a coupling capacitor usually follows.',
      hints: [
        'Begin with the circuit from "Clip the tops": a resistor, then diodes to ground in both directions.',
        'Put a second diode in a row with the one that limits the lower side.',
        'For the bonus, replace that pair with something that lights up.',
      ],
      debrief: {
        shown:
          'Uneven clipping brought in the octave. That is the difference people mean when they call one distortion warm and another harsh.',
        tries: [
          'Compare it by ear with equal diodes on both sides.',
          'Look at the spectrum on the scope: 880 Hz is there now, and it was missing before.',
        ],
      },
      listen: [{ signal: 'input.a', loudest: 2 }],
      given: [
        signalSource(
          'guitar',
          'Boosted guitar',
          { x: 0, y: 0 },
          {
            frequency: 440,
            amplitude: 3,
            output_resistance: 1000,
          },
        ),
        resistor('input', 'Amplifier input', { x: 22, y: 0 }, { resistance: 1e6 }),
        ground({ x: 0, y: 4 }),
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
          text: 'On loud notes, the highest voltage at the amplifier input is between +0.4 and +0.8 V.',
          test: 'loud',
          measure: { quantity: 'max', signal: output },
          min: 0.4,
          max: 0.8,
          unit: 'V',
        },
        {
          id: 'bottom',
          text: 'On loud notes, the lowest voltage at the amplifier input is between −2.2 and −1 V.',
          test: 'loud',
          measure: { quantity: 'min', signal: output },
          min: -2.2,
          max: -1,
          unit: 'V',
        },
        {
          id: 'quiet',
          text: 'On quiet notes, the distortion is at most 2 %.',
          test: 'quiet',
          measure: { quantity: 'distortion', signal: output, frequency: 440 },
          max: 0.02,
          unit: '%',
        },
        {
          id: 'gives',
          text: 'On loud notes, the guitar gives at most 0.7 mA.',
          test: 'loud',
          measure: { quantity: 'max', signal: { kind: 'current', into: 'guitar.ref' } },
          max: 0.0007,
          unit: 'A',
        },
      ],
      bonuses: [
        {
          id: 'further',
          text: 'On loud notes, the lowest voltage goes past −1.5 V.',
          reward: 5,
          goals: [
            {
              id: 'bottom',
              test: 'loud',
              measure: { quantity: 'min', signal: output },
              max: -1.5,
              unit: 'V',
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
            d3: { type: 'diode', preset: '1N4148' },
          },
          wires: [
            ['guitar.out', 'r.a'],
            ['r.b', 'input.a'],
            ['input.a', 'd1.anode'],
            ['d1.cathode', 'ground.gnd'],
            ['input.a', 'd2.cathode'],
            ['d2.anode', 'd3.cathode'],
            ['d3.anode', 'ground.gnd'],
          ],
        },
        bonuses: {
          parts: {
            r: { type: 'resistor', params: { resistance: 3300 } },
            d1: { type: 'diode', preset: '1N4148' },
            d2: { type: 'led', preset: 'red' },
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
    id: 'bend-it-softly',
    path: 'distortion',
    title: 'Bend it softly',
    summary: 'Diodes in the feedback of an op-amp round the peaks off instead of cutting them.',
    after: ['clip-the-tops'],
    at: { x: 16, y: 0.5 },
    picture: { chip: 'RC4558' },
    parts: ['opamp', 'diode', 'voltage-source'],
    challenge: {
      brief:
        'Diodes to ground cut hard. A tube amplifier rounds the peaks instead. **Boost quiet notes at least twenty times, and let loud ones run softly into a limit.**',
      lesson:
        "Put the diodes into the **feedback** of an op-amp, across the resistor that sets the gain. While a note is quiet they do nothing, and the gain is 1 + R2 ÷ R1. As it gets louder the diodes slowly start to conduct, bypass R2, and the gain falls towards one. The wave is squeezed at the top and not chopped off. This is **soft clipping**, the heart of the green overdrive pedals.\n\nThe original wave always gets through on top of the limited part, so you still hear how hard the string was hit.\n\nThese pedals have one more trick: a small capacitor in line with R1. Low notes meet a larger resistance there and get less gain, so chords stay clear and don't turn to mud.",
      hints: [
        'An op-amp amplifies by 1 + R2 ÷ R1: guitar to the + input, R2 from the output to the − input, and R1 from there to ground. It also needs both supplies.',
        '47 kΩ and 2.2 kΩ give a gain of 22.',
        'Two diodes, one each way round, straight across the 47 kΩ.',
        'For the bonus, put about 100 nF between the 2.2 kΩ and ground, and raise the other resistor a little.',
      ],
      debrief: {
        shown:
          'The op-amp gave the boost, and the diodes in its feedback took it back as the note got louder. The green pedals have done it like this since the late 1970s.',
        tries: [
          'Turn the guitar from 10 mV up to 1 V and watch the shape change.',
          'Move the diodes from the feedback to the output, behind a resistor. The edges turn hard.',
        ],
        real: 'With a single battery, let the signal ride on half the voltage. The overdrive pedal at the end of this path is exactly that.',
      },
      listen: [{ signal: 'input.a', loudest: 1.5 }],
      given: [
        signalSource(
          'guitar',
          'Guitar',
          { x: 0, y: 0 },
          {
            frequency: 1000,
            amplitude: 0.1,
            output_resistance: 1000,
          },
        ),
        supply('positive', '+9 V supply', { x: 8, y: 0 }, { voltage: 9 }),
        supply('negative', '−9 V supply', { x: 8, y: 8 }, { voltage: 9 }),
        resistor('input', 'Amplifier input', { x: 28, y: 0 }, { resistance: 1e6 }),
        ground({ x: 0, y: 4 }),
      ],
      wired: [
        ['guitar.ref', 'ground.gnd'],
        ['positive.minus', 'guitar.ref'],
        ['negative.plus', 'positive.minus'],
        ['input.b', 'positive.minus'],
      ],
      tests: [
        {
          id: 'quiet',
          set: [
            { part: 'guitar', param: 'amplitude', value: 0.005 },
            { part: 'guitar', param: 'frequency', value: 1000 },
          ],
          settle: 0.05,
          window: 0.01,
        },
        {
          id: 'loud',
          set: [
            { part: 'guitar', param: 'amplitude', value: 0.1 },
            { part: 'guitar', param: 'frequency', value: 1000 },
          ],
          settle: 0.05,
          window: 0.01,
        },
        {
          id: 'low',
          set: [
            { part: 'guitar', param: 'amplitude', value: 0.005 },
            { part: 'guitar', param: 'frequency', value: 80 },
          ],
          settle: 0.1,
          window: 0.05,
        },
      ],
      goals: [
        {
          id: 'boost',
          text: 'A quiet note of 10 mV comes out with at least 0.2 V, both from peak to peak.',
          test: 'quiet',
          measure: { quantity: 'peak_to_peak', signal: output },
          min: 0.2,
          unit: 'V',
        },
        {
          id: 'limit',
          text: 'A note twenty times louder comes out with at most 2 V from peak to peak.',
          test: 'loud',
          measure: { quantity: 'peak_to_peak', signal: output },
          max: 2,
          unit: 'V',
        },
        {
          id: 'soft',
          text: 'That loud note has 5 to 30 % distortion.',
          test: 'loud',
          measure: { quantity: 'distortion', signal: output, frequency: 1000 },
          min: 0.05,
          max: 0.3,
          unit: '%',
        },
      ],
      bonuses: [
        {
          id: 'tight',
          text: 'A quiet bass note (80 Hz, 10 mV) comes out with at most 50 mV from peak to peak.',
          reward: 10,
          goals: [
            {
              id: 'low',
              test: 'low',
              measure: { quantity: 'peak_to_peak', signal: output },
              min: 0.005,
              max: 0.05,
              unit: 'V',
            },
          ],
        },
      ],
      reward: 30,
      solutions: {
        goals: softClipper(47_000),
        bonuses: softClipper(68_000, 1e-7),
      },
    },
  },
  {
    id: 'glow',
    path: 'distortion',
    title: 'Glow',
    summary: 'A vacuum tube bends the wave gently on one side and hard on the other.',
    after: ['clip-one-side', 'bend-it-softly'],
    at: { x: 22, y: -8.5 },
    picture: [{ type: 'triode', preset: '12AX7', light: '#ff9a45' }],
    parts: ['triode', 'voltage-source'],
    challenge: {
      brief:
        'Guitar amplifiers still use tubes, a hundred years after their invention. This one is a 12AX7, the most common of all. **Build a stage that makes quiet notes 25 times bigger and bends loud ones.** On the real bench 250 V can kill. Here you can touch everything.',
      lesson:
        'In a **triode**, a glowing cathode gives off electrons and a plate at high voltage pulls them in. The **grid** between them holds them back when it is negative. It takes no current, so it hardly loads the guitar.\n\nThe grid has to sit about a volt below the cathode. Rather than make a negative voltage, lift the cathode with a resistor, and tie the grid to ground through a large one. The plate resistor turns the changing current into a changing voltage, so a small wave at the grid comes out large at the plate.\n\nPush it hard and the two sides differ. One ends where the grid turns positive and draws current. The other fades out slowly as the tube shuts off. That uneven, gradual bend is the sound that pedals try to copy.',
      hints: [
        'Plate resistor of 100 kΩ to the 250 V, cathode resistor of 1.5 kΩ to ground, 1 MΩ from the grid to ground.',
        'The plate rests at well over 100 V. Only a capacitor may connect it to the next stage.',
        'A capacitor has a voltage rating, 63 V unless you change it. Set its "Rated voltage" to 400 V, in the inspector under "Show more".',
        'For the bonus, put a large capacitor across the cathode resistor.',
      ],
      debrief: {
        shown:
          'You ran a tube stage at 250 V without risking anything. One half of a 12AX7 like this is the first thing the signal meets in most guitar amplifiers.',
        tries: [
          'Raise the guitar to 2 V and compare the upper and the lower half of the wave.',
          'Change the cathode resistor to 820 Ω, then to 10 kΩ. The resting point moves, and the wave bends on a different side first.',
          'Set the "Rated voltage" of the coupling capacitor back to 63 V and run it. That is what a wrong part does in a real amplifier.',
        ],
        real: 'The 1 MΩ at the grid is not needed to pass, because this guitar holds the grid at 0 V by itself. In a real amplifier nothing would do that once the cable is pulled out.\n\nKeep this one on the virtual bench. Tube amplifiers hold a deadly charge in their capacitors even when they are unplugged.',
      },
      listen: [{ signal: 'input.a', loudest: 60 }],
      given: [
        signalSource(
          'guitar',
          'Guitar',
          { x: 0, y: 0 },
          {
            frequency: 440,
            amplitude: 0.05,
            output_resistance: 10_000,
          },
        ),
        supply('high', '250 V supply', { x: 8, y: 0 }, { voltage: 250 }),
        resistor('input', 'Next stage', { x: 28, y: 0 }, { resistance: 1e6 }),
        ground({ x: 0, y: 4 }),
      ],
      wired: [
        ['guitar.ref', 'ground.gnd'],
        ['high.minus', 'guitar.ref'],
        ['input.b', 'high.minus'],
      ],
      tests: [
        {
          id: 'quiet',
          set: [{ part: 'guitar', param: 'amplitude', value: 0.05 }],
          settle: 0.2,
          window: 10 / 440,
        },
        {
          id: 'loud',
          set: [{ part: 'guitar', param: 'amplitude', value: 4 }],
          settle: 0.5,
          window: 10 / 440,
        },
      ],
      goals: [
        {
          id: 'gain',
          text: 'A quiet note of 0.1 V gives the next stage at least 2.5 V, both from peak to peak.',
          test: 'quiet',
          measure: { quantity: 'peak_to_peak', signal: output },
          min: 2.5,
          unit: 'V',
        },
        {
          id: 'clean',
          text: 'On the quiet note, the distortion is at most 2 %.',
          test: 'quiet',
          measure: { quantity: 'distortion', signal: output, frequency: 440 },
          max: 0.02,
          unit: '%',
        },
        {
          id: 'bent',
          text: 'On a very loud note, the distortion is at least 8 %.',
          test: 'loud',
          measure: { quantity: 'distortion', signal: output, frequency: 440 },
          min: 0.08,
          unit: '%',
        },
        {
          id: 'safe',
          text: 'The steady voltage at the next stage is at most 1 V, so the 250 V stay out.',
          test: 'quiet',
          measure: { quantity: 'mean', signal: output },
          min: -1,
          max: 1,
          unit: 'V',
        },
      ],
      bonuses: [
        {
          id: 'gain',
          text: 'The quiet note gives the next stage at least 5 V from peak to peak.',
          reward: 10,
          goals: [
            {
              id: 'gain',
              test: 'quiet',
              measure: { quantity: 'peak_to_peak', signal: output },
              min: 5,
              unit: 'V',
            },
          ],
        },
      ],
      reward: 35,
      solutions: {
        goals: triodeStage(false),
        bonuses: triodeStage(true),
      },
    },
  },
  {
    id: 'build-overdrive',
    path: 'distortion',
    title: 'Build: overdrive pedal',
    summary: 'Drive, tone and level, from a 9 V battery. Play your guitar through it.',
    after: ['clip-one-side', 'bend-it-softly'],
    at: { x: 23, y: -2 },
    picture: 'overdrive',
    parts: ['opamp', 'diode', 'potentiometer'],
    challenge: {
      brief:
        'A real pedal: one 9 V battery, a Drive knob, a Level knob, and a sound of its own. **With Drive down it stays clean, with Drive up it sings, and Level sets how loud it is.** Then connect your own guitar and play.',
      lesson:
        'You know every block already. What is new is making them share one battery.\n\n**Half the battery** serves as zero for the signal, made by two equal resistors and a capacitor. The guitar comes in through a capacitor and is held at that level by a large resistor, 1 MΩ, because a pickup loses its treble if you load it more.\n\n**Drive** is the feedback resistor, made adjustable. With the diodes across it, more resistance means more gain and an earlier limit. **Level** is a voltage divider at the end, after another capacitor.\n\nMost of the character comes from small capacitors: one that thins the bass before the clipping, one that softens the treble after it. Change them and listen.',
      hints: [
        'Two 10 kΩ resistors and a capacitor make half the battery voltage. 1 MΩ from there to the + input.',
        'Drive goes between the output and the − input: use end A and the wiper, so that turning it up adds resistance.',
        'From the − input, 4.7 kΩ and then a capacitor to ground. With Drive at zero, the gain is one.',
        'Diodes across Drive, both ways round. Then a capacitor, then Level with end A at ground and the wiper to the amplifier.',
      ],
      debrief: {
        shown:
          'A pedal from input to output, on one battery: boost, clip, level. You can now read the diagram of almost any overdrive ever sold.',
        tries: [
          'Swap the diodes for LEDs. It gets louder, with more edge.',
          'Change the capacitor below the 4.7 kΩ to 47 nF. The bass is boosted less, and chords stay clear.',
          'Put the microphone input or a recording from the parts list in place of the guitar and play.',
        ],
        real: 'It passes without the capacitor at the middle voltage, because this battery is perfect. A real supply carries hum, and that capacitor keeps it out of the sound.\n\nEverything fits on one breadboard, with an LM358 or JRC4558. On the breadboard it will hum a little. In a metal case that is connected to ground, it goes quiet. Turn Level down before you connect an amplifier.',
      },
      listen: [{ signal: 'input.a', loudest: 1 }],
      given: [
        signalSource(
          'guitar',
          'Guitar',
          { x: 0, y: 0 },
          {
            frequency: 440,
            amplitude: 0.1,
            output_resistance: 10_000,
          },
        ),
        {
          id: 'battery',
          type: 'battery',
          role: 'Battery',
          at: { x: 8, y: 0 },
          rotation: 90,
          preset: '9 V block',
        },
        {
          id: 'drive',
          type: 'potentiometer',
          role: 'Drive',
          at: { x: 20, y: -10 },
          params: { resistance: 500_000, position: 0.5 },
        },
        {
          id: 'level',
          type: 'potentiometer',
          role: 'Level',
          at: { x: 30, y: -10 },
          params: { resistance: 100_000, position: 0.5 },
        },
        resistor('input', 'Amplifier input', { x: 38, y: 0 }, { resistance: 1e6 }),
        ground({ x: 0, y: 4 }),
      ],
      wired: [
        ['guitar.ref', 'ground.gnd'],
        ['battery.minus', 'guitar.ref'],
        ['input.b', 'battery.minus'],
      ],
      tests: [
        {
          id: 'clean',
          set: [
            { part: 'drive', param: 'position', value: 0 },
            { part: 'level', param: 'position', value: 1 },
          ],
          settle: 0.2,
          window: 10 / 440,
        },
        {
          id: 'driven',
          set: [
            { part: 'drive', param: 'position', value: 1 },
            { part: 'level', param: 'position', value: 1 },
          ],
          settle: 0.2,
          window: 10 / 440,
        },
        {
          id: 'off',
          set: [
            { part: 'drive', param: 'position', value: 1 },
            { part: 'level', param: 'position', value: 0 },
          ],
          settle: 0.2,
          window: 10 / 440,
        },
      ],
      goals: [
        {
          id: 'clean',
          text: 'With Drive down, the distortion is at most 2 %.',
          test: 'clean',
          measure: { quantity: 'distortion', signal: output, frequency: 440 },
          max: 0.02,
          unit: '%',
        },
        {
          id: 'alive',
          text: 'With Drive down, the amplifier input gets at least 0.15 V from peak to peak.',
          test: 'clean',
          measure: { quantity: 'peak_to_peak', signal: output },
          min: 0.15,
          unit: 'V',
        },
        {
          id: 'driven',
          text: 'With Drive up, the distortion is at least 15 %.',
          test: 'driven',
          measure: { quantity: 'distortion', signal: output, frequency: 440 },
          min: 0.15,
          unit: '%',
        },
        {
          id: 'loud',
          text: 'With Drive up, the amplifier input gets at least 0.8 V from peak to peak.',
          test: 'driven',
          measure: { quantity: 'peak_to_peak', signal: output },
          min: 0.8,
          unit: 'V',
        },
        {
          id: 'silent',
          text: 'With Level down, the amplifier input gets at most 5 mV from peak to peak.',
          test: 'off',
          measure: { quantity: 'peak_to_peak', signal: output },
          max: 0.005,
          unit: 'V',
        },
        {
          id: 'centred',
          text: 'The steady voltage at the amplifier input is at most 20 mV.',
          test: 'driven',
          measure: { quantity: 'mean', signal: output },
          min: -0.02,
          max: 0.02,
          unit: 'V',
        },
      ],
      bonuses: [
        {
          id: 'battery',
          text: 'The battery gives at most 1 mA.',
          reward: 10,
          goals: [
            {
              id: 'current',
              test: 'driven',
              measure: { quantity: 'mean', signal: { kind: 'current', into: 'battery.minus' } },
              max: 0.001,
              unit: 'A',
            },
          ],
        },
      ],
      reward: 50,
      solutions: {
        goals: overdrive('TL072', 10_000),
        bonuses: overdrive('LM358', 100_000),
      },
    },
  },
];
