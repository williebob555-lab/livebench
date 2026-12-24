import type { Skill, Solution } from '../model/types.ts';
import { ground, resistor, signalSource, voltage } from './bench.ts';

const output = voltage('input.a', 'input.b');
const source = voltage('player.out', 'player.ref');

/** Index of the shape in the catalog's list. */
const WHITE_NOISE = 5;

const resonator = (series: number): Solution => ({
  parts: {
    r: { type: 'resistor', params: { resistance: series } },
    l: { type: 'inductor', params: { inductance: 0.01, resistance: 1 } },
    c1: { type: 'capacitor', params: { capacitance: 2.2e-6 } },
    c2: { type: 'capacitor', params: { capacitance: 3.3e-7 } },
  },
  wires: [
    ['player.out', 'r.a'],
    ['r.b', 'input.a'],
    ['l.a', 'input.a'],
    ['l.b', 'ground.gnd'],
    ['c1.a', 'input.a'],
    ['c1.b', 'ground.gnd'],
    ['c2.a', 'input.a'],
    ['c2.b', 'ground.gnd'],
  ],
});

export const tone: Skill[] = [
  {
    id: 'take-the-edge-off',
    path: 'tone',
    title: 'Take the edge off',
    summary: 'A resistor and a capacitor let the low notes pass and hold the high ones back.',
    after: ['let-the-music-through'],
    at: { x: -7.5, y: -3.2 },
    picture: [{ type: 'capacitor', params: { capacitance: 2.2e-8 } }],
    parts: [],
    challenge: {
      brief:
        'This old recording hisses. The music is mostly below 1 kHz, and most of the hiss is above it. **Turn 10 kHz down to a tenth, and leave 100 Hz alone.**',
      lesson:
        'Put a resistor in line and a capacitor from its far end to ground. For slow changes the capacitor has time to follow and does nothing. For fast ones it is nearly a wire to ground, and takes the signal with it. That is a **low-pass filter**.\n\nThe turning point is the **corner frequency**, f = 1 ÷ (2π × R × C). There, 71 % of the signal is left, which is called −3 dB. From there on, every tenfold increase in frequency leaves a tenth.\n\nIf that is not steep enough, a second filter behind the first one makes it twice as steep. But the second one loads the first, so give it ten times the resistance.',
      hints: [
        'Resistor in line, capacitor to ground, amplifier input across the capacitor.',
        'The corner should lie between 210 Hz and 1 kHz. Pick 500 Hz and calculate C for R = 1 kΩ.',
        'For the bonus, follow the first filter with a second one that has a ten times larger resistor and a ten times smaller capacitor.',
      ],
      debrief: {
        shown:
          'Two parts told low notes from high ones. This filter is hidden everywhere: in tone knobs, in hiss filters, and in front of every sound card.',
        tries: [
          'Connect your speakers and listen with the filter and without it. The note stays, and the hiss turns into a soft rush.',
          'Set the music to 500 Hz, then to 5 kHz, and compare what comes through.',
          'Make the capacitor ten times larger. The corner moves down, and voices would turn dull.',
        ],
        real: 'Capacitors are often 10 or 20 % off, so the corner lands a little beside your sum. For audio that rarely matters. Find it by turning up the frequency until 71 % is left.',
      },
      listen: [{ signal: 'input.a', loudest: 1 }],
      given: [
        signalSource(
          'player',
          'Music',
          { x: 0, y: 0 },
          { frequency: 220, amplitude: 1, output_resistance: 25 },
        ),
        signalSource(
          'hiss',
          'Hiss',
          { x: 0, y: 6 },
          { shape: WHITE_NOISE, amplitude: 0.4, output_resistance: 25 },
        ),
        resistor('input', 'Amplifier input', { x: 22, y: 0 }, { resistance: 1e6 }),
        ground({ x: 0, y: 10 }),
      ],
      wired: [
        ['player.ref', 'hiss.out'],
        ['hiss.ref', 'ground.gnd'],
        ['input.b', 'ground.gnd'],
      ],
      tests: [
        {
          id: 'music',
          set: [
            { part: 'player', param: 'frequency', value: 100 },
            { part: 'hiss', param: 'amplitude', value: 0 },
          ],
          settle: 0.05,
          window: 0.05,
        },
        {
          id: 'hiss',
          set: [
            { part: 'player', param: 'frequency', value: 10_000 },
            { part: 'hiss', param: 'amplitude', value: 0 },
          ],
          settle: 0.02,
          window: 0.002,
        },
      ],
      goals: [
        {
          id: 'music',
          text: 'At 100 Hz, the amplifier input gets at least 90 % of the music’s voltage.',
          test: 'music',
          measure: { quantity: 'gain', input: source, output, frequency: 100 },
          min: 0.9,
          unit: '%',
        },
        {
          id: 'hiss',
          text: 'At 10 kHz, the amplifier input gets at most 10 % of the voltage.',
          test: 'hiss',
          measure: { quantity: 'gain', input: source, output, frequency: 10_000 },
          max: 0.1,
          unit: '%',
        },
      ],
      bonuses: [
        {
          id: 'steep',
          text: 'At 10 kHz, the amplifier input gets at most 1 % of the voltage.',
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
    at: { x: -7.5, y: -9 },
    picture: [
      { type: 'capacitor', params: { capacitance: 4.7e-7 } },
      { type: 'resistor', params: { resistance: 1000 } },
    ],
    parts: [],
    challenge: {
      brief:
        'Someone bumped the microphone stand, and a low rumble covers the voice. **Turn 50 Hz down to 15 %, and leave 1 kHz alone.**',
      lesson:
        'It is the same pair of parts as in the low-pass filter, only swapped. The capacitor is now in line, and the resistor goes to ground. A slow change gives the capacitor time to charge up and block. A fast one passes before it notices. That is a **high-pass filter**.\n\nThe corner frequency is the same formula, f = 1 ÷ (2π × R × C). You have built one before without calling it that: a coupling capacitor and the input after it.\n\nBelow the corner, half the frequency leaves half the signal. Two filters in a row make it a quarter. Every mixing desk has a "low cut" button that does exactly this.',
      hints: [
        'Capacitor in line, resistor from its far end to ground.',
        'The recorder already has 10 kΩ to ground. It is part of your filter whether you like it or not.',
        'Aim for a corner near 350 Hz. With 1 kΩ to ground, that is about 0.5 µF.',
        'For the bonus, let the second capacitor use the 10 kΩ of the recorder as its resistor.',
      ],
      debrief: {
        shown:
          'The same two parts, swapped, and the rumble is gone. A mixing desk calls it low cut, and a microphone often has a switch for it.',
        tries: [
          'Connect your speakers or, better, headphones, and listen with your filter and without it. On the scope you see the voice stop riding on the slow wave.',
          "Take your resistor away. The recorder's own 10 kΩ still makes a filter, with its corner ten times lower.",
        ],
      },
      listen: [{ signal: 'input.a', loudest: 1 }],
      given: [
        signalSource(
          'player',
          'Voice',
          { x: 0, y: 0 },
          { frequency: 1000, amplitude: 0.5, output_resistance: 25 },
        ),
        signalSource(
          'rumble',
          'Rumble',
          { x: 0, y: 6 },
          { frequency: 50, amplitude: 1, output_resistance: 25 },
        ),
        resistor('input', 'Recorder', { x: 22, y: 0 }, { resistance: 10_000 }),
        ground({ x: 0, y: 10 }),
      ],
      wired: [
        ['player.ref', 'rumble.out'],
        ['rumble.ref', 'ground.gnd'],
        ['input.b', 'ground.gnd'],
      ],
      tests: [
        {
          id: 'rumble',
          set: [
            { part: 'player', param: 'frequency', value: 50 },
            { part: 'rumble', param: 'amplitude', value: 0 },
          ],
          settle: 0.2,
          window: 0.1,
        },
        {
          id: 'voice',
          set: [
            { part: 'player', param: 'frequency', value: 1000 },
            { part: 'rumble', param: 'amplitude', value: 0 },
          ],
          settle: 0.1,
          window: 0.01,
        },
      ],
      goals: [
        {
          id: 'rumble',
          text: 'At 50 Hz, the recorder gets at most 15 % of the voltage.',
          test: 'rumble',
          measure: { quantity: 'gain', input: source, output, frequency: 50 },
          max: 0.15,
          unit: '%',
        },
        {
          id: 'voice',
          text: 'At 1 kHz, the recorder gets at least 85 % of the voltage.',
          test: 'voice',
          measure: { quantity: 'gain', input: source, output, frequency: 1000 },
          min: 0.85,
          unit: '%',
        },
      ],
      bonuses: [
        {
          id: 'steep',
          text: 'At 50 Hz, the recorder gets at most 3 % of the voltage.',
          reward: 10,
          goals: [
            {
              id: 'rumble',
              test: 'rumble',
              measure: { quantity: 'gain', input: source, output, frequency: 50 },
              max: 0.03,
              unit: '%',
            },
          ],
        },
      ],
      reward: 25,
      solutions: {
        goals: {
          parts: {
            c: { type: 'capacitor', params: { capacitance: 4.7e-7 } },
            r: { type: 'resistor', params: { resistance: 1000 } },
          },
          wires: [
            ['player.out', 'c.a'],
            ['c.b', 'input.a'],
            ['r.a', 'input.a'],
            ['r.b', 'ground.gnd'],
          ],
        },
        bonuses: {
          parts: {
            c1: { type: 'capacitor', params: { capacitance: 4.7e-7 } },
            r: { type: 'resistor', params: { resistance: 1000 } },
            c2: { type: 'capacitor', params: { capacitance: 4.7e-8 } },
          },
          wires: [
            ['player.out', 'c1.a'],
            ['c1.b', 'r.a'],
            ['r.b', 'ground.gnd'],
            ['c1.b', 'c2.a'],
            ['c2.b', 'input.a'],
          ],
        },
      },
    },
  },
  {
    id: 'find-the-note',
    path: 'tone',
    title: 'Find the note',
    summary: 'A coil and a capacitor pass energy back and forth, and favour one frequency.',
    after: ['take-the-edge-off', 'clear-the-mud'],
    at: { x: -14, y: -11.5 },
    picture: [{ type: 'inductor' }],
    parts: ['inductor'],
    challenge: {
      brief:
        'A flute plays 1 kHz between a humming motor and a hissing fan. **Pick out the flute: keep 1 kHz, and turn 250 Hz and 4 kHz down to a quarter.**',
      lesson:
        "A **coil** is the opposite of a capacitor. It lets slow changes through and resists fast ones, because it stores energy in a magnetic field and doesn't want it to change.\n\nConnect the two side by side, and at one frequency they are equally strong and pull in opposite directions. The energy swings back and forth between them and hardly takes anything from outside. This is **resonance**, at f = 1 ÷ (2π × √(L × C)). A swing works the same way.\n\nHow sharply it chooses is called **Q**. A larger resistor in front disturbs the swinging less, so Q rises. Wah pedals, graphic equalizers and radios are all built on this.",
      hints: [
        'A resistor in line, then a coil and a capacitor side by side to ground.',
        'With a coil of 10 mH, resonance at 1 kHz needs about 2.5 µF.',
        'Standard values add up side by side: 2.2 µF and 0.33 µF.',
        'For the bonus, try a larger resistor in front.',
      ],
      debrief: {
        shown:
          'A coil and a capacitor picked one note out of three. Every radio finds its station this way, and every wah pedal its voice.',
        tries: [
          'Connect your speakers and take the capacitors away. The motor and the fan come back.',
          'Turn the flute slowly from 500 Hz to 2 kHz and watch its height on the scope. It peaks at the resonance.',
          'Give the coil 50 Ω of wire resistance. The peak gets lower and wider, because the swing loses energy.',
        ],
        real: 'Coils of 10 mH are not in most assortments. With one of 1 mH, use ten times the capacitance and expect a blunter peak, because the resistor in front has to be smaller too.',
      },
      listen: [{ signal: 'input.a', loudest: 1 }],
      given: [
        signalSource(
          'player',
          'Flute',
          { x: 0, y: 0 },
          { frequency: 1000, amplitude: 0.5, output_resistance: 20 },
        ),
        signalSource(
          'motor',
          'Motor',
          { x: 0, y: 6 },
          { frequency: 250, amplitude: 0.5, output_resistance: 20 },
        ),
        signalSource(
          'fan',
          'Fan',
          { x: 0, y: 12 },
          { shape: WHITE_NOISE, amplitude: 0.4, output_resistance: 10 },
        ),
        resistor('input', 'Amplifier input', { x: 22, y: 0 }, { resistance: 1e6 }),
        ground({ x: 0, y: 16 }),
      ],
      wired: [
        ['player.ref', 'motor.out'],
        ['motor.ref', 'fan.out'],
        ['fan.ref', 'ground.gnd'],
        ['input.b', 'ground.gnd'],
      ],
      tests: [
        {
          id: 'note',
          set: [
            { part: 'player', param: 'frequency', value: 1000 },
            { part: 'motor', param: 'amplitude', value: 0 },
            { part: 'fan', param: 'amplitude', value: 0 },
          ],
          settle: 0.1,
          window: 0.01,
        },
        {
          id: 'motor',
          set: [
            { part: 'player', param: 'frequency', value: 250 },
            { part: 'motor', param: 'amplitude', value: 0 },
            { part: 'fan', param: 'amplitude', value: 0 },
          ],
          settle: 0.1,
          window: 0.04,
        },
        {
          id: 'fan',
          set: [
            { part: 'player', param: 'frequency', value: 4000 },
            { part: 'motor', param: 'amplitude', value: 0 },
            { part: 'fan', param: 'amplitude', value: 0 },
          ],
          settle: 0.1,
          window: 0.01,
        },
        {
          id: 'below',
          set: [
            { part: 'player', param: 'frequency', value: 800 },
            { part: 'motor', param: 'amplitude', value: 0 },
            { part: 'fan', param: 'amplitude', value: 0 },
          ],
          settle: 0.1,
          window: 0.05,
        },
        {
          id: 'above',
          set: [
            { part: 'player', param: 'frequency', value: 1250 },
            { part: 'motor', param: 'amplitude', value: 0 },
            { part: 'fan', param: 'amplitude', value: 0 },
          ],
          settle: 0.1,
          window: 0.04,
        },
      ],
      goals: [
        {
          id: 'note',
          text: 'At 1 kHz, the flute’s note, the amplifier input gets at least 70 % of the voltage.',
          test: 'note',
          measure: { quantity: 'gain', input: source, output, frequency: 1000 },
          min: 0.7,
          unit: '%',
        },
        {
          id: 'motor',
          text: 'At 250 Hz, the motor’s hum, the amplifier input gets at most 25 % of the voltage.',
          test: 'motor',
          measure: { quantity: 'gain', input: source, output, frequency: 250 },
          max: 0.25,
          unit: '%',
        },
        {
          id: 'fan',
          text: 'At 4 kHz, the fan’s hiss, the amplifier input gets at most 25 % of the voltage.',
          test: 'fan',
          measure: { quantity: 'gain', input: source, output, frequency: 4000 },
          max: 0.25,
          unit: '%',
        },
      ],
      bonuses: [
        {
          id: 'sharp',
          text: 'Close to the note, at 800 Hz and at 1250 Hz, the amplifier input gets at most 25 % of the voltage.',
          reward: 10,
          goals: [
            {
              id: 'below',
              test: 'below',
              measure: { quantity: 'gain', input: source, output, frequency: 800 },
              max: 0.25,
              unit: '%',
            },
            {
              id: 'above',
              test: 'above',
              measure: { quantity: 'gain', input: source, output, frequency: 1250 },
              max: 0.25,
              unit: '%',
            },
          ],
        },
      ],
      reward: 30,
      solutions: { goals: resonator(100), bonuses: resonator(1000) },
    },
  },
  {
    id: 'turn-it-to-taste',
    path: 'tone',
    title: 'Turn it to taste',
    summary: 'A potentiometer blends between two filters.',
    after: ['take-the-edge-off', 'clear-the-mud'],
    at: { x: -14.5, y: -5 },
    picture: [{ type: 'potentiometer', params: { position: 0.8 } }],
    parts: [],
    challenge: {
      brief:
        'The guitar has one knob for its sound. **Turned down, it takes the edge off. Turned up, everything gets through.** The low notes stay the same either way.',
      lesson:
        'A **potentiometer** is a resistor with a sliding contact, the **wiper**. Used as two terminals, it is a resistor you can turn. With all three it is a divider, and whatever is at its two ends gets blended.\n\nThe tone knob in an electric guitar uses two terminals: the knob decides how strongly a capacitor to ground may pull on the treble. It works, but most of the change happens in the last bit of the turn.\n\nWith three terminals it can do better. Give one end the original signal and the other end a filtered copy. Halfway is then really halfway.',
      hints: [
        'Start with the low-pass filter from "Take the edge off".',
        'Simple version: put the knob between the capacitor and ground. The less resistance, the stronger the filter.',
        'Mind the direction: position 0 is at end A.',
        'For the bonus, connect end A to the filtered signal, end B to the guitar, and the wiper to the amplifier.',
      ],
      debrief: {
        shown:
          'You made a control that a player can feel. Blending two signals with one knob is an idea you can use again and again.',
        tries: [
          'Listen at 5 kHz while you turn the knob.',
          'Build both versions and compare them at the middle of the turn.',
        ],
        real: 'Potentiometers come in two kinds. B, or linear, changes evenly and suits this blend. A, or logarithmic, is made for volume, because we hear in ratios.',
      },
      listen: [{ signal: 'input.a', loudest: 1 }],
      given: [
        signalSource(
          'player',
          'Guitar',
          { x: 0, y: 0 },
          { frequency: 1000, amplitude: 1, output_resistance: 50 },
        ),
        {
          id: 'tone',
          type: 'potentiometer',
          role: 'Tone',
          at: { x: 14, y: -8 },
          params: { resistance: 100_000, position: 0.5 },
        },
        resistor('input', 'Amplifier input', { x: 24, y: 0 }, { resistance: 1e6 }),
        ground({ x: 0, y: 4 }),
      ],
      wired: [
        ['player.ref', 'ground.gnd'],
        ['input.b', 'player.ref'],
      ],
      tests: [
        {
          id: 'bright',
          set: [
            { part: 'player', param: 'frequency', value: 5000 },
            { part: 'tone', param: 'position', value: 1 },
          ],
          settle: 0.05,
          window: 0.004,
        },
        {
          id: 'dark',
          set: [
            { part: 'player', param: 'frequency', value: 5000 },
            { part: 'tone', param: 'position', value: 0 },
          ],
          settle: 0.05,
          window: 0.004,
        },
        {
          id: 'low-bright',
          set: [
            { part: 'player', param: 'frequency', value: 100 },
            { part: 'tone', param: 'position', value: 1 },
          ],
          settle: 0.05,
          window: 0.05,
        },
        {
          id: 'low-dark',
          set: [
            { part: 'player', param: 'frequency', value: 100 },
            { part: 'tone', param: 'position', value: 0 },
          ],
          settle: 0.05,
          window: 0.05,
        },
        {
          id: 'half',
          set: [
            { part: 'player', param: 'frequency', value: 5000 },
            { part: 'tone', param: 'position', value: 0.5 },
          ],
          settle: 0.05,
          window: 0.004,
        },
      ],
      goals: [
        {
          id: 'bright',
          text: 'With the knob up, at least 85 % of the guitar’s 5 kHz arrives at the amplifier input.',
          test: 'bright',
          measure: { quantity: 'gain', input: source, output, frequency: 5000 },
          min: 0.85,
          unit: '%',
        },
        {
          id: 'dark',
          text: 'With the knob down, at most 20 % of the 5 kHz arrives.',
          test: 'dark',
          measure: { quantity: 'gain', input: source, output, frequency: 5000 },
          max: 0.2,
          unit: '%',
        },
        {
          id: 'low-bright',
          text: 'With the knob up, at least 85 % of the 100 Hz arrives.',
          test: 'low-bright',
          measure: { quantity: 'gain', input: source, output, frequency: 100 },
          min: 0.85,
          unit: '%',
        },
        {
          id: 'low-dark',
          text: 'With the knob down, at least 85 % of the 100 Hz still arrives.',
          test: 'low-dark',
          measure: { quantity: 'gain', input: source, output, frequency: 100 },
          min: 0.85,
          unit: '%',
        },
      ],
      bonuses: [
        {
          id: 'half',
          text: 'With the knob halfway, 40 to 60 % of the 5 kHz arrives.',
          reward: 10,
          goals: [
            {
              id: 'half',
              test: 'half',
              measure: { quantity: 'gain', input: source, output, frequency: 5000 },
              min: 0.4,
              max: 0.6,
              unit: '%',
            },
          ],
        },
      ],
      reward: 30,
      solutions: {
        goals: {
          parts: {
            r: { type: 'resistor', params: { resistance: 10_000 } },
            c: { type: 'capacitor', params: { capacitance: 2.2e-8 } },
          },
          wires: [
            ['player.out', 'r.a'],
            ['r.b', 'input.a'],
            ['c.a', 'input.a'],
            ['c.b', 'tone.wiper'],
            ['tone.a', 'ground.gnd'],
          ],
        },
        bonuses: {
          parts: {
            r: { type: 'resistor', params: { resistance: 4700 } },
            c: { type: 'capacitor', params: { capacitance: 6.8e-8 } },
          },
          wires: [
            ['player.out', 'r.a'],
            ['r.b', 'tone.a'],
            ['c.a', 'tone.a'],
            ['c.b', 'ground.gnd'],
            ['player.out', 'tone.b'],
            ['tone.wiper', 'input.a'],
          ],
        },
      },
    },
  },
  {
    id: 'build-tone-stack',
    path: 'tone',
    title: 'Build: tone stack',
    summary: 'Bass, middle and treble, as in a classic guitar amplifier.',
    after: ['find-the-note', 'turn-it-to-taste'],
    at: { x: -21, y: -8.5 },
    picture: 'tone-stack',
    parts: [],
    challenge: {
      brief:
        "The heart of a guitar amplifier's sound: three knobs, no transistors, one afternoon with a soldering iron. **Build a tone stack where Bass and Treble each do their own job.**",
      lesson:
        'The classic circuit from the 1950s needs only three capacitors, one resistor and the three knobs. Everything shares the same signal, so the knobs influence each other a little. Guitarists consider that a feature.\n\n**Treble** gets its signal through a tiny capacitor that only passes high notes, and blends it with what comes from below. **Bass** sits behind a large capacitor, after a resistor that thins out the treble, and sets how much of the low end adds up. **Middle** lifts the whole lower part off the ground.\n\nWith all knobs in the middle, the mids are scooped out. That is the famous clean sound of American amplifiers. A passive circuit can only take away, so an amplifier stage always follows to make up the loss.',
      hints: [
        'Treble: 250 pF from the preamp to end B, and the wiper is the output.',
        '100 kΩ from the preamp to a common point. From there, 100 nF to end A of Treble and 47 nF to the lower end of Bass.',
        'Bass lies between end A of Treble and Middle. Connect its wiper to its end B, so that turning it up adds resistance.',
        'Middle lies between Bass and ground: end A to ground, the wiper to the lower end of Bass.',
      ],
      debrief: {
        shown:
          'This is the circuit that shaped fifty years of guitar sound, and it is now yours to change.',
        tries: [
          'Set the preamp to 80 Hz, 500 Hz and 5 kHz, and find the knob that rules each one.',
          'Use 560 pF for the treble capacitor. The scoop in the middle moves down, toward the British sound.',
          'Put a recording from the parts list in place of the preamp and play with the knobs.',
        ],
        real: 'It takes away most of the signal, so it needs an amplifier behind it with an input of 1 MΩ or so. Keep the wires short, because at these resistances they pick up hum.',
      },
      listen: [{ signal: 'input.a', loudest: 0.5 }],
      given: [
        signalSource(
          'player',
          'Preamp',
          { x: 0, y: 0 },
          { frequency: 1000, amplitude: 1, output_resistance: 1000 },
        ),
        {
          id: 'treble',
          type: 'potentiometer',
          role: 'Treble',
          at: { x: 14, y: -10 },
          params: { resistance: 250_000, position: 0.5 },
        },
        {
          id: 'bass',
          type: 'potentiometer',
          role: 'Bass',
          at: { x: 22, y: -10 },
          params: { resistance: 250_000, position: 0.5 },
        },
        {
          id: 'middle',
          type: 'potentiometer',
          role: 'Middle',
          at: { x: 30, y: -10 },
          params: { resistance: 10_000, position: 0.5 },
        },
        resistor('input', 'Next stage', { x: 38, y: 0 }, { resistance: 1e6 }),
        ground({ x: 0, y: 4 }),
      ],
      wired: [
        ['player.ref', 'ground.gnd'],
        ['input.b', 'player.ref'],
      ],
      tests: [
        {
          id: 'treble-up',
          set: [
            { part: 'player', param: 'frequency', value: 5000 },
            { part: 'bass', param: 'position', value: 0.5 },
            { part: 'middle', param: 'position', value: 0.5 },
            { part: 'treble', param: 'position', value: 1 },
          ],
          settle: 0.1,
          window: 0.004,
        },
        {
          id: 'treble-down',
          set: [
            { part: 'player', param: 'frequency', value: 5000 },
            { part: 'bass', param: 'position', value: 0.5 },
            { part: 'middle', param: 'position', value: 0.5 },
            { part: 'treble', param: 'position', value: 0 },
          ],
          settle: 0.1,
          window: 0.004,
        },
        {
          id: 'bass-up',
          set: [
            { part: 'player', param: 'frequency', value: 80 },
            { part: 'bass', param: 'position', value: 1 },
            { part: 'middle', param: 'position', value: 0.5 },
            { part: 'treble', param: 'position', value: 0.5 },
          ],
          settle: 0.3,
          window: 0.05,
        },
        {
          id: 'bass-down',
          set: [
            { part: 'player', param: 'frequency', value: 80 },
            { part: 'bass', param: 'position', value: 0 },
            { part: 'middle', param: 'position', value: 0.5 },
            { part: 'treble', param: 'position', value: 0.5 },
          ],
          settle: 0.3,
          window: 0.05,
        },
        {
          id: 'middle-up',
          set: [
            { part: 'player', param: 'frequency', value: 500 },
            { part: 'bass', param: 'position', value: 0.5 },
            { part: 'middle', param: 'position', value: 1 },
            { part: 'treble', param: 'position', value: 0.5 },
          ],
          settle: 0.2,
          window: 0.01,
        },
        {
          id: 'middle-down',
          set: [
            { part: 'player', param: 'frequency', value: 500 },
            { part: 'bass', param: 'position', value: 0.5 },
            { part: 'middle', param: 'position', value: 0 },
            { part: 'treble', param: 'position', value: 0.5 },
          ],
          settle: 0.2,
          window: 0.01,
        },
      ],
      goals: [
        {
          id: 'treble-up',
          text: 'With Treble up, the next stage gets at least 60 % of the 5 kHz.',
          test: 'treble-up',
          measure: { quantity: 'gain', input: source, output, frequency: 5000 },
          min: 0.6,
          unit: '%',
        },
        {
          id: 'treble-down',
          text: 'With Treble down, the next stage gets at most 10 % of the 5 kHz.',
          test: 'treble-down',
          measure: { quantity: 'gain', input: source, output, frequency: 5000 },
          max: 0.1,
          unit: '%',
        },
        {
          id: 'bass-up',
          text: 'With Bass up, the next stage gets at least 25 % of the 80 Hz.',
          test: 'bass-up',
          measure: { quantity: 'gain', input: source, output, frequency: 80 },
          min: 0.25,
          unit: '%',
        },
        {
          id: 'bass-down',
          text: 'With Bass down, the next stage gets at most 10 % of the 80 Hz.',
          test: 'bass-down',
          measure: { quantity: 'gain', input: source, output, frequency: 80 },
          max: 0.1,
          unit: '%',
        },
      ],
      bonuses: [
        {
          id: 'middle',
          text: 'Middle works on 500 Hz: at least 9 % arrives with the knob up, and at most 5 % with it down.',
          reward: 15,
          goals: [
            {
              id: 'up',
              test: 'middle-up',
              measure: { quantity: 'gain', input: source, output, frequency: 500 },
              min: 0.09,
              unit: '%',
            },
            {
              id: 'down',
              test: 'middle-down',
              measure: { quantity: 'gain', input: source, output, frequency: 500 },
              max: 0.05,
              unit: '%',
            },
          ],
        },
      ],
      reward: 50,
      solutions: {
        goals: {
          parts: {
            slope: { type: 'resistor', params: { resistance: 100_000 } },
            c1: { type: 'capacitor', params: { capacitance: 2.5e-10 } },
            c2: { type: 'capacitor', params: { capacitance: 1e-7 } },
            c3: { type: 'capacitor', params: { capacitance: 4.7e-8 } },
          },
          wires: [
            ['player.out', 'c1.a'],
            ['c1.b', 'treble.b'],
            ['treble.wiper', 'input.a'],
            ['player.out', 'slope.a'],
            ['slope.b', 'c2.a'],
            ['c2.b', 'treble.a'],
            ['slope.b', 'c3.a'],
            ['c3.b', 'bass.b'],
            ['treble.a', 'bass.a'],
            ['bass.wiper', 'bass.b'],
            ['bass.b', 'middle.wiper'],
            ['middle.a', 'ground.gnd'],
          ],
        },
      },
    },
  },
];
