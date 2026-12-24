import type { Guide } from '../../model/types.ts';
import { voltage } from '../bench.ts';

export const salvage: Record<string, Guide> = {
  'which-leg-is-which': {
    steps: [
      {
        id: 'kind',
        title: 'Ask the tester',
        why: 'Three legs, no print. The tester tries every combination and shows the kind of part, and which leg is the base (B), the collector (C) and the emitter (E).',
        act: 'Pull the transistor onto the socket, each leg on another number, and press the blue button. Write down what it says, then pull the transistor back.',
      },
      {
        id: 'load',
        title: 'What does it switch?',
        why: 'The light already ends at ground, so the switch belongs on its **plus side**. That is the place of a PNP: emitter to plus, collector to the light. Its base wakes it up when it is pulled down.',
      },
      {
        id: 'base',
        title: 'A small current is enough',
        why: 'The button only has to carry the current of the base. A resistor sets it. Without one, the base would burn.',
        take: [
          {
            part: 'rb',
            as: 'from the base to the button',
            name: 'RB',
            at: { x: 4, y: 1 },
            rotation: 90,
          },
        ],
        byHand: true,
        act: 'Connect the transistor as the tester showed it: E to +9 V, C to the 330 Ω, B through the 10 kΩ to the button. Then hold the button down.',
      },
    ],
    meaning: {
      lit: {
        low: 'Pressed, the light is too weak. If it is faint, collector and emitter are probably swapped. If it is dark, compare the base with what the tester shows.',
      },
      dark: {
        high: 'It is lit although nobody presses. The base may only be connected to the resistor.',
      },
      button: {
        high: 'The button carries too much. Only the current of the base should go through it, held small by a resistor.',
      },
      'light-touch/button': {
        high: 'The base gets more than it needs. The tester shows hFE: the current of the light divided by that is enough. Two or three times as much is a safe choice.',
      },
    },
    again: {
      story:
        'A small PNP shall switch a 40 mA lamp at 5 V. You allow 0.5 mA for its base, and 0.7 V stay between emitter and base. Which base resistor?',
      sum: {
        question: 'Which resistor lets 0.5 mA flow?',
        formula: 'R_B = (V - V_BE) / I_B',
        gives: ['base resistor', 'Ω'],
        known: {
          V: [5, 'V', 'the supply'],
          V_BE: [0.7, 'V', 'between emitter and base'],
          I_B: [0.0005, 'A', 'for the base'],
        },
      },
      decoys: [[0.04, 'A']],
      because:
        'The lamp tells you how much gain you need, here 80. The resistor only sees the base current.',
    },
  },
  'the-worn-print': {
    steps: [
      {
        id: 'measure',
        title: 'Read it with the tester',
        why: 'The tester fills the capacitor through a resistor that it knows, and stops the time. Twice the capacitor takes twice as long.',
        act: 'Pull the capacitor onto the socket, its legs on two different numbers, and press the blue button. Then pull it back.',
        sum: false,
      },
      {
        id: 'resistor',
        title: 'The resistor that fits',
        why: 'Capacitor in line, resistor to ground: a high-pass filter. One of the two is given, so you choose the other.',
        take: [
          {
            part: 'r0',
            as: 'ends at ground',
            at: { x: 15, y: 0 },
            rotation: 90,
          },
        ],
        act: 'The guitar goes to the old capacitor, and its other end to the amplifier.',
        yours: {
          wires: [['worn.b', 'r0.a']],
          ask: 'The resistor ends at ground. On which side of the old capacitor does it start, so that **the low notes** are lost?',
          because:
            'Behind the capacitor, the two are a high-pass. In front of it, the resistor would change nothing.',
        },
      },
      {
        id: 'left',
        title: 'Predict what is left at 1 kHz',
        why: 'You took a standard value, so the corner lies at 970 Hz. At the corner itself, 71 % of the wave is left.',
      },
    ],
    meaning: {
      corner: {
        low: 'The corner lies above 1 kHz. A larger resistor moves it down.',
        high: 'The corner lies below 1 kHz. A smaller resistor moves it up.',
      },
      low: {
        high: 'Too much of the low notes gets through. The capacitor has to be in line and the resistor to ground, not the other way round.',
      },
      used: {
        low: 'Hardly anything flows through the old capacitor. It has to be the only way from the guitar to the amplifier.',
      },
      'exact/corner': {
        low: 'Close, but the corner lies a little too high. Two resistors in a row give the values in between.',
        high: 'Close, but the corner lies a little too low. Two resistors in a row give the values in between.',
      },
    },
    again: {
      story:
        'The next one without a print reads 47 nF. This time the filter shall begin at 300 Hz and not at 1 kHz. Which resistor goes to ground?',
      sum: {
        question: 'Which resistor puts the corner at 300 Hz?',
        formula: 'R = 1 / (2 * π * f_c * C)',
        gives: ['resistance', 'Ω'],
        known: {
          f_c: [300, 'Hz', 'where the filter should begin'],
          C: [4.7e-8, 'F', 'as the tester shows it'],
        },
      },
      decoys: [[1000, 'Hz']],
      because: 'A lower corner and a smaller capacitor both ask for a larger resistor.',
    },
  },
  'made-to-measure': {
    steps: [
      {
        id: 'middle',
        title: 'Where should it rest?',
        why: 'The collector should rest in the middle, so that a wave has room both ways. Then the 2.2 kΩ on top take the other half of the supply, and that gives you the current.',
      },
      {
        id: 'base',
        title: 'Measure, then calculate',
        why: 'Transistors of the same type differ a lot. **hFE** says how many times larger the collector current is than the base current. The tester shows it for this one.',
        sum: {
          question: 'Which resistor suits this transistor?',
          formula: 'R_B = (V - V_BE) * h_FE / I_C',
          gives: ['base resistor', 'Ω'],
          known: {
            V: [9, 'V', 'the supply'],
            V_BE: [0.65, 'V', 'between base and emitter'],
            h_FE: [274, '', 'as the tester shows it'],
            I_C: [0.00205, 'A', 'from the last step'],
          },
          ask: ['h_FE', 'I_C'],
          read: 'h_FE',
          choose: 1_100_000,
        },
        take: [
          { part: 'rb', as: 'from 9 V to the base', name: 'RB', at: { x: 4, y: -5 }, rotation: 90 },
        ],
        byHand: true,
        act: 'Connect the transistor as the tester showed it: C to the 2.2 kΩ, E to ground, B to the new resistor.',
        watch: {
          about: 'At the collector',
          signal: voltage('rc.b', 'ground.gnd'),
          expect: 4.4,
          goal: 'rest',
          far: 'Near 9 V, no current flows. Near 0 V, there is far too much. Compare the legs with what the tester shows.',
        },
      },
      {
        id: 'rest',
        title: 'Go through it backwards',
        why: 'From the resistor to the base current, from there to the collector current, and on to the voltage. This is how you check any such circuit.',
      },
    ],
    meaning: {
      rest: {
        low: 'It rests too low, so too much current flows. The base resistor has to be larger.',
        high: 'It rests too high, so too little current flows. The base resistor has to be smaller. With swapped legs, hFE is only a fraction.',
      },
      through: {
        low: 'Too little current flows through the transistor. Compare its legs with what the tester shows.',
        high: 'Too much current flows through the transistor. The base resistor has to be larger.',
      },
      'play/gain': {
        low: 'The guitar has to reach the base, through a capacitor that keeps the steady voltage away from it.',
      },
    },
    again: {
      story:
        'Another transistor shows an hFE of 180. The supply has 12 V, 0.65 V stay at the base, and 1.5 mA shall flow. It could stand 100 mA. Which base resistor?',
      sum: {
        question: 'Which base resistor suits this transistor?',
        formula: 'R_B = (V - V_BE) * h_FE / I_C',
        gives: ['base resistor', 'Ω'],
        known: {
          V: [12, 'V', 'the supply'],
          V_BE: [0.65, 'V', 'between base and emitter'],
          h_FE: [180, '', 'as the tester shows it'],
          I_C: [0.0015, 'A', 'the current that you want'],
        },
      },
      decoys: [[0.1, 'A']],
      because: 'What it could stand is only a limit. You calculate with the current that you want.',
    },
  },
};
