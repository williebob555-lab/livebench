import type { Guide } from '../../model/types.ts';
import { voltage } from '../bench.ts';

const input = voltage('input.a', 'input.b');

export const tone: Record<string, Guide> = {
  'take-the-edge-off': {
    steps: [
      {
        id: 'capacitor',
        title: 'A way out for the hiss',
        why: 'For slow waves, a capacitor is a wall. For fast ones it is nearly a wire. So from the signal to ground, it leads away what is **high** and leaves the rest alone.',
      },
      {
        id: 'resistor',
        title: 'Give it something to work against',
        why: 'On its own, the capacitor loses against a strong player. A resistor in front makes the two a divider. Where both are equally strong lies the **corner**. Put it between the music and the hiss.',
        take: [
          { part: 'r', as: 'in line', at: { x: 8, y: -6 } },
          { part: 'c', as: 'from its far end to ground', at: { x: 15, y: 2 }, rotation: 90 },
        ],
        act: 'The resistor goes in line.',
        yours: {
          wires: [['c.a', 'input.a']],
          ask: 'The capacitor ends at ground. On which side of the resistor should it catch the hiss?',
          because:
            'Behind the resistor, the two are a divider. In front of it, the player would simply push the hiss past the capacitor.',
        },
      },
      {
        id: 'left',
        title: 'Predict what is left of the hiss',
        why: 'Far above the corner, ten times the frequency leaves a tenth. The hiss lies twenty times above it.',
      },
    ],
    meaning: {
      music: {
        low: 'The corner lies too low and takes music with it. A smaller resistor or capacitor moves it up.',
      },
      hiss: {
        high: 'The corner lies too high, or there is no resistor for the capacitor to work against. A larger resistor or capacitor moves it down.',
      },
      'steep/hiss': {
        high: 'One filter cannot do both. Put a second one behind it, with ten times the resistance and a tenth of the capacitance, so that it does not load the first.',
      },
    },
    again: {
      story:
        'A cheap microphone whistles at 15 kHz. Speech reaches up to 3 kHz, so you put the corner there. The resistor is 2.2 kΩ. Which capacitor?',
      sum: {
        question: 'Which capacitor puts the corner at 3 kHz?',
        formula: 'C = 1 / (2 * π * R * f_c)',
        gives: ['capacitance', 'F'],
        known: {
          R: [2200, 'Ω', 'the resistor in line'],
          f_c: [3000, 'Hz', 'where the filter should begin'],
        },
      },
      decoys: [[15_000, 'Hz']],
      because:
        'The corner belongs at the end of what you want to keep. What disturbs then lies above it, and the further, the less of it is left.',
    },
  },
  'clear-the-mud': {
    steps: [
      {
        id: 'resistor',
        title: 'Know what is there already',
        why: 'Now the low end has to go, so the capacitor stands **in line** and the resistor goes to ground. But the recorder has 10 kΩ to ground too, beside yours. The filter only sees both together.',
      },
      {
        id: 'capacitor',
        title: 'Hold back the slow waves',
        why: 'A slow wave leaves the capacitor time to charge up and push back. Put the corner between the rumble at 50 Hz and the voice.',
        take: [
          { part: 'c', as: 'in line', at: { x: 8, y: -6 } },
          { part: 'r', as: 'from its far end to ground', at: { x: 15, y: 2 }, rotation: 90 },
        ],
        act: 'It is the filter from "Take the edge off" with its two parts swapped.',
        yours: {
          wires: [['r.a', 'input.a']],
          ask: 'The resistor ends at ground. On which side of the capacitor does it start, so that **the rumble** is lost?',
          because:
            'Behind the capacitor, slow waves lose most of their voltage before they get here. In front of it, the resistor would change nothing.',
        },
      },
      {
        id: 'left',
        title: 'Predict what is left of the rumble',
        why: 'Below the corner, half the frequency leaves about half of the signal. The rumble lies seven times below it.',
      },
    ],
    meaning: {
      rumble: {
        high: 'The corner lies too low. A smaller capacitor or a smaller resistor moves it up. Without a resistor of your own, only the 10 kΩ of the recorder count.',
      },
      voice: {
        low: 'The corner lies too high and takes the voice with it. A larger capacitor moves it down.',
      },
      'steep/rumble': {
        high: 'One filter is not steep enough. A second capacitor in line makes another filter, together with the 10 kΩ of the recorder.',
      },
    },
    again: {
      story:
        'A turntable rumbles at 10 Hz. You want the corner at 30 Hz, so that the bass stays. The amplifier input is 47 kΩ, and you add no resistor of your own. Which capacitor?',
      sum: {
        question: 'Which capacitor puts the corner at 30 Hz?',
        formula: 'C = 1 / (2 * π * R * f_c)',
        gives: ['capacitance', 'F'],
        known: {
          R: [47_000, 'Ω', 'what the capacitor feeds'],
          f_c: [30, 'Hz', 'where the filter should begin'],
        },
      },
      decoys: [[10, 'Hz']],
      because:
        'About 0.1 µF. Such a rumble filter costs one part, because the input already brings the resistor.',
    },
  },
  'find-the-note': {
    steps: [
      {
        id: 'coil',
        title: 'A way out for the low end',
        why: 'A **coil** is the opposite of a capacitor: nearly a wire for slow waves, and a wall for fast ones. From the signal to ground it leads the motor away.',
      },
      {
        id: 'capacitor',
        title: 'Balance the two at one note',
        why: 'Beside it, a capacitor leads the fan away. At just one frequency, both resist equally, and what one takes the other gives back. There, nothing is led away. This is **resonance**.',
        take: [
          { part: 'l', as: 'from the signal to ground', at: { x: 11, y: 3 }, rotation: 90 },
          { part: 'c1', as: 'beside the coil', at: { x: 15, y: 3 }, rotation: 90 },
          {
            part: 'c2',
            as: 'also beside it, to make up the rest',
            at: { x: 19, y: 3 },
            rotation: 90,
          },
        ],
        act: 'Nobody sells 2.53 µF. Side by side, 2.2 and 0.33 µF add up to it.',
      },
      {
        id: 'resistor',
        title: 'How picky should it be?',
        why: 'A resistor in line leaves the decision to coil and capacitor. The larger it is, the narrower the peak. The measure for that is called **Q**.',
        take: [{ part: 'r', as: 'in line', at: { x: 6, y: -6 } }],
        act: 'Coil and capacitors lie side by side, from the amplifier input to ground.',
        yours: {
          wires: [['r.b', 'input.a']],
          ask: 'The resistor starts at the player. Where does it lead, so that coil and capacitors **decide** what gets through?',
          because: 'Now everything has to pass the point where they lead away the rest.',
        },
      },
      {
        id: 'left',
        title: 'Predict what is left of the motor',
        why: 'At the note itself everything passes. Q says how quickly it falls on both sides. The motor lies two octaves below the flute.',
      },
    ],
    meaning: {
      note: {
        low: 'The peak lies beside the note, or the resistor in line is so large that the coil itself takes too much. Work out again which capacitor belongs to your coil at 1 kHz.',
      },
      motor: {
        high: 'The low end is not led away. The coil belongs between the signal and ground, with a resistor in front of it. A larger one makes the filter pickier.',
      },
      fan: {
        high: 'The high end is not led away. The capacitors belong between the signal and ground, with a resistor in front of them. A larger one makes the filter pickier.',
      },
      'sharp/below': {
        high: 'For this, Q has to be about 8. Raise the resistor, and take a coil with little resistance of its own.',
      },
      'sharp/above': {
        high: 'For this, Q has to be about 8. Raise the resistor, and take a coil with little resistance of its own.',
      },
    },
    again: {
      story:
        'A whistle at 2 kHz shall switch on a light, and the talk around 500 Hz shall not. Your coil has 4.7 mH. Which capacitor goes beside it?',
      sum: {
        question: 'Which capacitor resonates at the whistle?',
        formula: 'C = 1 / ((2 * π * f_0) ^ 2 * L)',
        gives: ['capacitance', 'F'],
        known: {
          f_0: [2000, 'Hz', 'the note to find'],
          L: [0.0047, 'H', 'the coil'],
        },
      },
      decoys: [[500, 'Hz']],
      because:
        'The pair answers to one note only. Old radios found their station in just this way.',
    },
  },
  'turn-it-to-taste': {
    steps: [
      {
        id: 'filter',
        title: 'Begin with the dark sound',
        why: 'With the knob all the way down, this should be the filter that you know: a resistor in line, and a capacitor to ground. Its corner decides how dark "down" is.',
        take: [{ part: 'r', as: 'in line', at: { x: 6, y: -14 } }],
        act: 'It goes between the player and the amplifier input. The capacitor comes next.',
      },
      {
        id: 'bright',
        title: 'Put the knob in its way',
        why: 'Between the capacitor and ground, the knob is a resistor that you can turn. All the way up, 100 kΩ block the way out, and the treble stays.',
        take: [
          { part: 'c', as: 'from the input to the wiper', at: { x: 20, y: -11 }, rotation: 180 },
        ],
        act: 'End A of the knob is at ground.',
        watch: {
          about: 'At the input, from peak to peak',
          signal: input,
          as: 'swing',
          expect: 1.7,
          far: 'The capacitor has to end at the wiper, and end A of the knob at ground.',
        },
        yours: {
          wires: [['c.b', 'tone.wiper']],
          ask: 'Turning should change how much resistance lies **between the capacitor and ground**. Which contact of the knob does the capacitor need?',
          because:
            'The wiper moves, and with it the length of the way to end A. Between A and B, the resistance never changes.',
        },
      },
      {
        id: 'dark',
        title: 'Predict the other end',
        why: 'All the way down, the knob is a wire, and only the filter from the first step is left.',
      },
    ],
    meaning: {
      bright: {
        low: 'With the knob up, treble still gets away. The knob has to stand between the capacitor and ground, and it has to be much larger than the resistor in line.',
      },
      dark: {
        high: 'With the knob down, too much treble is left. The corner lies too high, so take a larger capacitor or a larger resistor.',
      },
      'low-bright': {
        low: 'Low notes get lost although the knob is up. The resistor in line should be small against everything behind it.',
      },
      'low-dark': {
        low: 'The corner lies so low that it takes the bass with it. A smaller capacitor moves it up.',
      },
      'half/half': {
        low: 'The change is not spread evenly over the turn. Let the knob blend between the bright signal at one end and the dark one at the other.',
        high: 'The change is squeezed into the lowest part of the turn. Let the knob blend between the bright signal at one end and the dark one at the other.',
      },
    },
    again: {
      story:
        'The tone knob of a guitar has 250 kΩ and goes to a capacitor. The pickup has 8 kΩ inside, and your own circuit used 100 kΩ. With the knob all the way up, how much of the treble arrives?',
      sum: {
        question: 'How much of the treble arrives with the knob up?',
        formula: 'A = R_knob / (R_knob + R)',
        gives: ['share that arrives', '%'],
        known: {
          R_knob: [250_000, 'Ω', 'the knob, all the way up'],
          R: [8000, 'Ω', 'inside the pickup'],
        },
      },
      decoys: [[100_000, 'Ω']],
      because:
        'For the treble the capacitor is nearly a wire, so two resistances share the voltage. That is why the size of a tone knob changes the sound of a guitar even at 10.',
    },
  },
  'build-tone-stack': {
    steps: [
      {
        id: 'treble',
        title: 'Treble: only the top gets in',
        why: 'Three knobs, three filters you know. The first is a high-pass: a tiny capacitor in front of the Treble knob only lets the high end into it.',
        take: [{ part: 'c1', as: 'from the preamp to Treble', at: { x: 7, y: -18 } }],
        act: 'It goes to end B of Treble.',
        yours: {
          wires: [['treble.wiper', 'input.a']],
          ask: 'The high end comes in at one end of Treble, the rest at the other. Where does the output take **a mix of both**?',
          because:
            'The wiper slides between the two ends, so the knob decides how much of each gets out.',
        },
      },
      {
        id: 'slope',
        title: 'The rest takes another way',
        why: 'The **slope resistor** leads bass and middle to a common point. Two larger capacitors start there. The higher the note, the more they load that point.',
        take: [
          { part: 'slope', as: 'slope resistor', name: 'Rslope', at: { x: 6, y: -6 } },
          { part: 'c3', as: 'from there toward Middle', at: { x: 16, y: -5 } },
        ],
        act: 'The capacitor ends where the wiper of Middle meets the end of Bass.',
      },
      {
        id: 'bass',
        title: 'Bass: a divider for low notes',
        why: 'For the lowest notes, the larger capacitor is nearly a wire. So the slope resistor and the Bass knob form a divider. More resistance in the knob means more bass.',
        take: [{ part: 'c2', as: 'from the slope resistor to Bass', at: { x: 7, y: -11 } }],
        act: 'It ends where Treble and Bass meet. The wiper of Bass is joined to its end B.',
      },
      {
        id: 'middle',
        title: 'Middle: off the ground',
        why: 'In the middle, both capacitors are nearly wires. Only the small Middle knob keeps the signal off the ground, with the slope resistor above it.',
      },
    ],
    meaning: {
      'treble-up': {
        low: 'The treble does not get through. The way from the preamp over the tiny capacitor to end B of Treble has to be free, with its wiper at the output.',
      },
      'treble-down': {
        high: 'Too much treble comes along the lower way. The larger capacitors have to lead it to ground, through Middle.',
      },
      'bass-up': {
        low: 'The bass is lost. It comes through the slope resistor and the 100 nF, and the Bass knob has to hold it off the ground.',
      },
      'bass-down': {
        high: 'With Bass down, the lower way should be nearly at ground. Join the wiper of Bass to its end B, so that turning it down takes its resistance away.',
      },
      'middle/up': {
        low: 'With Middle up, more should be left. Its end A goes to ground, and its wiper to the lower end of Bass.',
      },
      'middle/down': {
        high: 'With Middle down, the middle should almost vanish. Its wiper then has to touch ground.',
      },
    },
    again: {
      story:
        'Another amplifier has a slope resistor of 56 kΩ, a Middle knob of 25 kΩ and a Bass knob of 1 MΩ. How much of the middle is left with Middle all the way up?',
      sum: {
        question: 'How much of the middle is left?',
        formula: 'A = R_middle / (R_middle + R_slope)',
        gives: ['share that is left', '%'],
        known: {
          R_middle: [25_000, 'Ω', 'the Middle knob, all the way up'],
          R_slope: [56_000, 'Ω', 'the slope resistor'],
        },
      },
      decoys: [[1_000_000, 'Ω']],
      because:
        'Three times as much as in your circuit. A small slope resistor and a large Middle knob are what makes some amplifiers sound full, and others scooped.',
    },
  },
};
