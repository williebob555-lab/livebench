import type { TheoryStep } from '../../model/types.ts';

export const introduction: Record<string, TheoryStep[]> = {
  'close-the-loop': [
    {
      id: 'battery',
      title: 'The battery provides the push',
      purpose:
        'A battery keeps its plus 9 V above its minus. Voltage is always a **difference between two points**, never something that one point has by itself.\n\nGo once around a loop and add up every rise and every drop, and you are back where you started. So whatever the battery provides, the parts in the loop use up, down to the last volt.',
      law: { name: "Kirchhoff's voltage law", formula: 'V_battery = V_switch + V_lamp' },
      sum: {
        question: 'A closed switch keeps nothing for itself. How much is left for the lamp?',
        formula: 'V_lamp = V_battery - V_switch',
        gives: ['voltage across the lamp', 'V'],
        known: {
          V_battery: [9, 'V', 'the battery'],
          V_switch: [0, 'V', 'across the closed switch'],
        },
      },
      use: 'Run the circuit and point at both terminals of the lamp. The difference between the two readings is what the lamp gets.',
    },
    {
      id: 'lamp',
      title: 'The lamp turns power into light',
      purpose:
        'The lamp is the reason for the whole circuit: its thin wire resists the current, gets white-hot and glows. How much energy it turns into heat and light each second is its **power**, the product of voltage and current.\n\nThis lamp is made for 9 V and 0.9 W. That is enough to know its current.',
      law: { name: 'Electrical power', formula: 'P = V * I' },
      sum: {
        question: 'How much current does the lamp take?',
        formula: 'I = P / V',
        gives: ['current through the lamp', 'A'],
        known: {
          P: [0.9, 'W', 'power of the lamp'],
          V: [9, 'V', 'voltage across it'],
        },
      },
      use: 'Point at any wire while the lamp is lit. All of them carry this one current, because there is only one loop.',
    },
    {
      id: 'switch',
      title: 'The switch opens the loop',
      purpose:
        'Closed, a switch is a piece of metal: any current passes, and it keeps no voltage. Open, it is a gap: no current passes, and the full voltage of the battery waits across it.\n\nIn both cases one of the two factors in P = V × I is zero, so a switch controls power without using any.',
      table: {
        head: ['Switch', 'Current', 'Across the switch', 'Across the lamp'],
        rows: [
          ['closed', '100 mA', '0 V', '9 V'],
          ['open', '0 A', '9 V', '0 V'],
        ],
      },
      use: 'Put the switch anywhere in the loop. Flip it and compare the voltages at its two sides with the table.',
    },
    {
      id: 'ground',
      title: 'The ground is where zero is',
      purpose:
        'Heights are measured from sea level, and voltages from **ground**. The symbol does not carry the current back by magic. It only names one point of the circuit 0 V, here the minus of the battery.\n\nEvery voltage that you read at a single point means the difference to there.',
      use: 'It is already connected. The lamp still needs its own wire back to the battery.',
    },
  ],
  'set-the-current': [
    {
      id: 'led',
      title: 'The LED keeps a fixed voltage',
      purpose:
        'An LED is a diode, and a diode does not share voltage in proportion. Once it conducts, a red one keeps about 2 V, whether 5 or 15 mA flow. This is its **forward voltage**, and it depends on the color.\n\nBattery, resistor and LED form one loop, so the resistor gets what is left.',
      law: { name: "Kirchhoff's voltage law", formula: 'V_bat = V_R + V_LED' },
      sum: {
        question: 'How much voltage is left for the resistor?',
        formula: 'V_R = V_bat - V_LED',
        gives: ['voltage across the resistor', 'V'],
        known: {
          V_bat: [9, 'V', 'the battery'],
          V_LED: [2, 'V', 'forward voltage of a red LED'],
        },
      },
      use: 'Without a resistor, the LED would face all 9 V and nothing would limit the current. That is why it burned.',
    },
    {
      id: 'resistor',
      title: 'The resistor sets the current',
      purpose:
        'Somebody has to decide how much current flows, and the LED cannot. A **resistor** can, because its current follows its voltage in a fixed ratio. That ratio is its resistance.\n\nBoth parts share one loop, so the current that you choose for the resistor is also the current of the LED.',
      law: { name: "Ohm's law", formula: 'I = V / R' },
      sum: {
        question: 'Which resistance lets 10 mA flow?',
        formula: 'R = V_R / I',
        gives: ['resistance', 'Ω'],
        known: {
          V_R: [7, 'V', 'left for the resistor'],
          I: [0.01, 'A', 'the current that you want'],
        },
        choose: 680,
        slips: [
          {
            value: 900,
            says: '9 V ÷ 10 mA makes 900 Ω. That would be right if the resistor had all 9 V, but the LED takes 2 V of them first.',
          },
          {
            value: 200,
            says: 'Those are the 2 V of the LED. The resistor has the rest of the 9 V.',
          },
        ],
      },
      use: 'Connect it between the battery and the LED. Resistors come in standard values, and 680 Ω is the closest one in most kits.',
    },
    {
      id: 'check',
      title: 'Check your choice',
      purpose:
        'You did not take exactly 700 Ω, so work out what 680 Ω really gives. Going back from the part that you have to the result that you get is what engineers do with every design.',
      law: { name: "Ohm's law for this loop", formula: 'I = (V_bat - V_LED) / R' },
      sum: {
        question: 'What current flows with the resistor that you chose?',
        gives: ['current through the LED', 'A'],
        known: {
          V_bat: [9, 'V', 'the battery'],
          V_LED: [2, 'V', 'forward voltage of the LED'],
          R: [680, 'Ω', 'your resistor'],
        },
        measuredBy: { goal: 'current', within: 0.05 },
      },
      use: 'Compare it with the test. The small difference is the forward voltage, which is not exactly 2 V. For the bonus, read it on the bench, put it in above, and add a second resistor in a row to land on 10 mA.',
    },
    {
      id: 'heat',
      title: 'Will the resistor survive?',
      purpose:
        'A resistor turns everything it takes into heat, and an ordinary one can get rid of 0.25 W. Check this every time. It takes five seconds and saves you burned fingers.',
      law: { name: "Power with Ohm's law put in", formula: 'P = I ^ 2 * R' },
      sum: {
        question: 'How much heat does the resistor make?',
        gives: ['heat in the resistor', 'W'],
        known: {
          I: [0.01, 'A', 'current through it'],
          R: [680, 'Ω', 'its resistance'],
        },
      },
      use: 'That is about a quarter of what it can take, so an ordinary resistor is fine.',
    },
  ],
  'split-the-voltage': [
    {
      id: 'divider',
      title: 'Two resistors share the voltage',
      purpose:
        'The same current flows through both resistors, so by V = I × R each gets voltage in proportion to its resistance. The point between them sits wherever you put it by choosing the ratio.\n\nThe lower one, R2, is the one that your output is measured across. The upper one, R1, takes the rest.',
      law: { name: 'Voltage divider', formula: 'V_out = V_in * R_2 / (R_1 + R_2)' },
      sum: {
        question: 'With 1 kΩ below, what has to go above to get 3 V?',
        formula: 'R_1 = R_2 * (V_in / V_out - 1)',
        gives: ['upper resistor, with nothing connected', 'Ω'],
        known: {
          R_2: [1000, 'Ω', 'lower resistor, your choice'],
          V_in: [9, 'V', 'the battery'],
          V_out: [3, 'V', 'what the device needs'],
        },
      },
      use: 'Do not build it yet. This is right only while nothing is connected to the middle, and your device is.',
    },
    {
      id: 'loading',
      title: 'The device is a resistor too',
      purpose:
        'The device takes current from the middle point, as a 10 kΩ resistor to ground would. It lies side by side with R2, which gives the current a second way down. Two ways are easier than one, so together they have **less** resistance than either alone.',
      law: { name: 'Resistors side by side', formula: 'R_p = R_2 * R_L / (R_2 + R_L)' },
      sum: {
        question: 'What do R2 and the device add up to?',
        gives: ['lower half of the real divider', 'Ω'],
        known: {
          R_2: [1000, 'Ω', 'lower resistor'],
          R_L: [10_000, 'Ω', 'the device'],
        },
      },
      use: 'A rule of thumb follows: if the load has at least ten times the resistance of the divider, the voltage sinks by less than a tenth.',
    },
    {
      id: 'upper',
      title: 'Choose the upper resistor again',
      purpose:
        'The divider formula still holds. You only have to put in what is really there: the lower half is the pair from the last step.',
      law: { name: 'Voltage divider under load', formula: 'V_out = V_in * R_p / (R_1 + R_p)' },
      sum: {
        question: 'Which upper resistor gives 3 V with the device connected?',
        formula: 'R_1 = R_p * (V_in / V_out - 1)',
        gives: ['upper resistor', 'Ω'],
        known: {
          R_p: [909, 'Ω', 'R2 and the device together'],
          V_in: [9, 'V', 'the battery'],
          V_out: [3, 'V', 'what the device needs'],
        },
        choose: 1800,
        slips: [
          {
            value: 2000,
            says: 'Without the device, 2 kΩ would be right. But the device takes some current as well, and that also comes down through the upper resistor.',
          },
        ],
      },
      use: 'Put 1.8 kΩ on top and 1 kΩ below, with the device at the middle.',
    },
    {
      id: 'thrift',
      title: 'What the divider costs',
      purpose:
        'A divider draws current all the time, only to hold a voltage. Larger resistors waste less, but then the device pulls the voltage down more. Every divider is a compromise between the two.',
      law: { name: "Ohm's law for the whole chain", formula: 'I = V_in / (R_1 + R_p)' },
      sum: {
        question: 'For the bonus: how much resistance must the whole chain have at least?',
        formula: 'R_total = V_in / I',
        gives: ['R1 and the lower half together', 'Ω'],
        known: {
          V_in: [9, 'V', 'the battery'],
          I: [0.0015, 'A', 'the most that you may take'],
        },
      },
      use: 'A third of that belongs in the lower half, with the device already counted, and two thirds in R1. Aim a little higher to stay clear of the limit. Work backwards from there with the last two steps.',
    },
  ],
  'let-the-music-through': [
    {
      id: 'capacitor',
      title: 'The capacitor stops what stands still',
      purpose:
        'Two metal plates with an insulator between them: no charge ever crosses. Current flows only while the voltage across the plates changes, because then charge moves onto one and off the other.\n\nThe steady 4.5 V do not change, so they stay behind on the capacitor. For the music, the capacitor acts like a resistance that gets smaller the faster the wave is. It is called **reactance**.',
      law: { name: 'Reactance of a capacitor', formula: 'X_C = 1 / (2 * π * f * C)' },
      sum: {
        question: 'How much does a capacitor of 0.47 µF resist a 50 Hz note?',
        gives: ['reactance at 50 Hz', 'Ω'],
        known: {
          f: [50, 'Hz', 'the bass note'],
          C: [4.7e-7, 'F', 'the capacitor'],
        },
      },
      use: 'Compare it with the 10 kΩ of the amplifier. At 50 Hz it is smaller, so most of the note arrives. At 1 kHz it is twenty times smaller still.',
    },
    {
      id: 'corner',
      title: 'Together with the input, it sets a limit for the bass',
      purpose:
        'The capacitor and the 10 kΩ of the amplifier input form a divider that depends on frequency. Where the reactance equals the resistance lies the **corner frequency**. There, 71 % of the voltage is left, and below it the signal fades.',
      law: { name: 'Corner frequency', formula: 'f_c = 1 / (2 * π * R * C)' },
      sum: {
        question: 'Which capacitor puts the corner at 34 Hz, safely below the 50 Hz of the goal?',
        formula: 'C = 1 / (2 * π * R * f_c)',
        gives: ['capacitance', 'F'],
        known: {
          R: [10_000, 'Ω', 'the amplifier input'],
          f_c: [34, 'Hz', 'the corner that you want'],
        },
        choose: 4.7e-7,
      },
      use: 'Connect it between the player and the input. A larger one only lowers the corner further, so when in doubt, take the larger one.',
    },
    {
      id: 'left',
      title: 'How much of a note is left',
      purpose:
        'Reactance and resistance do not simply add up, because the voltage of a capacitor lags behind its current by a quarter of a wave. They add like the two short sides of a right triangle, and that is where the root comes from.',
      law: { name: 'Gain of a high-pass filter', formula: 'A = 1 / sqrt(1 + (f_c / f) ^ 2)' },
      sum: {
        question: 'Which share of a 50 Hz note arrives?',
        gives: ['share that arrives', '%'],
        known: {
          f_c: [34, 'Hz', 'your corner'],
          f: [50, 'Hz', 'the note'],
        },
        measuredBy: { goal: 'bass', within: 0.03 },
      },
      use: 'For the bonus, put in 20 Hz and lower the corner until 90 % is left. Then go back one step and find the capacitor for it.',
    },
  ],
};
