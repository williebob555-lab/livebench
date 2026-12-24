import type { FigurePart, HeightsView } from '../circuit.ts';
import type { Lesson } from '../types.ts';
import { milliamps, ohms } from './units.ts';

const green: FigurePart = { kind: 'led', color: 'green' };
const loop = (
  supply: number,
  resistance: number,
  more: Partial<HeightsView> & { unknown?: true } = {},
): HeightsView => {
  const { unknown, ...rest } = more;
  return {
    kind: 'heights',
    supply,
    chain: [{ kind: 'resistor', ohms: resistance, ...(unknown && { unknown }) }, green],
    ...rest,
  };
};

const named = (known: boolean): HeightsView => ({
  kind: 'heights',
  supply: 6,
  supplyName: 'V_bat',
  chain: [
    { kind: 'resistor', ohms: 400, name: 'R', ...(!known && { unknown: true as const }) },
    green,
  ],
  middleName: 'V_LED',
});

/** Two red LEDs above the resistor, so that nothing stands where it stood before. */
const two = (known: boolean): HeightsView => ({
  kind: 'heights',
  supply: 5,
  chain: [
    { kind: 'led', color: 'red' },
    { kind: 'led', color: 'red' },
    { kind: 'resistor', ohms: 320, ...(!known && { unknown: true as const }) },
  ],
  ...(!known && { hidden: ['levels', 'amps'] as const satisfies HeightsView['hidden'] }),
});

export const ledAndResistor: Lesson = {
  id: 'led-and-resistor',
  title: 'The LED and its resistor',
  summary: 'Why an LED keeps nearly the same voltage, and how that tells you the resistor.',
  steps: [
    {
      id: 'steep',
      title: 'An LED is not a resistor',
      text: 'The straight line is an ordinary resistor: a little more voltage gives a little more current. The other curve is a green LED.\n\nAt **1.9 V** both carry **4 mA**.',
      view: { kind: 'curve', led: 'green', marks: [1.9], upTo: 1.9 },
      ask: {
        kind: 'choice',
        question:
          'You raise both from 1.9 V to 2.0 V. The resistor goes from 4 mA to 4.2 mA. What does the LED do?',
        options: [
          {
            text: 'The same, about 4.2 mA',
            because:
              'That would make it a resistor, whose current grows in step with the voltage. Look at the bend of the curve: up to 1.6 V the LED carried almost nothing, and since then it has been climbing faster and faster.',
          },
          {
            text: 'It stays at 4 mA, because it is already lit',
            because:
              'Nothing in the LED holds the current still. Its curve does not flatten at the top, it gets steeper.',
          },
          {
            text: 'Far more, over 10 mA',
            right: true,
            because:
              'One tenth of a volt more, and the current almost triples. Inside the LED, charge has to get over a barrier. Every bit of voltage lets not just a few more across, but several times as many.',
          },
        ],
      },
      answered: { view: { kind: 'curve', led: 'green', marks: [1.9, 2] } },
      insight: 'In an LED, a tenth of a volt more makes the current several times larger.',
    },
    {
      id: 'turned',
      title: 'Read the curve the other way',
      text: 'So far you chose the voltage and got a current. In a circuit it is more useful the other way round: **which voltage belongs to a current?**',
      view: { kind: 'curve', led: 'green', marks: [1.9, 2] },
      ask: {
        kind: 'choice',
        question:
          'Somebody uses this LED with a current between 1 mA and 20 mA, but does not tell you which. What do you know about its voltage?',
        options: [
          {
            text: 'Nothing, without the current you cannot tell',
            because:
              'For a resistor you would be right: 20 times the current takes 20 times the voltage. But look how steep the LED’s curve is. From the bottom to the top, it moves only a little to the right.',
          },
          {
            text: 'It is about 2 V',
            right: true,
            because:
              'The curve is so steep that all these currents belong to nearly the same voltage, from 1.8 V to 2.1 V. The current can be 20 times larger, and the voltage changes by a few tenths.',
          },
          {
            text: 'It is 20 times larger at 20 mA than at 1 mA',
            because:
              'That is how a resistor behaves. Go along the LED’s curve from 1 mA to 20 mA and read the voltage below: it barely moves.',
          },
        ],
      },
      answered: { view: { kind: 'curve', led: 'green', marks: [1.9, 2], band: [0.001, 0.02] } },
      insight:
        'You know the voltage of an LED before you know its current. It is about 2 V for red, yellow and green, and about 3 V for blue and white.',
    },
    {
      id: 'balance',
      title: 'Why the LED cannot take more',
      text: 'Now the LED sits in a loop with 1 kΩ and a 9 V battery. Could it not take 4 V, and leave 5 V for the resistor?\n\nSuppose that it does. The picture shows what each part would carry with that voltage: **5 mA come through the resistor**, but at 4 V **the LED takes well over 200 mA**.',
      view: loop(9, 1000, { supposed: [4] }),
      ask: {
        kind: 'choice',
        question:
          'Far more charge leaves the point between the two parts than arrives. What happens to its voltage?',
        options: [
          {
            text: 'It rises',
            because:
              'It would rise if more arrived than left. Here the LED drains the point much faster than the resistor fills it.',
          },
          {
            text: 'It stays at 4 V',
            because:
              'It can only stay where as much charge arrives as leaves. 5 mA in and over 200 mA out cannot last.',
          },
          {
            text: 'It falls until both currents are the same',
            right: true,
            because:
              'The LED drains the point, and its voltage falls. With every tenth of a volt, the LED takes much less, until both carry the same. That is at about 2 V, with 7 mA. In a real circuit this takes less than a millionth of a second.',
          },
        ],
      },
      answered: { view: loop(9, 1000) },
      insight:
        'A point between two parts settles at the voltage where as much current arrives as leaves. With an LED below it, that is always near 2 V.',
    },
    {
      id: 'rest',
      title: 'The resistor gets the rest',
      text: 'So the LED does not take what is left over. It is the other way round: **the LED’s share is fixed, and the resistor gets the rest.**\n\nTake a 9 V battery, this LED with its 2 V, and 900 Ω. At first sight that looks like 10 mA, because 9 V divided by 900 Ω is 10 mA. The meter shows less.',
      view: loop(9, 900, { hidden: ['levels', 'amps'] }),
      ask: {
        kind: 'work',
        question: 'How much current really flows?',
        unit: milliamps,
        answer: 7 / 900,
        because:
          'The LED has 2 V of the 9 V, so 7 V are left for the resistor. 7 V divided by 900 Ω is 7.8 mA, and the LED carries the same.',
        mistakes: [
          {
            value: 0.01,
            because:
              'That gives the resistor all 9 V. But the LED sits in the same loop and has 2 V of them. Which voltage does the resistor have?',
          },
          {
            value: 2 / 900,
            because:
              'You used the 2 V of the LED. Ohm’s law needs the voltage of the resistor, which is what the LED leaves over.',
          },
          {
            value: 11 / 900,
            because:
              'You added the 2 V to the 9 V. The two parts share what the battery gives, so together they have 9 V.',
          },
        ],
        hint: 'First find the voltage across the resistor: the 9 V of the battery without the 2 V of the LED. Then divide it by 900 Ω.',
      },
      answered: {
        view: loop(9, 900),
        lines: [
          { math: '9 V − 2 V = 7 V', why: 'left for the resistor' },
          { math: '{7 V|900 Ω} = 7.8 mA', why: 'Ohm’s law for the resistor alone' },
        ],
      },
      insight:
        'Take the LED’s voltage away first. What is left belongs to the resistor, and only that goes into Ohm’s law.',
    },
    {
      id: 'choose',
      title: 'Choose a resistor',
      text: 'Now you decide the current. You have a **6 V** battery and the same LED, and you want **10 mA**.\n\nYou know the voltage that the resistor will have before you choose it, because the LED’s 2 V hardly depend on your choice.',
      view: loop(6, 400, { unknown: true, hidden: ['levels', 'amps'] }),
      ask: {
        kind: 'work',
        question: 'Which resistor lets 10 mA through?',
        unit: ohms,
        answer: 400,
        because:
          '6 V without the 2 V of the LED leaves 4 V for the resistor. 4 V divided by 10 mA is 400 Ω. In a kit you would take 390 Ω, the nearest that is sold.',
        mistakes: [
          {
            value: 600,
            because:
              'You divided the whole 6 V by 10 mA. The resistor does not have the whole 6 V, because the LED has its 2 V.',
          },
          {
            value: 200,
            because:
              'You divided the 2 V of the LED by 10 mA. You are looking for the resistor, so use the voltage that the resistor has.',
          },
          {
            value: 0.4,
            because:
              'The way is right, but the unit is not. Volts divided by milliamps give kiloohms, and 0.4 kΩ are 400 Ω.',
          },
        ],
        hint: 'Two steps: what voltage is left for the resistor, and which resistance turns that voltage into 10 mA?',
      },
      answered: {
        view: loop(6, 400),
        lines: [
          { math: '6 V − 2 V = 4 V', why: 'left for the resistor' },
          { math: '{4 V|10 mA} = 400 Ω', why: 'Ohm’s law for the resistor alone' },
        ],
      },
      insight:
        'To set the current of an LED, divide the voltage that it leaves over by the current that you want.',
    },
    {
      id: 'letters',
      title: 'Put it into one line',
      text: 'You did two steps with numbers. In letters they work for every battery and every LED. V_R is the voltage across the resistor.',
      view: named(true),
      lines: [
        { math: 'V_R = V_bat − V_LED', why: 'the resistor gets the rest' },
        { math: 'R = {V_R|I}', why: 'Ohm’s law for the resistor' },
      ],
      ask: {
        kind: 'choice',
        question:
          'You want one formula that needs only the battery, the LED and the current. What does it look like?',
        options: [
          {
            math: 'R = {V_bat|I} − V_LED',
            because:
              'This divides the whole battery voltage by the current, and then takes volts away from ohms. The LED’s voltage has to go first, before you divide.',
          },
          {
            math: 'R = {V_bat − V_LED|I}',
            right: true,
            because:
              'The first line says what V_R is, so it can stand in its place in the second. Nothing new was added. The formula is your two steps written in one line.',
          },
          {
            math: 'R = {V_LED|I}',
            because:
              'This takes the voltage of the LED for that of the resistor. The first line says what V_R is: the battery without the LED.',
          },
        ],
      },
      answered: {
        view: named(true),
        lines: [
          { math: 'V_R = V_bat − V_LED', why: 'the resistor gets the rest' },
          { math: 'R = {V_R|I}', why: 'Ohm’s law for the resistor' },
          { math: 'R = {[V_bat − V_LED]|I}', why: 'the first line put in place of V_R' },
        ],
      },
      insight:
        'The LED formula is Ohm’s law for the resistor. What stands on top is the voltage that the LED leaves over.',
    },
    {
      id: 'two',
      title: 'Now a circuit that looks different',
      text: 'A USB charger gives **5 V**. Two red LEDs shine in one row, and this time the resistor sits at the bottom. Each red LED keeps **1.7 V** at this current. You want **5 mA**.',
      view: two(false),
      ask: {
        kind: 'work',
        question: 'Which resistor do you need?',
        unit: ohms,
        answer: 320,
        because:
          'Each LED takes 1.7 V, both together 3.4 V. That leaves 1.6 V for the resistor, and 1.6 V divided by 5 mA is 320 Ω. It makes no difference that the resistor is at the bottom, because the same current flows everywhere in the loop.',
        mistakes: [
          {
            value: 660,
            because:
              'You took one LED away, and 3.3 V were left. There are two in the loop, and each keeps its own 1.7 V.',
          },
          {
            value: 1000,
            because: 'You gave the resistor all 5 V. First take away what the two LEDs keep.',
          },
          {
            value: 200,
            because:
              'You counted 2 V for each LED. That is a fair rule of thumb, but with only 1 or 2 V left over, the tenths matter. Use the 1.7 V.',
          },
          {
            value: 680,
            because:
              'You divided what the LEDs keep by the current. The resistor has the rest, 5 V without 3.4 V.',
          },
          {
            value: 160,
            because:
              'You halved the current or the voltage for each LED. In one row, the same 5 mA flow through both, and the resistor has all that is left.',
          },
          {
            value: 0.32,
            because:
              'The way is right. Volts divided by milliamps give kiloohms, and 0.32 kΩ are 320 Ω.',
          },
        ],
        hint: 'How much of the 5 V do both LEDs keep together? The rest is for the resistor.',
      },
      answered: {
        view: two(true),
        lines: [
          { math: '5 V − 1.7 V − 1.7 V = 1.6 V', why: 'left for the resistor' },
          { math: '{1.6 V|5 mA} = 320 Ω', why: 'Ohm’s law for the resistor alone' },
        ],
      },
      insight:
        'It works for any row of parts: take away every voltage that is fixed, and the resistor gets the rest.',
    },
  ],
};
