import type { FigurePart, HeightsView } from '../circuit.ts';
import type { Lesson, Line } from '../types.ts';
import { kilohms, milliamps, volts } from './units.ts';

const pair = (upper: number, lower: number, more: Partial<HeightsView> = {}): HeightsView => ({
  kind: 'heights',
  supply: 10,
  chain: [
    { kind: 'resistor', ohms: upper },
    { kind: 'resistor', ohms: lower },
  ],
  ...more,
});

const upperUnknown = (upper: number, lower: number): FigurePart[] => [
  { kind: 'resistor', ohms: upper, unknown: true },
  { kind: 'resistor', ohms: lower },
];

const named = pair(3000, 2000, {
  supplyName: 'V_in',
  middleName: 'V_out',
  chain: [
    { kind: 'resistor', ohms: 3000, name: 'R_1' },
    { kind: 'resistor', ohms: 2000, name: 'R_2' },
  ],
});
const sensor = (which: 'upper' | 'lower', resistance: number): HeightsView['beside'] => ({
  which,
  part: { kind: 'sensor', ohms: resistance },
});

const twoSteps: Line[] = [
  { math: 'I = {V_in|R_1 + R_2}', why: 'the current through both' },
  { math: 'V_out = I × R_2', why: 'what it costs in the lower one' },
];

export const splitTheVoltage: Lesson = {
  id: 'split-the-voltage',
  title: 'Splitting a voltage',
  summary: 'How two resistors make a smaller voltage, and what changes when something uses it.',
  steps: [
    {
      id: 'share',
      title: 'Two resistors in a row',
      text: 'You have 10 V, but need less. Two resistors in a row can do that: the charge falls through one and then through the other, and **between them it is only part of the way down**.\n\nThere is one path, so the same current flows through both.',
      view: pair(3000, 2000, { hidden: ['levels', 'amps'] }),
      ask: {
        kind: 'choice',
        question: 'The upper resistor has 3 kΩ, the lower one 2 kΩ. How do they share the 10 V?',
        options: [
          {
            text: 'Each gets half, 5 V',
            because:
              'Suppose each had 5 V. Then 5 V ÷ 3 kΩ = 1.7 mA would come through the upper one, and 5 V ÷ 2 kΩ = 2.5 mA would leave through the lower one. More leaves than arrives, so the point between them cannot stay at 5 V.',
            view: pair(3000, 2000, { supposed: [5] }),
          },
          {
            text: 'The upper one gets nearly all, because it comes first',
            because:
              'Suppose the upper one had 9 V. Then 3 mA would arrive between them, and only 0.5 mA would leave through the lower one. The point would fill up and rise. Coming first gives no advantage: both have to carry the same current.',
            view: pair(3000, 2000, { supposed: [1] }),
          },
          {
            text: 'The 3 kΩ gets more, because the same current costs more there',
            right: true,
            because:
              'Every milliamp costs 3 V in the upper resistor and 2 V in the lower one. The same current flows through both, so the upper one always has the larger share.',
          },
        ],
      },
      answered: { view: pair(3000, 2000) },
      insight:
        'In a row, all resistors carry the same current. So the one with more ohms uses up more volts.',
    },
    {
      id: 'total',
      title: 'First find the current',
      text: 'To say exactly how many volts each one gets, you need the current. Neither resistor has all 10 V, so you cannot use Ohm’s law on one alone.\n\nBut every milliamp has to go through both of them, and it costs 3 V in the first and 2 V in the second.',
      view: pair(3000, 2000, { hidden: ['levels', 'amps'] }),
      ask: {
        kind: 'work',
        question: 'How much current flows with 10 V?',
        unit: milliamps,
        answer: 0.002,
        because:
          'One milliamp costs 3 V + 2 V = 5 V on its way through both. 10 V pay for two of them.',
        mistakes: [
          {
            value: 10 / 3000,
            because:
              'That is the current if the upper resistor had all 10 V. It has to leave some for the lower one.',
          },
          {
            value: 0.005,
            because:
              'That is the current if the lower resistor had all 10 V. The upper one uses up a part before.',
          },
          {
            value: 10 / 3000 + 0.005,
            because:
              'You added two currents. That fits two separate paths. Here is one path, and the prices add up: 3 V and 2 V for the same milliamp.',
          },
        ],
        hint: 'What does one milliamp cost on its whole way through both resistors? How many of them do 10 V pay for?',
      },
      answered: {
        view: pair(3000, 2000, { hidden: ['levels'] }),
        lines: [
          { math: '3 kΩ + 2 kΩ = 5 kΩ', why: 'the whole way' },
          { math: '{10 V|5 kΩ} = 2 mA', why: 'Ohm’s law for the whole way' },
        ],
      },
      insight:
        'In a row, resistances add up. The whole voltage and the whole resistance give the current.',
    },
    {
      id: 'middle',
      title: 'Then find the voltage between them',
      text: 'You know the current now: **2 mA** through both. The voltage of the point between them is measured from the bottom, from 0 V.',
      view: pair(3000, 2000, { hidden: ['levels'] }),
      ask: {
        kind: 'work',
        question: 'How high above 0 V does the point between them lie?',
        unit: volts,
        answer: 4,
        because:
          'Between this point and 0 V lies only the lower resistor. 2 mA cost 2 mA × 2 kΩ = 4 V there. The upper one uses up the other 6 V.',
        mistakes: [
          {
            value: 6,
            because:
              'The 6 V are across the upper resistor. That is how far the point lies below the plus. You want to know how high it lies above 0 V.',
          },
          {
            value: 5,
            because:
              'That would be the middle if both resistors were the same. The lower one is smaller.',
          },
          {
            value: 1,
            because:
              'You divided the current and the resistance. To get what a current costs, multiply the amount by the price.',
          },
        ],
        hint: 'From this point down to 0 V, the current passes one resistor. What do 2 mA cost in it?',
      },
      answered: {
        view: pair(3000, 2000),
        lines: [
          { math: '{10 V|5 kΩ} = 2 mA', why: 'the current through both' },
          { math: '2 mA × 2 kΩ = 4 V', why: 'what it costs in the lower one' },
        ],
      },
      insight:
        'The voltage between two resistors is what the current still costs in the lower one, on its way to 0 V.',
    },
    {
      id: 'letters',
      title: 'Put it into one line',
      text: 'The picture has names now. R_1 is the upper resistor and R_2 the lower one. V_in goes in at the top, and V_out is the voltage between them.\n\nHere are your two steps in letters.',
      view: named,
      lines: twoSteps,
      ask: {
        kind: 'choice',
        question: 'You want V_out without calculating I in between. What do you do?',
        options: [
          {
            text: 'Leave I out of the second line',
            because:
              'Then V_out = R_2 would remain, a voltage equal to a resistance. The current matters, so it cannot disappear. Something has to take its place.',
          },
          {
            text: 'Put the right side of the first line in place of I',
            right: true,
            because:
              'The first line says that I and that fraction are the same number. So the fraction can stand wherever I stands. Then only the order is changed.',
          },
          {
            text: 'Add both lines',
            because:
              'That would add a current to a voltage, and I would still be there. Use what the first line tells you: what I is equal to.',
          },
        ],
      },
      answered: {
        view: named,
        lines: [
          ...twoSteps,
          { math: 'V_out = [{V_in|R_1 + R_2}] × R_2', why: 'the first line put in place of I' },
          { math: 'V_out = V_in × {R_2|R_1 + R_2}', why: 'the same, in the usual order' },
        ],
      },
      insight:
        'The lower resistor has the same share of the volts as it has of the ohms. That is all the divider formula says.',
    },
    {
      id: 'choose',
      title: 'Go backwards from the voltage you need',
      text: 'Usually you know the voltage you want and look for a resistor. You still have 10 V, and now you need **2.5 V** between the two. For the lower resistor you have picked **1 kΩ**.\n\nYou can do this without the formula. The point lies at 2.5 V, so you know the voltage across each resistor.',
      view: pair(3000, 1000, {
        chain: upperUnknown(3000, 1000),
        supposed: [2.5],
        hidden: ['amps'],
      }),
      ask: {
        kind: 'work',
        question: 'How many kiloohms does the upper resistor need?',
        unit: kilohms,
        answer: 3000,
        because:
          'The lower one has 2.5 V and 1 kΩ, so 2.5 mA flow. The same 2.5 mA come through the upper one, which has the other 7.5 V. 7.5 V divided by 2.5 mA is 3 kΩ.',
        mistakes: [
          {
            value: 4000,
            because:
              'You divided all 10 V by the 2.5 mA. That is the resistance of both together. The upper one has only 7.5 V.',
          },
          {
            value: 1000,
            because:
              'With 1 kΩ above and below, each would have half, and the point would lie at 5 V.',
          },
          {
            value: 7500,
            because:
              'You divided 7.5 V by 1 mA. How much current really flows? The lower resistor tells you: it has 2.5 V and 1 kΩ.',
          },
          {
            value: 3,
            because: 'That reads as 3 Ω. Volts divided by milliamps give kiloohms.',
          },
        ],
        hint: 'The lower resistor tells you the current: it has 2.5 V and 1 kΩ. The upper one carries the same current. What voltage does it have?',
      },
      answered: {
        view: pair(3000, 1000),
        lines: [
          { math: '{2.5 V|1 kΩ} = 2.5 mA', why: 'the lower one tells you the current' },
          { math: '10 V − 2.5 V = 7.5 V', why: 'left for the upper one' },
          { math: '{7.5 V|2.5 mA} = 3 kΩ', why: 'Ohm’s law for the upper one' },
        ],
      },
      insight:
        'If you know the voltage between two resistors, you know the voltage of each. The one that you have tells you the current for the other.',
    },
    {
      id: 'load',
      title: 'Something uses the voltage',
      text: 'Back to 3 kΩ and 2 kΩ, with 4 V between them. A small voltage is there to be used, so you connect a light sensor from that point to 0 V. **The sensor takes current too.**',
      view: pair(3000, 2000),
      ask: {
        kind: 'choice',
        question: 'What happens to the 4 V?',
        options: [
          {
            text: 'They stay, because the two resistors have not changed',
            because:
              'If it stayed at 4 V, 2 mA would arrive through the upper resistor, but 3 mA would leave: 2 mA through the lower one and 1 mA through the sensor. The formula counted only two parts, and now there are three.',
            view: pair(3000, 2000, { beside: sensor('lower', 4000), supposed: [4] }),
          },
          {
            text: 'The voltage falls',
            right: true,
            because:
              'All current for the sensor also has to come through the upper resistor. There, more current costs more volts, so less is left below.',
          },
          {
            text: 'The voltage rises, because more current flows',
            because:
              'It is true that more current flows. But it flows through the upper resistor, and costs more volts there. Suppose that the point rose to 5 V: still less would arrive, and even more would leave.',
            view: pair(3000, 2000, { beside: sensor('lower', 4000), supposed: [5] }),
          },
        ],
      },
      answered: { view: pair(3000, 2000, { beside: sensor('lower', 4000) }) },
      insight:
        'Whatever you connect to a divider draws its current through the upper resistor, and that pulls the voltage down.',
    },
    {
      id: 'count-in',
      title: 'Count the sensor in',
      text: 'You want the sensor to get its 4 V after all. At 4 V, it takes **1 mA**. The lower resistor keeps its 2 kΩ, and you choose a new upper one.',
      view: pair(2000, 2000, {
        chain: upperUnknown(2000, 2000),
        beside: sensor('lower', 4000),
        supposed: [4],
        hidden: ['amps'],
      }),
      ask: {
        kind: 'work',
        question: 'How many kiloohms does the upper resistor need?',
        unit: kilohms,
        answer: 2000,
        because:
          'The lower resistor takes 4 V ÷ 2 kΩ = 2 mA, and the sensor 1 mA. The upper one has to bring both, 3 mA. It has 6 V, and 6 V divided by 3 mA is 2 kΩ.',
        mistakes: [
          {
            value: 3000,
            because:
              'That was right without the sensor, when only 2 mA came through the upper resistor. Now it has to bring the current of the sensor as well.',
          },
          {
            value: 6000,
            because:
              'You counted only the 1 mA of the sensor. The lower resistor still takes its 2 mA beside it.',
          },
          {
            value: 10_000 / 3,
            because:
              'The 3 mA are right. But the upper resistor does not have all 10 V. The point below it lies at 4 V.',
          },
          {
            value: 4000 / 3,
            because:
              'The 3 mA are right. But 4 V are below the point. The upper resistor lies above it and has the rest of the 10 V.',
          },
          { value: 2, because: 'That reads as 2 Ω. Volts divided by milliamps give kiloohms.' },
        ],
        hint: 'Add up what leaves the point: the current of the lower resistor and the 1 mA of the sensor. All of it comes through the upper resistor.',
      },
      answered: {
        view: pair(2000, 2000, { beside: sensor('lower', 4000) }),
        lines: [
          { math: '{4 V|2 kΩ} = 2 mA', why: 'through the lower resistor' },
          { math: '2 mA + 1 mA = 3 mA', why: 'the sensor counted in' },
          { math: '{10 V − 4 V|3 mA} = 2 kΩ', why: 'Ohm’s law for the upper one' },
        ],
      },
      insight:
        'Add up all currents that leave the point. The upper resistor carries their sum, and has the rest of the voltage.',
    },
    {
      id: 'flipped',
      title: 'Now a circuit that looks different',
      text: 'The supply gives **9 V**, and this time the sensor sits **at the top**, beside the upper resistor of 5 kΩ. It needs **5 V across it**, and then takes 1 mA.\n\nThe lower resistor is missing.',
      view: {
        kind: 'heights',
        supply: 9,
        chain: [
          { kind: 'resistor', ohms: 5000 },
          { kind: 'resistor', ohms: 2000, unknown: true },
        ],
        beside: sensor('upper', 5000),
        supposed: [4],
        hidden: ['levels', 'amps'],
      },
      ask: {
        kind: 'work',
        question: 'How many kiloohms does the lower resistor need?',
        unit: kilohms,
        answer: 2000,
        because:
          'The sensor and the upper resistor both lie between 9 V and the point, so both have 5 V. 1 mA comes through each, 2 mA together. The lower resistor has the other 4 V, and 4 V divided by 2 mA is 2 kΩ.',
        mistakes: [
          {
            value: 4000,
            because:
              'You counted 1 mA. But current arrives through the sensor and through the resistor beside it: 5 V divided by 5 kΩ is another 1 mA.',
          },
          {
            value: 2500,
            because:
              'The 2 mA are right. But the 5 V are above the point. The lower resistor has the rest of the 9 V.',
          },
          {
            value: 5000,
            because:
              'With the same resistor below, it would have 5 V at 1 mA. But only 4 V are left, and 2 mA arrive.',
          },
          {
            value: 4500,
            because:
              'The 2 mA are right. But the lower resistor does not have all 9 V. The sensor has 5 V of them.',
          },
          { value: 2, because: 'That reads as 2 Ω. Volts divided by milliamps give kiloohms.' },
        ],
        hint: 'Find the point first: 5 V below the 9 V. Then add up the currents that arrive there.',
      },
      answered: {
        view: {
          kind: 'heights',
          supply: 9,
          chain: [
            { kind: 'resistor', ohms: 5000 },
            { kind: 'resistor', ohms: 2000 },
          ],
          beside: sensor('upper', 5000),
        },
        lines: [
          { math: '9 V − 5 V = 4 V', why: 'where the point lies' },
          { math: '1 mA + {5 V|5 kΩ} = 2 mA', why: 'all that arrives there' },
          { math: '{4 V|2 mA} = 2 kΩ', why: 'Ohm’s law for the lower one' },
        ],
      },
      insight:
        'You need no new formula for a new circuit. Find the voltage of the point, add up the currents, and use Ohm’s law on the part that is missing.',
    },
  ],
};
