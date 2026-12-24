import type { FigurePart, HeightsView } from '../circuit.ts';
import type { BlocksView, Lesson, TracesView } from '../types.ts';
import { milliamps, seconds, volts } from './units.ts';

type Tank = BlocksView['items'][number];
const tanks = (...items: Tank[]): BlocksView => ({ kind: 'blocks', of: 'charge', items });

/** Through 1 kΩ from 9 V, at the moment when the capacitor has come this far. */
const charging = (level: number, hidden?: HeightsView['hidden']): HeightsView => ({
  kind: 'heights',
  supply: 9,
  chain: [
    { kind: 'resistor', ohms: 1000 },
    { kind: 'capacitor', volts: level, farads: 1e-3 } satisfies FigurePart,
  ],
  ...(hidden && { hidden }),
});

const curve: TracesView = {
  kind: 'traces',
  traces: [{ channel: 1, name: 'capacitor', at: (t) => 9 * (1 - Math.exp(-t)) }],
  span: 6,
  division: 1,
  range: [0, 10],
  step: 1,
  unit: 'V',
  marks: [
    { kind: 'level', at: 9, label: '9 V' },
    { kind: 'time', from: 0, to: 1, at: 0.4, label: '1 s' },
    { kind: 'level', at: 5.7, label: '5.7 V' },
  ],
};

const jump = (hasOutput: boolean): TracesView => ({
  kind: 'traces',
  traces: [
    { channel: 1, name: 'before', at: (t) => (t < 2 ? 4.5 : 5.5) },
    ...(hasOutput
      ? [{ channel: 2 as const, name: 'behind', at: (t: number) => (t < 2 ? 0 : Math.exp(2 - t)) }]
      : []),
  ],
  span: 8,
  division: 1,
  range: [-1, 7],
  step: 1,
  unit: 'V',
});

export const capacitor: Lesson = {
  id: 'capacitor',
  title: 'What a capacitor does',
  summary: 'Why its voltage takes time to change, and how it lets a wave through but no battery.',
  steps: [
    {
      id: 'fill',
      title: 'It fills up',
      text: 'A capacitor has two metal plates that do not touch. Charge that flows onto one plate **stays there**, and the more there is, the higher the voltage. You can picture a tank whose level is the voltage.\n\nA steady current of 1 mA has flowed into this one for one second. It is at **1 V** now.',
      view: tanks({ volts: 1, width: 1e-3, label: '1 mA for 1 s' }),
      ask: {
        kind: 'work',
        question: 'The same 1 mA keeps flowing. What is its voltage after 3 seconds in all?',
        unit: volts,
        answer: 3,
        because:
          'In every second, the same amount of charge comes in and lifts the level by another 1 V. After three seconds it is at 3 V.',
        mistakes: [
          {
            value: 1,
            because:
              'With a resistor you would be right: the same current means the same voltage. A capacitor keeps what flows in, and more has come in since.',
          },
          {
            value: 4,
            because:
              'You added 3 more seconds to the first one. The question is about 3 seconds in all.',
          },
        ],
        hint: 'One second lifts it by 1 V. The charge from the first second is still there when more comes in.',
      },
      answered: { view: tanks({ volts: 3, width: 1e-3, label: '1 mA for 3 s' }) },
      insight:
        'A capacitor keeps the charge that flows in. With a steady current, its voltage climbs steadily.',
    },
    {
      id: 'wide',
      title: 'A larger capacitor',
      text: 'Its size is called **capacitance**, in **farads**. The first one has 1000 µF, and the second one 2000 µF. In the picture, a larger capacitance makes a wider tank.\n\nBoth get the same: 1 mA for 3 seconds.',
      view: tanks(
        { volts: 3, width: 1e-3, label: '1 mA for 3 s' },
        { volts: 1.5, width: 2e-3, label: '1 mA for 3 s', isVoltsAsked: true },
      ),
      ask: {
        kind: 'choice',
        question: 'How far does the voltage of the larger one climb?',
        options: [
          {
            text: 'To 6 V, because it is twice as large',
            because:
              'It can hold twice as much charge at the same voltage. But it did not get twice as much. The same charge is spread over a tank that is twice as wide.',
          },
          {
            text: 'To 3 V as well, because the same charge flowed in',
            because:
              'The same charge is in both. But the voltage says how high it stands, and that also depends on how wide the tank is.',
          },
          {
            text: 'To 1.5 V',
            right: true,
            because:
              'The same charge in a tank that is twice as wide stands half as high. A large capacitor changes its voltage slowly.',
          },
        ],
      },
      answered: {
        view: tanks(
          { volts: 3, width: 1e-3, label: '1 mA for 3 s' },
          { volts: 1.5, width: 2e-3, label: '1 mA for 3 s' },
        ),
      },
      insight:
        'Capacitance says how much charge it takes for each volt. The larger it is, the more slowly the voltage moves.',
    },
    {
      id: 'numbers',
      title: 'How far, how fast?',
      text: '**1000 µF** climb by **1 V** when **1 mA** flows in for **1 s**. Everything else follows from that.\n\nNow you have only **100 µF**, a current of **2 mA**, and half a second.',
      view: tanks({ volts: 10, width: 1e-4, label: '2 mA for 0.5 s', isVoltsAsked: true }),
      ask: {
        kind: 'work',
        question: 'By how many volts does it climb?',
        unit: volts,
        answer: 10,
        because:
          'A tenth of the capacitance climbs ten times as far, so 1 mA would give 10 V in a second. 2 mA would give 20 V, and half a second is enough for half of that.',
        mistakes: [
          {
            value: 1,
            because:
              'That is what 1000 µF would do. This capacitor is ten times smaller, so the same charge stands ten times higher.',
          },
          {
            value: 0.1,
            because:
              'You made it climb less because it is smaller. It is the other way round: a narrow tank fills up quickly.',
          },
          {
            value: 5,
            because: 'You used 1 mA. The current is 2 mA, so twice as much charge comes in.',
          },
          {
            value: 20,
            because: 'That is after a whole second. The current flows for only half of it.',
          },
        ],
        hint: 'Change one thing after the other: ten times smaller, then twice the current, then half the time.',
      },
      answered: { view: tanks({ volts: 10, width: 1e-4, label: '2 mA for 0.5 s' }) },
      insight:
        'More current and more time lift the voltage further. More capacitance lifts it less.',
    },
    {
      id: 'letters',
      title: 'The same thing in letters',
      text: 'The charge that comes in is the current times the time. The charge in the tank is its width times its height, so the capacitance times the change in voltage. That change is written **ΔV**, and read “delta V”.\n\nBoth are the same charge.',
      view: tanks({ volts: 3, width: 1e-3, label: 'charge' }),
      lines: [{ math: 'C × ΔV = I × t', why: 'what is in the tank is what came in' }],
      ask: {
        kind: 'choice',
        question: 'You want ΔV alone on one side. What do you do to both sides?',
        options: [
          {
            text: 'Divide by C',
            right: true,
            because:
              'ΔV is multiplied by C, and dividing by C undoes that. C then stands below the line, and that fits what you saw: more capacitance, less change.',
          },
          {
            text: 'Divide by I',
            because:
              'Then t would stand alone on the right, and C × ΔV would still be together. You want to separate C from ΔV.',
          },
          {
            text: 'Take C away',
            because: 'C is multiplied by ΔV, not added. Taking away undoes only an addition.',
          },
        ],
      },
      answered: {
        view: tanks({ volts: 3, width: 1e-3, label: 'charge' }),
        lines: [
          { math: 'C × ΔV = I × t', why: 'what is in the tank is what came in' },
          { math: 'ΔV = {I × t|C}', why: 'both sides divided by C' },
          { math: '3 V = {1 mA × 3 s|1000 µF}', why: 'the first tank' },
        ],
      },
      insight:
        'ΔV = I × t ÷ C says that the voltage changes by the charge that came in, spread over the capacitance.',
    },
    {
      id: 'empty',
      title: 'Fill it through a resistor',
      text: 'Most often no steady current fills a capacitor, but a battery through a resistor. Here are **9 V**, **1 kΩ** and an **empty** capacitor of 1000 µF. An empty one has 0 V.\n\nYou connect the battery.',
      view: charging(0, ['levels', 'amps']),
      ask: {
        kind: 'work',
        question: 'How much current flows in the first moment?',
        unit: milliamps,
        answer: 0.009,
        because:
          'The capacitor is empty and has 0 V, so all 9 V are across the resistor. 9 V divided by 1 kΩ is 9 mA. In this moment the capacitor behaves like a piece of wire.',
        mistakes: [
          {
            value: 0,
            because:
              'It is true that no charge gets from one plate to the other. But charge can flow onto one plate while the same amount leaves the other one, until the capacitor is full.',
          },
          {
            value: 0.0045,
            because:
              'You gave the capacitor half of the voltage. Its voltage comes from its charge, and there is none in it yet.',
          },
        ],
        hint: 'What is the voltage of an empty capacitor? Then how much is across the resistor?',
      },
      answered: { view: charging(0) },
      insight:
        'The voltage of a capacitor cannot jump, because charge has to flow in first. In the first moment, an empty one is like a wire.',
    },
    {
      id: 'slower',
      title: 'What happens next',
      text: 'Some time later, the capacitor has come up to **6 V**. Only 3 V are left for the resistor, so only 3 mA still flow.',
      view: charging(6),
      ask: {
        kind: 'choice',
        question: 'How does its voltage go on?',
        options: [
          {
            text: 'At the same pace, until it reaches 9 V',
            because:
              'That would take a steady current. Look at the resistor: what is left for it shrinks as the capacitor climbs, and so does the current.',
          },
          {
            text: 'It stops here, because the current is getting weak',
            because:
              '3 mA are less than before, but they still bring charge. As long as anything flows in, the voltage climbs.',
          },
          {
            text: 'More and more slowly, towards 9 V',
            right: true,
            because:
              'The closer it gets to 9 V, the less is left to push the current, and the less comes in. It holds itself back.',
          },
        ],
      },
      answered: {
        view: curve,
        lines: [{ math: 'R × C = 1 kΩ × 1000 µF = 1 s', why: 'the time for the first 63 %' }],
      },
      insight:
        'Through a resistor, a capacitor gets 63 % of the way in the time R × C. After five times that, it is practically full.',
    },
    {
      id: 'jump',
      title: 'What gets to the other side',
      text: 'Now the capacitor stands in the way of a signal, and a resistor leads from its other side to 0 V. For a long time, the side **before** it has been at **4.5 V**, and the side **behind** it at **0 V**. The capacitor holds the 4.5 V between them.\n\nThen the side before it jumps up by 1 V, to 5.5 V.',
      view: jump(false),
      ask: {
        kind: 'choice',
        question: 'What does the side behind it do?',
        options: [
          {
            text: 'Nothing, because no charge can cross',
            because:
              'No charge crosses, but the voltage between the plates cannot jump either. It stays at 4.5 V for the moment. If one side goes up by 1 V, where does the other one have to go?',
          },
          {
            text: 'It goes up to 5.5 V and stays there',
            because:
              'Then the capacitor would have lost its 4.5 V all at once. For that, its charge would have to leave, and that takes time.',
          },
          {
            text: 'It jumps up by 1 V, and then sinks back to 0 V',
            right: true,
            because:
              'The capacitor still holds its 4.5 V, so the other side has to jump along, from 0 V to 1 V. Then current flows through the resistor and charges the capacitor by one more volt, and the other side sinks back.',
          },
        ],
      },
      answered: { view: jump(true) },
      insight:
        'A capacitor passes on every quick change, and keeps the steady voltage to itself. That is how music gets through and a battery does not.',
    },
    {
      id: 'clock',
      title: 'Now it runs empty',
      text: 'A radio has a clock that should go on while you change the battery. A capacitor of **1000 µF** is charged to **9 V**. The clock takes a steady **2 mA** and works down to **5 V**.',
      view: { ...tanks({ volts: 9, width: 1e-3, label: '2 mA leave' }), upTo: 10 },
      ask: {
        kind: 'work',
        question: 'How many seconds do you have to change the battery?',
        unit: seconds,
        answer: 2,
        because:
          'It may sink by 4 V. 1 mA lowers 1000 µF by 1 V in each second, and 2 mA by 2 V. So 4 V last for 2 s.',
        mistakes: [
          {
            value: 4.5,
            because:
              'That is the time until it is empty. The clock already stops at 5 V, so only 4 of the 9 V can be used.',
          },
          {
            value: 2.5,
            because:
              'You used the 5 V. They have to stay in the capacitor. What may be used is the way from 9 V down to 5 V.',
          },
          {
            value: 4,
            because: 'That would be right for 1 mA. The clock takes 2 mA.',
          },
          {
            value: 8,
            because: 'You multiplied by the current. More current empties it sooner, not later.',
          },
        ],
        hint: 'By how many volts may it sink? How many volts does it lose in each second?',
      },
      answered: {
        view: { ...tanks({ volts: 5, width: 1e-3, label: 'after 2 s' }), upTo: 10 },
        lines: [
          { math: 'ΔV = 9 V − 5 V = 4 V', why: 'how far it may sink' },
          {
            math: 't = {C × ΔV|I} = {1000 µF × 4 V|2 mA} = 2 s',
            why: 'the formula, solved for the time',
          },
        ],
      },
      insight:
        'The same rule works while a capacitor empties: the voltage that it may lose, its capacitance and the current give you the time.',
    },
  ],
};
