import type { Lesson, TraceMark, TracesView } from '../types.ts';
import { hertz, milliseconds, volts } from './units.ts';
import { wave } from './wave.ts';

const traces = (more: Partial<TracesView> & Pick<TracesView, 'traces'>): TracesView => ({
  kind: 'traces',
  span: 0.008,
  division: 0.001,
  range: [-2, 2],
  step: 1,
  unit: 'V',
  ...more,
});

const tone = (marks: TraceMark[] = []): TracesView =>
  traces({ traces: [{ channel: 1, at: wave(1.5, 500) }], marks });

const riding = (marks: TraceMark[]): TracesView =>
  traces({
    traces: [{ channel: 1, at: wave(1, 500, 4.5) }],
    range: [0, 6],
    marks: [{ kind: 'level', at: 4.5, label: '4.5 V' }, ...marks],
  });

const bass = (marks: TraceMark[]): TracesView =>
  traces({
    traces: [{ channel: 1, at: wave(1.5, 50) }],
    span: 0.05,
    division: 0.01,
    marks,
  });

/** Straight up and straight down between 2 V and 8 V. */
const slope = (seconds: number) => {
  const share = (seconds / 0.0025) % 1;
  return 2 + 6 * (share < 0.5 ? 2 * share : 2 - 2 * share);
};
const triangle = (marks: TraceMark[]): TracesView =>
  traces({
    traces: [{ channel: 2, at: slope }],
    span: 0.01,
    range: [0, 9],
    marks,
  });

export const waves: Lesson = {
  id: 'waves',
  title: 'A voltage that moves',
  summary: 'What a sound looks like as a voltage, and what its height and its pace tell you.',
  steps: [
    {
      id: 'below',
      title: 'Up and down',
      text: 'A battery holds its voltage still. The output of a music player does not: it goes up and down as the air should. The picture shows it as a scope does, with **time from left to right**. The point on the left moves as the voltage does, and the line shows where it has been.\n\nHalf of the time, the voltage is **below 0 V**.',
      view: tone(),
      ask: {
        kind: 'choice',
        question:
          'A resistor is connected to this output and to 0 V. What does its current do while the voltage is below 0 V?',
        options: [
          {
            text: 'None flows',
            because:
              'The two sides of the resistor are at different heights, so current flows. The output is now the lower side.',
          },
          {
            text: 'It flows the other way',
            right: true,
            because:
              'Current goes from the higher side to the lower one. Above 0 V, it leaves the output. Below 0 V, the output is the lower side, and current flows into it.',
          },
          {
            text: 'It flows as before, but weaker',
            because:
              'How much flows depends on how far the voltage is from 0 V, and that is just as far below as above. What changes is which side of the resistor is the higher one.',
          },
        ],
      },
      answered: { view: tone() },
      insight:
        'Below 0 V, the current turns around. A wave pushes and pulls, and that is how it moves a speaker out and in.',
    },
    {
      id: 'count',
      title: 'How many in a second?',
      text: 'The wave repeats. The time from one point to the same point of the next wave is its **period**. Here it takes **2 ms**, two thousandths of a second.\n\nHow often it repeats in a second is its **frequency**, in **hertz**.',
      view: tone([{ kind: 'time', from: 0.0005, to: 0.0025, at: 1.5, label: '2 ms' }]),
      ask: {
        kind: 'work',
        question: 'What is the frequency of this wave?',
        unit: hertz,
        answer: 500,
        because:
          'One second has 1000 ms. A wave that takes 2 ms fits into it 500 times, so its frequency is 500 Hz.',
        mistakes: [
          {
            value: 2,
            because: 'Two waves in a second would take half a second each. These take 2 ms each.',
          },
          {
            value: 0.5,
            because:
              'You divided 1 by 2, but the 2 are milliseconds. In one millisecond there is half a wave. How many are there in 1000 ms?',
          },
          {
            value: 2000,
            because:
              'You multiplied 1000 by 2. A wave that takes longer fits in less often. How often do 2 ms fit into 1000 ms?',
          },
          {
            value: 1000,
            because:
              'That would be right for a wave that takes 1 ms. This one takes twice as long.',
          },
        ],
        hint: 'One second has 1000 ms, and each wave takes 2 ms. How many fit in?',
      },
      answered: {
        view: tone([{ kind: 'time', from: 0.0005, to: 0.0025, at: 1.5, label: '2 ms' }]),
        lines: [{ math: '{1 s|2 ms} = 500 Hz', why: 'how often one period fits into a second' }],
      },
      insight: 'The frequency says how many periods fit into one second.',
    },
    {
      id: 'hear',
      title: 'What you would hear',
      text: 'Here are two tones on the same grid. The distance from the middle of a wave to its highest point is its **peak**.',
      view: traces({
        traces: [
          { channel: 1, name: 'A', at: wave(1.5, 500) },
          { channel: 2, name: 'B', at: wave(0.5, 1000) },
        ],
      }),
      ask: {
        kind: 'choice',
        question: 'How does tone B sound beside tone A?',
        options: [
          {
            text: 'Lower and quieter',
            because:
              'Quieter is right, because its peaks are lower. But a low peak does not make a low note. The note comes from how often the wave repeats.',
          },
          {
            text: 'Higher and louder',
            because:
              'Higher is right, because it repeats twice as often. But its peaks are lower, so the speaker moves less far.',
          },
          {
            text: 'Higher and quieter',
            right: true,
            because:
              'It repeats twice as often, and that is a higher note, exactly one octave up. Its peaks are lower, so the speaker moves less far, and it is quieter.',
          },
        ],
      },
      answered: {
        view: traces({
          traces: [
            { channel: 1, name: 'A', at: wave(1.5, 500) },
            { channel: 2, name: 'B', at: wave(0.5, 1000) },
          ],
          marks: [
            { kind: 'height', from: 0, to: 1.5, at: 0.0045, label: '1.5 V' },
            { kind: 'height', from: 0, to: 0.5, at: 0.00525, label: '0.5 V' },
          ],
        }),
      },
      insight:
        'How high a wave is makes it loud. How often it repeats makes its note. The two have nothing to do with each other.',
    },
    {
      id: 'letters',
      title: 'The same thing in letters',
      text: 'You divided one second by the period. With f for the frequency and T for the period, that is the first line. Multiply by T, divide by f, and it gives you the period of any note.\n\nA deep bass note has **50 Hz**.',
      view: bass([]),
      lines: [
        { math: 'f = {1|T}', why: 'how many periods fit into a second' },
        { math: 'T = {1|f}', why: 'the same, solved for the period' },
      ],
      ask: {
        kind: 'work',
        question: 'How long is one period of the bass note?',
        unit: milliseconds,
        answer: 0.02,
        because:
          '50 of them share one second, so each takes 1 s ÷ 50 = 0.02 s, which is 20 ms. That is ten times as long as before, at a tenth of the frequency.',
        mistakes: [
          {
            value: 0.00002,
            because:
              'The way is right, but 1 ÷ 50 = 0.02 is in seconds. How many milliseconds is that?',
          },
          {
            value: 0.05,
            because:
              'The 50 say how many there are in a second, not how long one takes. Fifty of them share 1000 ms.',
          },
          {
            value: 0.002,
            because:
              'That was the period at 500 Hz. This note repeats less often, so each period takes longer.',
          },
        ],
        hint: 'Fifty periods share one second, which is 1000 ms. How much does each one get?',
      },
      answered: {
        view: bass([{ kind: 'time', from: 0.005, to: 0.025, at: 1.5, label: '20 ms' }]),
        lines: [
          { math: 'f = {1|T}', why: 'how many periods fit into a second' },
          { math: 'T = {1|f}', why: 'the same, solved for the period' },
          { math: 'T = {1|50 Hz} = 20 ms', why: 'the bass note' },
        ],
      },
      insight:
        'Period and frequency are two ways to say the same thing. Low notes take their time.',
    },
    {
      id: 'ride',
      title: 'A wave on top of a steady voltage',
      text: 'Many circuits run on one battery and cannot go below 0 V. They let the wave ride on a steady voltage instead. Here it rests at **4.5 V**, and the wave has a peak of **1 V**.',
      view: traces({
        traces: [{ channel: 1, at: () => 4.5 }],
        range: [0, 6],
        marks: [{ kind: 'level', at: 4.5, label: '4.5 V' }],
      }),
      ask: {
        kind: 'work',
        question: 'What is the lowest voltage that this output reaches?',
        unit: volts,
        answer: 3.5,
        because:
          'The wave goes 1 V up and 1 V down from where it rests. It moves between 5.5 V and 3.5 V, and never gets near 0 V.',
        mistakes: [
          {
            value: -1,
            because:
              'That would be right if the wave rested at 0 V. Here its middle has been lifted to 4.5 V.',
          },
          {
            value: 5.5,
            because: 'That is the highest point. The wave goes as far down as it goes up.',
          },
          {
            value: 4,
            because:
              'You took half of the 1 V away. The peak is counted from the middle, so the wave goes a full 1 V down.',
          },
          {
            value: 2.5,
            because:
              'You took away 2 V, the whole way from the top to the bottom. From the middle, it is only 1 V down.',
          },
        ],
        hint: 'Start at 4.5 V, where the wave rests. How far down does a peak of 1 V reach?',
      },
      answered: {
        view: riding([{ kind: 'height', from: 4.5, to: 3.5, at: 0.0035, label: '1 V' }]),
        lines: [{ math: '4.5 V − 1 V = 3.5 V', why: 'the lowest point' }],
      },
      insight:
        'A moving voltage has two parts: the steady voltage that it rests at, and the wave on top. Only the wave is sound.',
    },
    {
      id: 'triangle',
      title: 'Now a wave that looks different',
      text: 'This comes from a synthesizer. It is no round wave, and it never touches 0 V. Its highest point is at **8 V** and its lowest at **2 V**.\n\nYou want only the sound, without the steady voltage below it.',
      view: triangle([]),
      ask: {
        kind: 'work',
        question: 'What peak does the sound have?',
        unit: volts,
        answer: 3,
        because:
          'From top to bottom it is 6 V. The middle lies halfway, at 5 V, and from there it goes 3 V up and 3 V down.',
        mistakes: [
          {
            value: 8,
            because:
              'That is how high the top lies above 0 V. It includes the steady voltage. Where is the middle of the wave?',
          },
          {
            value: 6,
            because:
              'That is the whole way from the bottom to the top. The peak is counted from the middle.',
          },
          {
            value: 5,
            because:
              'That is the steady voltage in the middle. How far does the wave go up from there?',
          },
          {
            value: 4,
            because:
              'You took half of the 8 V. The wave does not start at 0 V, its lowest point is at 2 V.',
          },
        ],
        hint: 'Find the middle between the highest and the lowest point first. How far is it from there to the top?',
      },
      answered: {
        view: triangle([
          { kind: 'level', at: 5, label: '5 V' },
          { kind: 'height', from: 5, to: 8, at: 0.00625, label: '3 V' },
        ]),
        lines: [
          { math: '8 V − 2 V = 6 V', why: 'from the bottom to the top' },
          { math: '{6 V|2} = 3 V', why: 'from the middle to the top' },
        ],
      },
      insight:
        'For any shape, find the middle first. The steady voltage is there, and the peak is counted from it.',
    },
  ],
};
