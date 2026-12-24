import type { TheoryStep } from '../../model/types.ts';

export const amplifiers: Record<string, TheoryStep[]> = {
  'small-moves-big': [
    {
      id: 'lamp',
      title: 'Begin with what the lamp wants',
      purpose:
        'Always design a switch from the load backwards. The lamp sits between 12 V and the collector, so its current is the **collector current** that the transistor has to let through.',
      law: { name: 'Electrical power', formula: 'P = V * I' },
      sum: {
        question: 'How much current does the lamp take?',
        formula: 'I_C = P / V',
        gives: ['collector current', 'A'],
        known: {
          P: [1.2, 'W', 'power of the lamp'],
          V: [12, 'V', 'the supply'],
        },
      },
      use: 'A cold lamp takes about ten times as much for a moment. That is why a transistor for 1.5 A is a better choice here than one for 200 mA.',
    },
    {
      id: 'transistor',
      title: 'The transistor multiplies',
      purpose:
        'The current into the base opens the way from collector to emitter for a current up to β times as large. β differs from one transistor to the next, so a switch gets a few times more base current than it needs. This **overdrive** makes sure that it opens fully, whatever its β is.',
      law: { name: 'Current gain', formula: 'I_C = β * I_B' },
      sum: {
        question: 'How much base current is right, with three times the minimum?',
        formula: 'I_B = 3 * I_C / β',
        gives: ['base current', 'A'],
        known: {
          I_C: [0.1, 'A', 'the lamp'],
          β: [100, '', 'a careful guess for an S8050'],
        },
      },
      use: 'That stays below the 5 mA that the control signal may give.',
    },
    {
      id: 'resistor',
      title: 'The base needs a resistor',
      purpose:
        'From base to emitter, the transistor is a diode and keeps about 0.7 V. As with your LED, a resistor has to take the rest of the voltage and set the current. Without it, the control signal would push in as much as it can.',
      law: { name: "Ohm's law for the base", formula: 'I_B = (V_in - V_BE) / R' },
      sum: {
        question: 'Which resistor gives 3 mA?',
        formula: 'R = (V_in - V_BE) / I_B',
        gives: ['base resistor', 'Ω'],
        known: {
          V_in: [3.3, 'V', 'the control signal'],
          V_BE: [0.7, 'V', 'from base to emitter'],
          I_B: [0.003, 'A', 'the base current that you want'],
        },
        choose: 820,
      },
      use: 'Between the control signal and the base. Emitter to ground, lamp to the collector.',
    },
    {
      id: 'heat',
      title: 'Fully open is cool',
      purpose:
        'The heat in a transistor is its voltage times its current. Open, it has almost no voltage. Closed, it has no current. Only halfway are both large. That is why switches go all the way.',
      law: { name: 'Heat in a transistor', formula: 'P = V_CE * I_C' },
      sum: {
        question: 'How much heat does the open transistor make?',
        gives: ['heat in the transistor', 'W'],
        known: {
          V_CE: [0.1, 'V', 'left across it when fully open'],
          I_C: [0.1, 'A', 'the lamp'],
        },
      },
      use: 'Put in 6 V and 50 mA for a transistor that is half open. It gets thirty times as much heat.',
    },
    {
      id: 'pair',
      title: 'Two transistors multiply twice',
      purpose:
        'Let the emitter of a first transistor feed the base of a second, and their current gains are multiplied. This is a **Darlington pair**. The price: two base voltages in a row, so the pair takes 1.4 V before it opens.',
      law: { name: "Ohm's law for a pair", formula: 'I_B = (V_in - 2 * V_BE) / R' },
      sum: {
        question: 'Which resistor takes only 0.16 mA from the control signal?',
        formula: 'R = (V_in - 2 * V_BE) / I_B',
        gives: ['base resistor', 'Ω'],
        known: {
          V_in: [3.3, 'V', 'the control signal'],
          V_BE: [0.7, 'V', 'from base to emitter, twice'],
          I_B: [0.00016, 'A', 'less than the 0.2 mA of the bonus'],
        },
        choose: 12_000,
      },
      use: 'For the bonus. Even with a gain of only 50 each, 0.16 mA × 50 × 50 is 400 mA, more than enough for the lamp.',
    },
  ],
  'gain-you-can-trust': [
    {
      id: 'opamp',
      title: 'The op-amp makes both inputs equal',
      purpose:
        'An op-amp amplifies the difference between its inputs so much that a few microvolts are enough to move its output anywhere. With **feedback** to the − input, it moves until almost no difference is left. So for calculating, two rules are enough: both inputs have the same voltage, and no current flows into them.\n\nThe microphone goes to the + input, so the − input follows the microphone.',
      law: { name: 'With feedback', formula: 'V_minus = V_plus' },
      sum: {
        question: 'The recorder wants 2 V from 0.2 V. Which gain is that?',
        formula: 'G = V_out / V_in',
        gives: ['gain', ''],
        known: {
          V_out: [2, 'V', 'for the recorder, from peak to peak'],
          V_in: [0.2, 'V', 'from the microphone, from peak to peak'],
        },
      },
      use: 'Connect both supplies too. The output can only move between them.',
    },
    {
      id: 'feedback',
      title: 'Two resistors set the gain',
      purpose:
        'R2 and R1 divide the output and hand the smaller part to the − input. This part has to equal the microphone. If the divider passes on a tenth, the output must be ten times the microphone. The op-amp has no choice.',
      law: { name: 'Non-inverting amplifier', formula: 'G = 1 + R_2 / R_1' },
      sum: {
        question:
          '10 kΩ go from the − input to ground. Which resistor from the output to the − input gives ten?',
        formula: 'R_2 = (G - 1) * R_1',
        gives: ['resistor from the output to the − input', 'Ω'],
        known: {
          G: [10, '', 'the gain that you want'],
          R_1: [10_000, 'Ω', 'from the − input to ground'],
        },
        choose: 91_000,
      },
      use: 'If your kit has no 91 kΩ, 82 kΩ and 8.2 kΩ in a row are even closer.',
    },
    {
      id: 'output',
      title: 'Check with real values',
      purpose:
        'Now put in the resistors that you have. The op-amp itself does not appear in the formula, and that is why this gain can be trusted: it depends on two resistors, not on a chip.',
      law: { name: 'Output of the amplifier', formula: 'V_out = V_in * (1 + R_2 / R_1)' },
      sum: {
        question: 'What does the recorder get?',
        gives: ['output, from peak to peak', 'V'],
        known: {
          V_in: [0.2, 'V', 'the microphone, from peak to peak'],
          R_2: [91_000, 'Ω', 'from the output to the − input'],
          R_1: [10_000, 'Ω', 'from the − input to ground'],
        },
        measuredBy: { goal: 'gain', within: 0.01 },
      },
      use: 'For the bonus, put in 90.2 kΩ and see how close two resistors in a row come.',
    },
    {
      id: 'speed',
      title: 'How fast can it still be exact?',
      purpose:
        'The spare gain of an op-amp shrinks as the frequency rises. Gain times frequency stays the same, and the data sheet calls it **gain bandwidth product**. Ask for more gain, and less bandwidth is left.',
      law: { name: 'Bandwidth with feedback', formula: 'f_max = GBW / G' },
      sum: {
        question: 'Up to which frequency can an RC4558 give a gain of ten?',
        gives: ['bandwidth', 'Hz'],
        known: {
          GBW: [3e6, 'Hz', 'from the data sheet of the RC4558'],
          G: [10, '', 'your gain'],
        },
      },
      use: 'That is fifteen times above the end of our hearing, so 20 kHz is safe. An LM358 has 1 MHz. Its bandwidth of 100 kHz costs it 2 % at 20 kHz, too much for the bonus.',
    },
  ],
  'make-it-bigger': [
    {
      id: 'divider',
      title: 'Two resistors hold the base',
      purpose:
        'The transistor has to rest **halfway open**, so that the wave can go both ways. A divider puts the base at a steady voltage. This is the **bias**. Its resistors are small enough that the tiny base current does not disturb it.',
      law: { name: 'Voltage divider', formula: 'V_B = V_S * R_2 / (R_1 + R_2)' },
      sum: {
        question: 'Where do 47 kΩ and 10 kΩ put the base?',
        gives: ['base voltage', 'V'],
        known: {
          V_S: [9, 'V', 'the supply'],
          R_2: [10_000, 'Ω', 'from the base to ground'],
          R_1: [47_000, 'Ω', 'from the supply to the base'],
        },
      },
      use: 'The emitter then sits 0.65 V lower, at about 0.9 V.',
    },
    {
      id: 'emitter',
      title: 'The emitter resistor sets the current',
      purpose:
        'The emitter voltage is fixed, so the resistor below it sets the current by plain Ohm. If the transistor tried to take more, the emitter would rise and close it a little. This is **feedback**, and it makes the current independent of β and of the temperature.',
      law: { name: "Ohm's law at the emitter", formula: 'I = (V_B - V_BE) / R_E' },
      sum: {
        question: 'Which resistance gives 1.2 mA?',
        formula: 'R_E = (V_B - V_BE) / I',
        gives: ['emitter resistance in total', 'Ω'],
        known: {
          V_B: [1.58, 'V', 'the base'],
          V_BE: [0.65, 'V', 'from base to emitter'],
          I: [0.0012, 'A', 'resting current, your choice'],
        },
      },
      use: 'Do not use one resistor but two in a row: 82 Ω at the emitter, then 680 Ω to ground. The next steps show why.',
    },
    {
      id: 'collector',
      title: 'The collector resistor makes the voltage',
      purpose:
        'The transistor controls a current. The collector resistor turns it into a voltage: more current, more drop, a lower collector. That is why the wave comes out upside down. At rest, the collector should have room both ways.',
      law: { name: 'Collector voltage', formula: 'V_C = V_S - I * R_C' },
      sum: {
        question: 'Which resistor lets the collector rest at 3.4 V?',
        formula: 'R_C = (V_S - V_C) / I',
        gives: ['collector resistor', 'Ω'],
        known: {
          V_S: [9, 'V', 'the supply'],
          V_C: [3.4, 'V', 'where the collector rests'],
          I: [0.0012, 'A', 'resting current'],
        },
        choose: 4700,
      },
      use: 'From the supply to the collector. Read the collector on the bench: it can move 2 V down and 5 V up from there, more than this wave needs.',
    },
    {
      id: 'gain',
      title: 'The gain is a ratio of resistors',
      purpose:
        'The emitter follows the base, so the wave at the base appears across whatever resistance the emitter has. The same current flows through the collector resistor and makes a larger wave there. The ratio of the two is the gain.\n\nThe transistor adds a small resistance of its own at the emitter: 25 mV divided by the current, about 21 Ω here.',
      law: { name: 'Gain of the stage', formula: 'G = R_C / (R_E1 + r_e)' },
      sum: {
        question: 'How much comes out if only 82 Ω are in the way of the wave?',
        formula: 'V_out = V_in * R_C / (R_E1 + r_e)',
        gives: ['output, from peak to peak', 'V'],
        known: {
          V_in: [0.04, 'V', 'the pickup, from peak to peak'],
          R_C: [4700, 'Ω', 'collector resistor'],
          R_E1: [82, 'Ω', 'the part of the emitter resistor that the wave sees'],
          r_e: [21, 'Ω', 'inside the transistor'],
        },
        measuredBy: { goal: 'gain', within: 0.25 },
      },
      use: 'You measure about a fifth less, because the pickup loses some of its voltage in its own 600 Ω, and the next stage takes its share. Put in 762 Ω in place of 82 Ω to see the gain without the next step.',
    },
    {
      id: 'bypass',
      title: 'A capacitor hides the rest from the wave',
      purpose:
        'The steady current needs the full emitter resistance, and the wave should only see a small part of it. A large capacitor across the 680 Ω does both: it blocks the steady current and is nearly a wire for the wave.\n\nIt works against what the emitter shows it, 82 Ω and the 21 Ω inside.',
      law: { name: 'Corner frequency', formula: 'f_c = 1 / (2 * π * R * C)' },
      sum: {
        question: 'Which capacitor keeps the gain down to 16 Hz?',
        formula: 'C = 1 / (2 * π * R * f_c)',
        gives: ['bypass capacitor', 'F'],
        known: {
          R: [103, 'Ω', '82 Ω and 21 Ω'],
          f_c: [16, 'Hz', 'below all music'],
        },
        choose: 1e-4,
      },
      use: 'Across the 680 Ω, plus toward the transistor. For the bonus, let more of the resistor stay in the path of the wave, 150 Ω: less gain, but the resistor is exact where the 21 Ω change with every wave, and so the distortion falls.',
    },
    {
      id: 'coupling',
      title: 'Capacitors at both doors',
      purpose:
        'The base rests at 1.6 V and the collector at 3.4 V. The pickup and the next stage must not disturb either, and the next stage wants its wave around zero. A capacitor at the input and one at the output let only the wave through.',
      law: { name: 'Corner frequency', formula: 'f_c = 1 / (2 * π * R * C)' },
      sum: {
        question: 'Where does 1 µF into the next stage begin to lose bass?',
        gives: ['corner at the output', 'Hz'],
        known: {
          R: [100_000, 'Ω', 'the next stage'],
          C: [1e-6, 'F', 'the output capacitor'],
        },
      },
      use: 'At the input, the stage only shows about 5 kΩ. It needs more there: 10 µF.',
    },
  ],
  'push-harder': [
    {
      id: 'source',
      title: 'Why the preamp gives in',
      purpose:
        'Every source has a resistance inside. Together with the load it forms a voltage divider, and with a heavy load the larger part of the voltage stays inside the source.',
      law: { name: 'Voltage divider', formula: 'V_load = V * R_L / (R_S + R_L)' },
      sum: {
        question: 'What would the headphones get without your help?',
        gives: ['at the headphones, from peak to peak', 'V'],
        known: {
          V: [2, 'V', 'the preamp, from peak to peak'],
          R_L: [100, 'Ω', 'the headphones'],
          R_S: [1000, 'Ω', 'inside the preamp'],
        },
      },
      use: 'The voltage is there, but not the current. So you need a part that copies the voltage and adds current.',
    },
    {
      id: 'follower',
      title: 'The transistor makes the load look light',
      purpose:
        'With the output at the emitter, the transistor passes on the voltage unchanged, 0.65 V lower. The base takes only 1 ÷ β of the current. Seen from the preamp, the load therefore looks β times larger. This is an **emitter follower**.',
      law: { name: 'Input of a follower', formula: 'R_in = β * R_E * R_L / (R_E + R_L)' },
      sum: {
        question: 'How heavy is the load for the preamp now?',
        gives: ['what the preamp sees', 'Ω'],
        known: {
          β: [200, '', 'an S8050'],
          R_E: [470, 'Ω', 'the emitter resistor, side by side with the headphones'],
          R_L: [100, 'Ω', 'the headphones'],
        },
      },
      use: 'Put this in the first step in place of 100 Ω: now 94 % of the voltage arrives.',
    },
    {
      id: 'resistor',
      title: 'The resistor below has to pull',
      purpose:
        'The transistor can only push current into the headphones. When the wave goes down, somebody has to pull it out, and that is the resistor to −9 V. At the lowest point of the wave it has the least voltage left, and even then it must carry more than the headphones ask for: 1 V ÷ 100 Ω = 10 mA.',
      law: {
        name: 'Class A',
        formula: 'I = (V_minus - V_BE - V_peak) / R',
      },
      sum: {
        question: 'Which resistor still pulls 15 mA at the bottom of the wave?',
        formula: 'R = (V_minus - V_BE - V_peak) / I',
        gives: ['emitter resistor', 'Ω'],
        known: {
          V_minus: [9, 'V', 'the negative supply, without its sign'],
          V_BE: [0.65, 'V', 'the emitter rests that much below zero'],
          V_peak: [1, 'V', 'the wave goes that much lower'],
          I: [0.015, 'A', 'the 10 mA and a margin'],
        },
        choose: 470,
      },
      use: 'From the emitter to −9 V. The transistor carries about 18 mA all the time, wave or not. That is the hunger of class A.',
    },
    {
      id: 'capacitor',
      title: 'A large capacitor for a small resistance',
      purpose:
        'The emitter rests at −0.65 V, and a steady current through headphones is bad for them. The capacitor blocks it. Against only 100 Ω it has to be huge to let the bass through.',
      law: { name: 'Corner frequency', formula: 'f_c = 1 / (2 * π * R_L * C)' },
      sum: {
        question: 'Which capacitor puts the corner at 1.6 Hz, far below all music?',
        formula: 'C = 1 / (2 * π * R_L * f_c)',
        gives: ['output capacitor', 'F'],
        known: {
          R_L: [100, 'Ω', 'the headphones'],
          f_c: [1.6, 'Hz', 'the corner that you want'],
        },
        choose: 1e-3,
      },
      use: 'If you use an electrolytic, its plus goes to the headphones here, because the emitter is negative.',
    },
    {
      id: 'opamp',
      title: 'The op-amp only takes what it needs',
      purpose:
        'With its output joined to the − input, an op-amp is a follower too. Inside, one transistor pushes and another pulls, so no steady current has to flow. The positive supply only delivers the upper half of each wave, whose average is its peak divided by π, and a little for the chip itself.',
      law: { name: 'Average supply current', formula: 'I_avg = I_Q + V_peak / (π * R_L)' },
      sum: {
        question: 'How much does the +9 V supply give on average?',
        gives: ['average current', 'A'],
        known: {
          I_Q: [0.0018, 'A', 'for the op-amp itself'],
          V_peak: [1, 'V', 'peak of the wave'],
          R_L: [100, 'Ω', 'the headphones'],
        },
        measuredBy: { goal: 'current', bonus: 'frugal', within: 0.1 },
      },
      use: 'For the bonus. It takes less than a third of what the transistor takes. The output of an RC4558 gives up to about 30 mA, enough for 100 Ω at this level, but not for more.',
    },
  ],
  'build-headphone-amp': [
    {
      id: 'half',
      title: 'Two resistors make a new zero',
      purpose:
        'With one battery there is no voltage below ground, so the wave needs a resting point in the middle. Two equal resistors halve the battery, and a large capacitor keeps the middle still, also when the battery wobbles.',
      law: { name: 'Voltage divider', formula: 'V_half = V_bat * R_2 / (R_1 + R_2)' },
      sum: {
        question: 'Where is the new zero?',
        gives: ['virtual ground', 'V'],
        known: {
          V_bat: [9, 'V', 'the battery'],
          R_2: [10_000, 'Ω', 'from the middle to ground'],
          R_1: [10_000, 'Ω', 'from the battery to the middle'],
        },
      },
      use: 'Lead it to the + input through 100 kΩ, so that the phone does not have to work against it. The phone comes in through 1 µF.',
    },
    {
      id: 'gain',
      title: 'The op-amp sets the volume',
      purpose:
        'The phone gives 1 V from peak to peak, and the goal is 3.6 V. A gain of 4 leaves a little for the losses at the output.',
      law: { name: 'Non-inverting amplifier', formula: 'G = 1 + R_2 / R_1' },
      sum: {
        question:
          '10 kΩ go from the − input to ground. Which resistor from the output to the − input gives four?',
        formula: 'R_2 = (G - 1) * R_1',
        gives: ['feedback resistor', 'Ω'],
        known: {
          G: [4, '', 'the gain that you want'],
          R_1: [10_000, 'Ω', 'from the − input, through a capacitor to ground'],
        },
        choose: 30_000,
      },
      use: 'The capacitor below R1 blocks steady current. For the resting voltage the gain is therefore one, and the output rests at 4.5 V and not at 18 V.',
    },
    {
      id: 'transistors',
      title: 'The transistors bring the current',
      purpose:
        'The NPN pushes while the wave is above the middle, and the PNP pulls while it is below. They carry the peak current, and the op-amp only gives their bases 1 ÷ β of it.',
      law: { name: "Ohm's law at the peak", formula: 'I_peak = V_peak / R' },
      sum: {
        question: 'How much current do the headphones take at the peak?',
        gives: ['peak current', 'A'],
        known: {
          V_peak: [2, 'V', '0.5 V times 4'],
          R: [32, 'Ω', 'the headphones'],
        },
      },
      use: 'More than an op-amp can give, and easy for an S8050 and an S8550. Both bases to the op-amp, both emitters to the output.',
    },
    {
      id: 'feedback',
      title: 'Feedback closes the gap',
      purpose:
        'Both transistors sleep until their base is 0.65 V away from the emitter. In between is a gap of 1.3 V. Take the feedback from the emitters, and the op-amp uses its spare gain to jump across. The spare gain is what it has at this frequency, GBW ÷ f, divided by the gain that you use.',
      law: { name: 'Error with feedback', formula: 'V_error = V_gap * f * G / GBW' },
      sum: {
        question: 'How much of the gap is left at 1 kHz with an NE5532?',
        gives: ['error at the output', 'V'],
        known: {
          V_gap: [1.3, 'V', 'between the two transistors'],
          f: [1000, 'Hz', 'the note'],
          G: [4, '', 'your gain'],
          GBW: [1e7, 'Hz', 'from the data sheet of the NE5532'],
        },
      },
      use: 'Half a millivolt against a wave of 4 V. An LM358 has a tenth of the GBW and is slower to jump, and you hear it. That is the point of the first bonus.',
    },
    {
      id: 'output',
      title: 'The output capacitor guards the bass',
      purpose:
        'The output rests at 4.5 V, which must never reach the headphones. A capacitor blocks it and forms a high-pass filter with their 32 Ω. Few ohms, large capacitor.',
      law: { name: 'Corner frequency', formula: 'f_c = 1 / (2 * π * R * C)' },
      sum: {
        question: 'Which capacitor puts the corner at 10 Hz?',
        formula: 'C = 1 / (2 * π * R * f_c)',
        gives: ['output capacitor', 'F'],
        known: {
          R: [32, 'Ω', 'the headphones'],
          f_c: [10, 'Hz', 'well below the 40 Hz of the goal'],
        },
        choose: 4.7e-4,
      },
      use: 'An electrolytic, with its plus toward the transistors, because they rest at the higher voltage.',
    },
  ],
};
