import type { TheoryStep } from '../../model/types.ts';

export const salvage: Record<string, TheoryStep[]> = {
  'which-leg-is-which': [
    {
      id: 'kind',
      title: 'NPN and PNP are mirror images',
      purpose:
        'The tester tells you the kind first, because everything else follows from it. In both kinds a small base current opens the way between collector and emitter. Only the directions are turned around.',
      table: {
        head: ['', 'NPN', 'PNP'],
        rows: [
          ['Base current flows', 'in', 'out'],
          ['It opens with the base', 'above the emitter', 'below the emitter'],
          ['Emitter goes to', 'ground', 'plus'],
          ['It switches the load', 'at its ground side', 'at its plus side'],
        ],
      },
      use: 'The LED here is already connected to ground. So the switch belongs on its plus side, and that is the place of a PNP.',
    },
    {
      id: 'load',
      title: 'What the transistor has to carry',
      purpose:
        'When it is fully open, the transistor keeps hardly any voltage for itself, about 0.1 V. The rest is shared by the LED and its resistor, and they decide the current.',
      law: { name: "Ohm's law behind an open transistor", formula: 'I_C = (V - V_CE - V_LED) / R' },
      sum: {
        question: 'How much current flows through the LED?',
        gives: ['collector current', 'A'],
        known: {
          V: [9, 'V', 'the supply'],
          V_CE: [0.1, 'V', 'left across the open transistor'],
          V_LED: [2.1, 'V', 'a green LED'],
          R: [330, 'Ω', 'the LED resistor'],
        },
        measuredBy: { goal: 'lit', within: 0.05 },
      },
      use: 'Compare it with the first goal after the test. If you measure much less, collector and emitter are probably swapped.',
    },
    {
      id: 'base',
      title: 'The base resistor sets the small current',
      purpose:
        'From the emitter at 9 V to the base, about 0.7 V is lost. The resistor gets the rest and turns it into the base current, which is all that the button has to carry. Without the resistor, that current would destroy the transistor.',
      law: { name: 'Base resistor', formula: 'R_B = (V - V_BE) / I_B' },
      sum: {
        question: 'Which resistor lets 0.8 mA flow?',
        gives: ['base resistor', 'Ω'],
        known: {
          V: [9, 'V', 'the supply'],
          V_BE: [0.7, 'V', 'between emitter and base'],
          I_B: [0.0008, 'A', 'well below the 2 mA that are allowed'],
        },
        choose: 10_000,
      },
      use: 'From the base to the free side of the button. The other side is at ground.',
    },
    {
      id: 'enough',
      title: 'How little is enough?',
      purpose:
        'The tester also shows the gain, **hFE**. The base needs at least the load current divided by it. Give it about three times as much, so that the transistor is fully open and stays cool.',
      law: { name: 'Base current for a switch', formula: 'I_B = 3 * I_C / h_FE' },
      sum: {
        question: 'What does the base need for 21 mA?',
        gives: ['base current', 'A'],
        known: {
          I_C: [0.021, 'A', 'the LED'],
          h_FE: [302, '', 'as the tester shows it'],
        },
      },
      use: 'For the bonus. With about 0.2 mA, the formula of the last step gives around 40 kΩ. 47 kΩ still leaves more than twice what is needed.',
    },
  ],
  'the-worn-print': [
    {
      id: 'measure',
      title: 'How the tester measures a capacitor',
      purpose:
        'It charges the capacitor through a resistor that it knows, and stops the time until a certain voltage is reached. A capacitor of twice the size takes twice as long. That is why nothing else may be connected: it would take a part of the current.',
      law: { name: 'Charging to a share a', formula: 't = 0 - R * C * ln(1 - a)' },
      sum: {
        question: 'How long do 82 nF take to half of the voltage, through 470 kΩ?',
        gives: ['time', 's'],
        known: {
          R: [470_000, 'Ω', 'a resistor inside the tester'],
          C: [8.2e-8, 'F', 'the capacitor'],
          a: [0.5, '', 'half of the voltage'],
        },
      },
      use: 'Pull the capacitor onto the socket with its legs on two different numbers, and press the blue button.',
    },
    {
      id: 'resistor',
      title: 'The resistor puts the corner in place',
      purpose:
        'Capacitor in line, resistor to ground: a high-pass filter. At the corner frequency, both resist the current equally. One of the two is given, so the other follows.',
      law: { name: 'Corner frequency', formula: 'f_c = 1 / (2 * π * R * C)' },
      sum: {
        question: 'Which resistor puts the corner at 1 kHz?',
        formula: 'R = 1 / (2 * π * f_c * C)',
        gives: ['resistance', 'Ω'],
        known: {
          f_c: [1000, 'Hz', 'where the booster should begin'],
          C: [8.2e-8, 'F', 'as the tester shows it'],
        },
        read: 'C',
        choose: 2000,
      },
      use: 'From the amplifier input to ground. The input itself has 1 MΩ, which is too much to matter. For the bonus, come closer with 1.8 kΩ and 150 Ω one after the other.',
    },
    {
      id: 'left',
      title: 'What is left at the corner',
      purpose:
        'At the corner itself, 71 % of the voltage is left and not half, because the voltages of capacitor and resistor reach their peaks at different times. Below it, less and less gets through.',
      law: { name: 'Gain of a high-pass filter', formula: 'A = 1 / sqrt(1 + (f_c / f) ^ 2)' },
      sum: {
        question: 'How much of 1 kHz gets through with 2 kΩ?',
        gives: ['share that gets through', '%'],
        known: {
          f_c: [970, 'Hz', 'the corner with 2 kΩ'],
          f: [1000, 'Hz', 'the note in the test'],
        },
        measuredBy: { goal: 'corner', within: 0.01 },
      },
      use: 'Put in 100 Hz as well, and you have the second goal.',
    },
  ],
  'made-to-measure': [
    {
      id: 'middle',
      title: 'The collector resistor turns current into voltage',
      purpose:
        'The more current the transistor draws, the more voltage the resistor takes, and the lower the collector goes. With half of the supply left on either side, a wave has the most room.',
      law: { name: 'Resting current', formula: 'I_C = (V - V_C) / R_C' },
      sum: {
        question: 'Which current puts the collector in the middle?',
        gives: ['collector current', 'A'],
        known: {
          V: [9, 'V', 'the supply'],
          V_C: [4.5, 'V', 'the middle'],
          R_C: [2200, 'Ω', 'the collector resistor'],
        },
      },
      use: 'Emitter to ground, collector to the lower end of the resistor. The tester tells you which leg is which.',
    },
    {
      id: 'base',
      title: 'The base resistor is made to measure',
      purpose:
        'The base needs the collector current divided by **hFE**. That is a few millionths of an ampere, so the resistor is large. This is the only place where the gain of this one transistor enters, and that is why you measured it.',
      law: { name: 'Base resistor', formula: 'R_B = (V - V_BE) * h_FE / I_C' },
      sum: {
        question: 'Which resistor suits this transistor?',
        gives: ['base resistor', 'Ω'],
        known: {
          V: [9, 'V', 'the supply'],
          V_BE: [0.65, 'V', 'between base and emitter'],
          h_FE: [274, '', 'as the tester shows it'],
          I_C: [0.00205, 'A', 'from the last step'],
        },
        choose: 1_100_000,
      },
      use: 'From 9 V to the base. Put in 100 for hFE to see how far off a guess would have been.',
    },
    {
      id: 'rest',
      title: 'Predict where the collector rests',
      purpose:
        'Now go through the circuit in the other direction. The resistor sets the base current, the transistor multiplies it, and the collector resistor turns the result into voltage.',
      law: {
        name: 'Resting voltage',
        formula: 'V_C = V - R_C * h_FE * (V - V_BE) / R_B',
      },
      sum: {
        question: 'Where does the collector rest with 1.1 MΩ?',
        gives: ['voltage at the collector', 'V'],
        known: {
          V: [9, 'V', 'the supply'],
          R_C: [2200, 'Ω', 'the collector resistor'],
          h_FE: [274, '', 'as the tester shows it'],
          V_BE: [0.65, 'V', 'between base and emitter'],
          R_B: [1_100_000, 'Ω', 'your base resistor'],
        },
        measuredBy: { goal: 'rest', within: 0.04 },
      },
      use: 'Try hFE at 200 and at 400 here. Both can happen with transistors of the same name, and that is the weakness of this circuit.',
    },
    {
      id: 'gain',
      title: 'How much louder it gets',
      purpose:
        'A tiny change at the base changes the collector current by a large factor, and that factor depends only on the resting current. 26 mV is a constant of nature at room temperature. The capacitor in front lets the wave in and keeps the resting voltage of the base away from the guitar.',
      law: { name: 'Gain of the stage', formula: 'A = I_C * R_C / V_T' },
      sum: {
        question: 'How many times larger does the wave get?',
        gives: ['gain', '×'],
        known: {
          I_C: [0.00205, 'A', 'the resting current'],
          R_C: [2200, 'Ω', 'the collector resistor'],
          V_T: [0.026, 'V', 'at room temperature'],
        },
        measuredBy: { bonus: 'play', goal: 'gain', within: 0.08 },
      },
      use: 'For the bonus. 10 mV from the guitar become well over a volt.',
    },
  ],
};
