import type { FigurePart, HeightsView } from '../circuit.ts';
import type { Lesson } from '../types.ts';
import { volts } from './units.ts';

const lamp: FigurePart = { kind: 'lamp', volts: 9, watts: 0.9 };
const open: FigurePart = { kind: 'switch', isClosed: false };
const closed: FigurePart = { kind: 'switch', isClosed: true };

const loop = (chain: FigurePart[], more: Partial<HeightsView> = {}): HeightsView => ({
  kind: 'heights',
  supply: 9,
  chain,
  ...more,
});

export const wayBack: Lesson = {
  id: 'way-back',
  title: 'A way there and back',
  summary: 'Why a circuit has to be a loop, and where the voltage is when nothing flows.',
  steps: [
    {
      id: 'one-wire',
      title: 'One wire to the lamp',
      text: 'The battery lifts electric charge up by **9 V**, from its minus to its plus. The picture is drawn to scale: **the higher a wire lies, the higher its voltage.**\n\nOne wire leads from the plus to the lamp. The other side of the lamp is not connected to anything yet.',
      view: loop([lamp, { kind: 'gap' }], { hidden: ['amps'] }),
      ask: {
        kind: 'choice',
        question: 'What does the lamp do?',
        options: [
          {
            text: 'It glows, because the current reaches it',
            because:
              'Think of the charge that would arrive. It has no way out on the other side, so it could only pile up in the lamp. The wire is already full of charge, and no more fits in unless some leaves.',
          },
          {
            text: 'It glows weakly, because half of the connection is there',
            because:
              'Half a loop does not give half a current. Charge that cannot leave makes no room for the next, so nothing moves at all.',
          },
          {
            text: 'Nothing',
            right: true,
            because:
              'The wires are full of charge at any time, like a pipe full of water. It moves only if it can move everywhere at once, around the whole loop and back into the battery.',
          },
        ],
      },
      answered: { view: loop([lamp, { kind: 'gap' }]) },
      insight: 'Current needs a closed loop, from the plus of the battery back to its minus.',
    },
    {
      id: 'difference',
      title: 'Voltage lies between two points',
      text: 'Look at the lamp in the picture. Both of its sides lie at the height of the plus, **9 V** above the minus of the battery.',
      view: loop([lamp, { kind: 'gap' }]),
      ask: {
        kind: 'choice',
        question:
          'You hold the two tips of a meter to the two sides of the lamp. What does it show?',
        options: [
          {
            text: '9 V, because the lamp is connected to the plus',
            because:
              'Each side is 9 V above the minus of the battery. But the meter now has no tip there. It compares the two sides of the lamp, and they are equally high.',
          },
          {
            text: '18 V, because there are 9 V on each side',
            because:
              'Two heights are not added. The meter shows how much higher one side is than the other.',
          },
          {
            text: '0 V',
            right: true,
            because:
              'A meter shows the difference between its two tips. Both sides of the lamp are equally high, so there is no difference, and nothing pushes charge through the lamp. The 9 V lie across the gap.',
          },
        ],
      },
      answered: { view: loop([lamp, { kind: 'gap' }]) },
      insight:
        'A voltage is always the difference between two points. A part works only if its two sides are at different heights.',
    },
    {
      id: 'after',
      title: 'A switch behind the lamp',
      text: 'Now the loop is closed, and the lamp lights. The way back leads through a **switch**. On its way from the plus, charge comes to the lamp first and to the switch after it.',
      view: loop([lamp, closed]),
      ask: {
        kind: 'choice',
        question: 'You open the switch. What does the lamp do?',
        options: [
          {
            text: 'It stays lit, because the current comes to it before the switch',
            because:
              'Suppose the lamp went on as before. Then 100 mA would arrive between the lamp and the switch, and nothing could leave. The point would fill up and rise.',
            view: loop([lamp, open], { supposed: [0] }),
          },
          {
            text: 'It goes out',
            right: true,
            because:
              'Behind the lamp, charge has nowhere to go. The point there fills up at once until it is as high as the plus. Then nothing pushes charge through the lamp. A switch works equally well on either side.',
          },
          {
            text: 'It gets darker, because only the way back is missing',
            because:
              'Suppose the lamp had half its voltage. Charge would still arrive behind it, and none could leave. The point keeps rising as long as anything arrives.',
            view: loop([lamp, open], { supposed: [4.5] }),
          },
        ],
      },
      answered: { view: loop([lamp, open]) },
      insight:
        'In one loop, the current is the same everywhere. If you stop it at one place, it stops everywhere at once.',
    },
    {
      id: 'open',
      title: 'Where is the voltage?',
      text: 'This time there are two lamps, with an **open** switch between them. Nothing flows, but the battery still lifts by 9 V.',
      view: loop([lamp, open, lamp], { hidden: ['levels', 'amps'] }),
      ask: {
        kind: 'work',
        question: 'How much voltage is across the open switch?',
        unit: volts,
        answer: 9,
        because:
          'A lamp uses up voltage only while current flows through it. Without current, both sides of a lamp are equally high. So the upper side of the switch is as high as the plus, and its lower side as low as the minus.',
        mistakes: [
          {
            value: 0,
            because:
              'No current flows, but that does not mean that there is no voltage. The battery still lifts by 9 V, and somewhere in the loop it has to come down again. Which part can hold a voltage without a current?',
          },
          {
            value: 3,
            because:
              'You shared the 9 V among three parts. The lamps get a share only while current flows through them.',
          },
          {
            value: 4.5,
            because:
              'You gave a part of the voltage to the lamps. How much do they use up when no current flows?',
          },
        ],
        hint: 'How much voltage does a lamp use up without current? What is left of the 9 V then?',
      },
      answered: { view: loop([lamp, open, lamp]) },
      insight:
        'An open switch has the whole voltage across it. That is why it can still give you a shock where the voltage is high.',
    },
    {
      id: 'ground',
      title: 'Zero is where you say it is',
      text: 'Heights on a map are counted from the sea. In a circuit you choose the point that is called 0 V. It is the **ground**, and most often it is the minus of the battery.\n\nHere, two equal lamps share the 9 V. You now decide that the point **between them** is called 0 V.',
      view: loop([lamp, lamp], { hidden: ['amps'] }),
      ask: {
        kind: 'work',
        question: 'Which voltage does the minus of the battery have now?',
        unit: volts,
        answer: -4.5,
        because:
          'It lies 4.5 V below the point that is now called zero, so it is at −4.5 V. The plus lies 4.5 V above it. Nothing has changed for the lamps, because each still has 4.5 V across it.',
        mistakes: [
          {
            value: 0,
            because:
              'That was so while you counted from the minus. Now you count from the point between the lamps, and the minus lies lower.',
          },
          {
            value: 4.5,
            because:
              'The distance is right, but the minus lies below the new zero. What is below zero gets a minus sign.',
          },
          {
            value: -9,
            because:
              'The minus lies 9 V below the plus. You are counting from the point between the lamps, and that is only halfway up.',
          },
        ],
        hint: 'How far is it from the point between the lamps down to the minus? What is lower than zero has a minus sign.',
      },
      answered: { view: loop([lamp, lamp], { zeroAt: 1, hidden: ['amps'] }) },
      insight:
        'Ground is only a name for the point that you count from. A voltage below zero is simply lower than that point.',
    },
    {
      id: 'fault',
      title: 'Now find a fault',
      text: 'A flashlight stays dark, although its switch is closed. You hold the black tip of your meter to the **minus of the battery** and touch three points with the red one:\n\n**9 V** before the switch\n\n**9 V** between the switch and the lamp\n\n**9 V** behind the lamp',
      view: loop([closed, lamp, { kind: 'gap', unknown: true }], { hidden: ['levels', 'amps'] }),
      ask: {
        kind: 'choice',
        question: 'Where is the loop broken?',
        options: [
          {
            text: 'In the switch',
            because:
              'Then the 9 V would lie across the switch: 9 V before it and 0 V behind it. You measured the same height on both sides.',
          },
          {
            text: 'In the lamp',
            because:
              'A burned-out lamp is a gap, so it would have the whole voltage across it: 9 V before it and 0 V behind it. You measured 9 V on both sides.',
          },
          {
            text: 'In the wire from the lamp back to the minus',
            right: true,
            because:
              'One end of this wire is at 9 V and the other at the minus, at 0 V. A whole wire has the same height everywhere. So the gap must be in it.',
          },
        ],
      },
      answered: { view: loop([closed, lamp, { kind: 'gap' }]) },
      insight:
        'When nothing flows, look for the place where the voltage drops all at once. That is where the loop is broken.',
    },
  ],
};
