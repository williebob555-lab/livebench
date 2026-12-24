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
