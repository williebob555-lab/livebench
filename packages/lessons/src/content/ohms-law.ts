import type { HeightsView } from '../circuit.ts';
import type { Lesson } from '../types.ts';
import { milliamps, ohms } from './units.ts';

const one = (resistance: number, more: Partial<HeightsView> = {}): HeightsView => ({
  kind: 'heights',
  supply: 9,
  chain: [{ kind: 'resistor', ohms: resistance }],
  ...more,
});

export const ohmsLaw: Lesson = {
  id: 'ohms-law',
  title: 'Volts, amps and ohms',
  summary: 'What a resistor does with voltage and current, and why V = I × R.',
  steps: [
    {
      id: 'height',
      title: 'Voltage is a height',
      text: 'The picture shows a battery with one resistor. It is drawn to scale: **the higher a wire lies, the higher its voltage.**\n\nThe battery lifts charge up by 9 V. The resistor is the only way back down.',
      view: one(1000, { hidden: ['levels', 'amps'] }),
      ask: {
        kind: 'choice',
        question: 'How much voltage is across the resistor?',
        options: [
          {
            text: 'It depends on how many ohms it has',
            because:
              'The ohms decide how much current flows, but not how far down it goes. One end of the resistor is joined to the plus of the battery and the other end to its minus. Those two points are 9 V apart, whatever lies between them.',
          },
          {
            text: 'All 9 V',
            right: true,
            because:
              'One end is joined to the plus, the other to the minus, and those are 9 V apart. A wire is flat: it leads the charge along without a drop.',
          },
          {
            text: 'Less than 9 V, because the wires take some',
            because:
              'A real wire does take a little, but so little that you can leave it out: a few thousandths of a volt here. In the picture a wire is flat.',
          },
        ],
      },
      answered: { view: one(1000, { hidden: ['amps'] }) },
      insight:
        'Once around a loop, everything that the battery lifts has to come down again. The parts share that drop, and wires take none.',
    },
    {
      id: 'same-current',
      title: 'Current is not used up',
      text: 'The dots are the current: charge that moves around the loop. **Voltage** is how far it falls. **Current** is how much charge passes each second.',
      view: one(1000),
      ask: {
        kind: 'choice',
        question: '9 mA flow into the resistor. How much flows out at its lower end?',
        options: [
          {
            text: 'Less than 9 mA, because the resistor uses some up',
            because:
              'Then charge would pile up inside the resistor, more every second. It has nowhere to stay. What the resistor uses up is the height: the charge arrives at the bottom without its 9 V, and the resistor has turned that into heat.',
          },
          {
            text: 'Nothing, it all turns to heat',
            because:
              'The voltage turns to heat, not the charge. Without charge on the way back, the battery would have nothing to lift again, and the loop would stop.',
          },
          {
            text: '9 mA',
            right: true,
            because:
              'All charge that goes in comes out again, at the bottom of its fall. The resistor turned the height into heat, and the battery lifts the charge up again.',
          },
        ],
      },
      answered: { view: one(1000) },
      insight:
        'Along one path the current is the same everywhere. A part uses up voltage, never current.',
    },
    {
      id: 'price',
      title: 'An ohm is a price',
      text: 'Pushing current through a resistor costs voltage. The resistance is the price: **1 Ω means 1 V for every amp.**\n\nIn small circuits, amps are too large. So people count in thousandths, and the price reads the same: **1 kΩ means 1 V for every milliamp.**',
      view: one(3000, { hidden: ['amps'] }),
      ask: {
        kind: 'work',
        question:
          'This resistor has 3 kΩ, so every milliamp costs 3 V. It has 9 V. How much current can it pay for?',
        unit: milliamps,
        answer: 0.003,
        because: 'Each milliamp costs 3 V, and 9 V are there. 9 divided by 3 is 3, so 3 mA flow.',
        mistakes: [
          {
            value: 0.027,
            because:
              'You multiplied 9 by 3. That would mean that a higher price buys more. 3 mA for 3 V each already use up all 9 V.',
          },
          {
            value: 0.009,
            because:
              'That would be right for 1 kΩ, where a milliamp costs 1 V. Here each one costs 3 V.',
          },
        ],
        hint: 'One milliamp uses up 3 V, two use up 6 V. How many use up all 9 V?',
      },
      answered: { view: one(3000) },
      insight: 'Resistance is the voltage that each amp costs. 1 kΩ is 1 V for each milliamp.',
    },
    {
      id: 'letters',
      title: 'The same thing in letters',
      text: 'You divided the voltage by the price of a milliamp. In letters, V is the voltage across the resistor, I the current through it, and R its resistance.\n\nThe cost is the price times the amount. This is **Ohm’s law**.',
      view: one(3000, { chain: [{ kind: 'resistor', ohms: 3000, name: 'R' }] }),
      lines: [
        { math: '9 V = 3 mA × 3 kΩ', why: 'what you have just found' },
        { math: 'V = I × R', why: 'the same in letters' },
      ],
      ask: {
        kind: 'choice',
        question: 'You know V and R, and want I alone on one side. What do you do to both sides?',
        options: [
          {
            text: 'Subtract R',
            because:
              'I is multiplied by R. Subtracting undoes only an addition. V − R would also take ohms away from volts, which means nothing.',
          },
          {
            text: 'Divide by R',
            right: true,
            because:
              'I is multiplied by R, and dividing by R undoes that. On the right only I is left, and on the left V has been divided by R.',
          },
          {
            text: 'Multiply by R',
            because:
              'Then the right side would read I × R × R. You want to get rid of the R beside the I, so do the opposite of multiplying.',
          },
        ],
      },
      answered: {
        view: one(3000, { chain: [{ kind: 'resistor', ohms: 3000, name: 'R' }] }),
        lines: [
          { math: '9 V = 3 mA × 3 kΩ', why: 'what you have just found' },
          { math: 'V = I × R', why: 'the same in letters' },
          { math: '{V|R} = I', why: 'both sides divided by R' },
          { math: '{V|I} = R', why: 'the same way, divided by I instead' },
        ],
      },
      insight:
        'V = I × R says that the cost is the amount times the price. Divide by what stands beside the one that you want, and it stands alone.',
    },
    {
      id: 'half',
      title: 'Predict before you calculate',
      text: 'Now 9 V are across a resistor of 1 kΩ, and 9 mA flow. You take it out and put in one with twice the resistance.',
      view: one(1000),
      ask: {
        kind: 'choice',
        question: 'What changes?',
        options: [
          {
            text: 'The voltage across it doubles',
            because:
              'V = I × R would allow that if the current stayed the same. Nothing holds the current here. The battery holds the voltage at 9 V, so the current has to give way.',
          },
          {
            text: 'The current halves',
            right: true,
            because:
              'The battery still holds 9 V across it. Each milliamp now costs 2 V instead of 1 V, so only half as many fit: 4.5 mA.',
          },
          {
            text: 'Both the voltage and the current halve',
            because:
              'The resistor still goes from the plus of the battery to its minus, and they are still 9 V apart. Only the current is free to change.',
          },
        ],
      },
      answered: { view: one(2000) },
      insight:
        'Ohm’s law has three letters. Ask first which one the circuit holds still. Then you know which one gives way.',
    },
    {
      id: 'inside',
      title: 'One part out of a larger circuit',
      text: 'This circuit has three resistors, and you want to know the one in the middle. You measure **2.2 V across it** and **10 mA through it**. The battery gives 9 V.',
      view: {
        kind: 'heights',
        supply: 9,
        chain: [
          { kind: 'resistor', ohms: 390 },
          { kind: 'resistor', ohms: 220, unknown: true },
          { kind: 'resistor', ohms: 290 },
        ],
      },
      ask: {
        kind: 'work',
        question: 'How much resistance does the one in the middle have?',
        unit: ohms,
        answer: 220,
        because:
          'It has 2.2 V, and 10 mA flow through it. 2.2 V divided by 0.01 A is 220 Ω. What the others do does not matter for it.',
        mistakes: [
          {
            value: 900,
            because:
              'You divided the 9 V of the battery by 10 mA. That is the resistance of all three together. The one in the middle has only 2.2 V of them.',
          },
          {
            value: 0.22,
            because:
              'You divided 2.2 V by 10. But these are milliamps, and 10 mA are 0.01 A. Volts divided by milliamps give kiloohms, so 0.22 stands for 0.22 kΩ.',
          },
          {
            value: 680,
            because:
              'You took what the others have, 6.8 V. That gives the resistance of those two. Take the voltage of the one that you ask about.',
          },
        ],
        hint: 'You know its voltage and its current. Which of the three forms gives R?',
      },
      answered: {
        view: {
          kind: 'heights',
          supply: 9,
          chain: [
            { kind: 'resistor', ohms: 390 },
            { kind: 'resistor', ohms: 220 },
            { kind: 'resistor', ohms: 290 },
          ],
        },
        lines: [{ math: 'R = {V|I} = {2.2 V|10 mA} = 220 Ω' }],
      },
      insight:
        'Ohm’s law speaks about one part at a time: its own voltage, its own current and its own resistance.',
    },
  ],
};
