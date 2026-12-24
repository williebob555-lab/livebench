import type { FigurePart, HeightsView } from '../circuit.ts';
import type { BlocksView, Lesson } from '../types.ts';
import { milliwatts, watts } from './units.ts';

type Block = BlocksView['items'][number];
const blocks = (...items: Block[]): BlocksView => ({ kind: 'blocks', of: 'power', items });

const led = (more: Partial<HeightsView>): HeightsView => ({
  kind: 'heights',
  supply: 9,
  chain: [
    { kind: 'resistor', ohms: 700 },
    { kind: 'led', color: 'green' },
  ],
  ...more,
});

const across = (ohms: number, more: Partial<HeightsView> = {}): HeightsView => ({
  kind: 'heights',
  supply: 9,
  chain: [{ kind: 'resistor', ohms, ...(more.hidden && { unknown: true as const }) }],
  ...more,
});

const regulated: FigurePart[] = [
  { kind: 'regulator', volts: 7 },
  { kind: 'lamp', volts: 5, watts: 2.5 },
];

export const power: Lesson = {
  id: 'power',
  title: 'Power and heat',
  summary: 'What makes a part hot, and how much of it a part can take.',
  steps: [
    {
      id: 'area',
      title: 'What makes it hot?',
      text: 'Charge that falls through a resistor turns its height into heat. Two things count: **how far** it falls, and **how much** of it falls each second.\n\nThe picture shows two resistors. The height of a block is the voltage across it, and its width is the current through it.',
      view: blocks(
        { volts: 9, width: 0.01, isAreaAsked: true },
        { volts: 3, width: 0.05, isAreaAsked: true },
      ),
      ask: {
        kind: 'choice',
        question: 'Which one gets hotter?',
        options: [
          {
            text: 'The one with 9 V, because it has more voltage',
            because:
              'Its charge falls further, but there is much less of it. A little water from a high rock can do less than a lot from a low one.',
          },
          {
            text: 'The one with 50 mA',
            right: true,
            because:
              'It has a third of the voltage, but five times the current. Voltage times current is the area of the block, and this one is larger.',
          },
          {
            text: 'You cannot tell without knowing their ohms',
            because:
              'Voltage and current are enough. The ohms are already in them, because they decided how much current flows at this voltage.',
          },
        ],
      },
      answered: { view: blocks({ volts: 9, width: 0.01 }, { volts: 3, width: 0.05 }) },
      insight:
        'Heat needs both voltage and current. How much there is each second is the two multiplied.',
    },
    {
      id: 'part',
      title: 'Each part has its own',
      text: 'What a part turns into heat or light each second is its **power**, in **watts**. 1 V times 1 A is 1 W. In small circuits it is easier to say it like this: **1 V times 1 mA is 1 mW**.\n\nThis loop has a 9 V battery, a resistor and an LED that keeps 2 V. **10 mA** flow.',
      view: led({ hidden: ['levels', 'amps'] }),
      ask: {
        kind: 'work',
        question: 'How much power does the resistor turn into heat?',
        unit: milliwatts,
        answer: 0.07,
        because:
          'The LED has 2 of the 9 V, so the resistor has 7 V. 7 V times 10 mA is 70 mW. The LED gets 20 mW, and the battery gives 90 mW for both.',
        mistakes: [
          {
            value: 0.09,
            because:
              'You used all 9 V. That is the power that the battery gives to both parts. The resistor has only its own share of the voltage.',
          },
          {
            value: 0.02,
            because: 'That is the LED, with its 2 V. How much voltage does the resistor have?',
          },
          {
            value: 0.00007,
            because:
              'You may have divided once more by 1000. Volts times milliamps already give milliwatts.',
          },
          {
            value: 0.0007,
            because:
              'You divided the voltage by the current. That gives the resistance. For the power, multiply them.',
          },
        ],
        hint: 'Which voltage does the resistor have? Multiply it by the current. Volts times milliamps give milliwatts.',
      },
      answered: {
        view: led({ showsPower: true }),
        lines: [
          { math: '9 V − 2 V = 7 V', why: 'the voltage of the resistor' },
          { math: '7 V × 10 mA = 70 mW', why: 'its power' },
        ],
      },
      insight:
        'P = V × I speaks about one part at a time, like Ohm’s law: its own voltage and its own current.',
    },
    {
      id: 'double',
      title: 'Twice the voltage',
      text: 'A resistor of **100 Ω** has **5 V** across it. 50 mA flow, and it turns 250 mW into heat. You turn the supply up to **10 V**.',
      view: { ...blocks({ volts: 5, width: 0.05 }), upTo: 10 },
      ask: {
        kind: 'choice',
        question: 'How much heat does it make now?',
        options: [
          {
            text: 'Twice as much',
            because:
              'That would be so if only the voltage changed. But twice the voltage also pushes twice the current through the same resistor.',
          },
          {
            text: 'Four times as much',
            right: true,
            because:
              'The block gets twice as high and also twice as wide, because the current doubles along with the voltage. Two times two is four.',
          },
          {
            text: 'The same, because the resistor is the same',
            because:
              'The resistor has the same ohms, but more voltage and more current. Both make heat.',
          },
        ],
      },
      answered: { view: blocks({ volts: 5, width: 0.05 }, { volts: 10, width: 0.1 }) },
      insight:
        'In a resistor, twice the voltage makes four times the heat, because the current doubles too.',
    },
    {
      id: 'letters',
      title: 'The same thing in letters',
      text: 'Often you know the voltage and the ohms, but not the current. You could calculate the current first. In letters, both steps fit into one line.',
      view: blocks({ volts: 5, width: 0.05 }, { volts: 10, width: 0.1 }),
      lines: [
        { math: 'P = V × I', why: 'the area of the block' },
        { math: 'I = {V|R}', why: 'Ohm’s law' },
      ],
      ask: {
        kind: 'choice',
        question: 'What do you get if you put the second line into the first?',
        options: [
          {
            math: 'P = {V × V|R}',
            right: true,
            because:
              'V ÷ R takes the place of I. V then stands there twice, and that is why twice the voltage makes four times the heat.',
          },
          {
            math: 'P = {V|R}',
            because: 'That is only the current. The first line multiplies it by V once more.',
          },
          {
            math: 'P = {V|I × R}',
            because:
              'I should be gone. The second line says what it is equal to, so that can stand in its place.',
          },
        ],
      },
      answered: {
        view: blocks({ volts: 5, width: 0.05 }, { volts: 10, width: 0.1 }),
        lines: [
          { math: 'P = V × I', why: 'the area of the block' },
          { math: 'I = {V|R}', why: 'Ohm’s law' },
          { math: 'P = V × [{V|R}] = {V²|R}', why: 'the second line put in place of I' },
          { math: 'P = [I × R] × I = I² × R', why: 'the same way, with V = I × R' },
        ],
      },
      insight:
        'P = V² ÷ R is P = V × I with Ohm’s law put in. The square is there because the current grows with the voltage.',
    },
    {
      id: 'limit',
      title: 'How much can it take?',
      text: 'Every part gets rid of its heat only so fast. An ordinary small resistor can take **a quarter of a watt**, 250 mW. With more, it gets too hot and burns.\n\nYou want to put one straight across **9 V**.',
      view: across(470, { hidden: ['amps'] }),
      ask: {
        kind: 'choice',
        question: 'Which one survives that?',
        options: [
          {
            text: '100 Ω',
            because:
              '9 V × 9 V ÷ 100 Ω is 810 mW, more than three times what it can take. Few ohms let a lot of current through, and that makes the heat.',
          },
          {
            text: '220 Ω',
            because:
              '9 V × 9 V ÷ 220 Ω is about 370 mW. That is less than with 100 Ω, but still more than 250 mW.',
          },
          {
            text: '470 Ω',
            right: true,
            because:
              '9 V × 9 V ÷ 470 Ω is about 170 mW. It gets warm, but stays below its limit. At a fixed voltage, more ohms make less heat.',
          },
        ],
      },
      answered: {
        view: across(470, { showsPower: true }),
        lines: [{ math: '{9 V × 9 V|470 Ω} = 172 mW', why: 'below 250 mW' }],
      },
      insight:
        'Before you connect a part, compare its power with what it can take. At a fixed voltage, fewer ohms mean more heat.',
    },
    {
      id: 'regulator',
      title: 'Now a part that is no resistor',
      text: 'A lamp needs **5 V** and takes **0.5 A**, but your supply gives **12 V**. A regulator sits in between and keeps the rest of the voltage away from the lamp.\n\nIts data sheet does not state any ohms.',
      view: {
        kind: 'heights',
        supply: 12,
        chain: regulated,
        hidden: ['levels', 'amps'],
      },
      ask: {
        kind: 'work',
        question: 'How much heat does the regulator have to get rid of?',
        unit: watts,
        answer: 3.5,
        because:
          'The regulator has the 7 V that the lamp does not get, and the same 0.5 A flow through it. 7 V times 0.5 A is 3.5 W, more than the lamp itself gets. It needs a piece of metal to carry the heat away.',
        mistakes: [
          {
            value: 2.5,
            because:
              'That is the power of the lamp, with its 5 V. The regulator has the rest of the 12 V.',
          },
          {
            value: 6,
            because:
              'That is what the supply gives to both, 12 V times 0.5 A. A part of it goes to the lamp.',
          },
          {
            value: 14,
            because: 'You divided 7 V by 0.5 A. For the power, multiply them.',
          },
        ],
        hint: 'How much voltage is left for the regulator? The same current flows through both.',
      },
      answered: {
        view: { kind: 'heights', supply: 12, chain: regulated, showsPower: true },
        lines: [
          { math: '12 V − 5 V = 7 V', why: 'what the regulator keeps away from the lamp' },
          { math: '7 V × 0.5 A = 3.5 W', why: 'what it turns into heat' },
        ],
      },
      insight:
        'P = V × I works for every part, also without ohms. What a part keeps away from the others, it turns into heat.',
    },
  ],
};
