import type { Lesson, PartialsView } from '../types.ts';
import { percent } from './units.ts';

const sum = (peaks: number[], hz = 500): PartialsView => ({ kind: 'partials', hz, peaks });
const whole = (peaks: number[]): PartialsView => ({ ...sum(peaks), isWhole: true });

export const distortion: Lesson = {
  id: 'distortion',
  title: 'How pure is a wave',
  summary: 'What happens to a note when its wave gets bent, and what “1 % distortion” means.',
  steps: [
    {
      id: 'bent',
      title: 'A wave that got bent',
      text: 'A pure tone of **500 Hz** goes into an amplifier. The amplifier cannot go high enough, so the tops and bottoms come out flattened.\n\nThe wave still repeats 500 times in a second.',
      view: whole([2, 0, 0.3]),
      ask: {
        kind: 'choice',
        question: 'What do you hear?',
        options: [
          {
            text: 'The same pure tone, only quieter',
            because:
              'If it were only quieter, the wave would have the same round shape with a lower peak. This one has a different shape, and your ear notices that.',
          },
          {
            text: 'The same note with new, higher notes in it',
            right: true,
            because:
              'It still repeats 500 times in a second, so the note stays. But only one shape is a pure tone, and that is the round wave. Any other shape contains further tones, and they make the sound sharper.',
          },
          {
            text: 'A lower note',
            because:
              'A lower note would repeat less often. This wave still takes 2 ms for each period.',
          },
        ],
      },
      answered: { view: sum([2, 0, 0.3]) },
      insight:
        'A wave that is bent keeps its note, but new tones appear in it that were not there before. That is distortion.',
    },
    {
      id: 'build',
      title: 'Build the bent wave yourself',
      text: 'It may seem strange that a flat top contains other tones. You can check it the other way round: **take pure waves and add them up.** At every moment, their voltages are simply added.\n\nYou start with a pure wave of 500 Hz.',
      view: sum([2]),
      ask: {
        kind: 'choice',
        question: 'Which small wave do you add, so that the top and the bottom both become flat?',
        options: [
          {
            text: 'Another one of 500 Hz',
            because:
              'Two waves that go up and down together make one that is higher, with exactly the same round shape.',
            view: sum([2.3]),
          },
          {
            text: 'One of 1000 Hz, twice as quick',
            because:
              'Look at what comes out: it presses the top down, but by the time of the bottom it has done one full turn and presses down there too. One side gets flat and the other one pointed.',
            view: sum([2, 0.4]),
          },
          {
            text: 'One of 1500 Hz, three times as quick',
            right: true,
            because:
              'It points down when the large wave is at its top, and up when that is at its bottom. So it presses both ends flat.',
          },
        ],
      },
      answered: { view: sum([2, 0, 0.3]) },
      insight:
        'Every shape that repeats is a sum of pure waves. A bend in the shape and new tones in the sound are the same thing.',
    },
    {
      id: 'multiples',
      title: 'Only some notes can appear',
      text: 'You have used waves with two and three times the frequency. They fit into the period of the large wave exactly two or three times, so every period of the sum looks like the one before.',
      view: sum([2, 0.2, 0.2]),
      ask: {
        kind: 'choice',
        question:
          'An amplifier bends every period of a 500 Hz tone in the same way. Which of these cannot come out?',
        options: [
          {
            text: '750 Hz',
            right: true,
            because:
              'It fits into the period one and a half times. In one period it would point up where it points down in the next, and the periods would not look alike. Only 2, 3, 4 … times the frequency can appear.',
          },
          {
            text: '1000 Hz',
            because:
              'It fits into the period exactly twice, so every period looks the same. A wave that is flattened on one side contains it.',
          },
          {
            text: '2500 Hz',
            because:
              'It fits in exactly five times. The harder the corners of a wave, the more of these high ones it contains.',
          },
        ],
      },
      answered: { view: sum([2, 0.2, 0.2]) },
      insight: 'Distortion adds whole multiples of the frequency. They are called harmonics.',
    },
    {
      id: 'share',
      title: 'How much is it?',
      text: 'The bars show how high each of the pure waves is. The tone itself has a peak of **2 V**. The amplifier has added one harmonic, with a peak of **0.1 V**.\n\nDistortion is stated **as a share of the tone itself**.',
      view: sum([2, 0, 0.1]),
      ask: {
        kind: 'work',
        question: 'How many percent of distortion is that?',
        unit: percent,
        answer: 5,
        because: '0.1 V divided by 2 V is 0.05. That is 5 of 100, so 5 %.',
        mistakes: [
          {
            value: 0.05,
            because:
              'The division is right. 0.05 is the share, and in percent it is a hundred times that number.',
          },
          {
            value: 20,
            because:
              'You divided the tone by the harmonic. The question is how large the harmonic is beside the tone, and it is much smaller.',
          },
          {
            value: 0.1,
            because:
              '0.1 is the harmonic in volts. Beside a tone of 0.1 V that would be a lot, and beside 100 V nothing. Compare it with the 2 V.',
          },
          {
            value: 10,
            because: 'That would be right for a tone of 1 V. This one has 2 V.',
          },
        ],
        hint: 'Divide the harmonic by the tone. Then say it as a part of 100.',
      },
      answered: {
        view: sum([2, 0, 0.1]),
        lines: [{ math: '{0.1 V|2 V} = 0.05 = 5 %', why: 'the harmonic beside the tone' }],
      },
      insight:
        'Distortion in percent compares what was added with the tone itself. It does not depend on how loud you play.',
    },
    {
      id: 'several',
      title: 'Two harmonics at once',
      text: 'Most amplifiers add several harmonics. Here, one is **3 %** of the tone and another one **4 %**.\n\nThey do not reach their peaks at the same moment. Often one goes up while the other goes down.',
      view: sum([2, 0.06, 0.08]),
      ask: {
        kind: 'choice',
        question: 'How much distortion do both make together?',
        options: [
          {
            text: '7 %, because 3 + 4 = 7',
            because:
              'That would be right if they always went up together. They have different frequencies, so they help each other at one moment and work against each other at the next.',
          },
          {
            text: 'Less than 7 %, but more than 4 %',
            right: true,
            because:
              'They partly cancel, but the smaller one still adds something. Waves of different frequencies add up like the two short sides of a triangle with a right angle: 3 and 4 give 5.',
          },
          {
            text: '4 %, because only the largest one counts',
            because:
              'The smaller one is still there and still adds something. On average, the two together are stronger than the larger one alone.',
          },
        ],
      },
      answered: {
        view: sum([2, 0.06, 0.08]),
        lines: [
          { math: '3² + 4² = 9 + 16 = 25', why: 'square both and add them' },
          { math: '√25 = 5', why: 'then take the root: 5 %' },
        ],
      },
      insight:
        'Harmonics add up like the short sides of a right-angled triangle. The largest one decides most of the result.',
    },
    {
      id: 'thd',
      title: 'Now an amplifier that looks perfect',
      text: 'On the scope, this tone of **1 kHz** looks pure. The bars show more: **5 V** for the tone, **30 mV** at 2 kHz and **40 mV** at 3 kHz.\n\nThe result has a name that you will meet in every data sheet: **THD**, total harmonic distortion.',
      view: sum([5, 0.03, 0.04], 1000),
      ask: {
        kind: 'work',
        question: 'What is the THD of this amplifier?',
        unit: percent,
        answer: 1,
        because:
          '30 and 40 give 50, as 3 and 4 give 5. 50 mV beside 5 V are a hundredth, so 1 %. By eye you see distortion only from about 3 % on.',
        mistakes: [
          {
            value: 1.4,
            because:
              'You added 30 mV and 40 mV to 70 mV. They do not peak at the same moment, so they add up like the short sides of a right-angled triangle.',
          },
          {
            value: 0.01,
            because: '0.01 is the share. In percent, it is a hundred times that number.',
          },
          {
            value: 10,
            because:
              'The way is right, but one step went wrong by ten. 5 V are 5000 mV. What share of them are 50 mV?',
          },
          {
            value: 1000,
            because: 'You divided 50 by 5, but the 50 are millivolts and the 5 are volts.',
          },
        ],
        hint: 'First put the two harmonics together: square them, add, and take the root. Then divide by the 5 V.',
      },
      answered: {
        view: sum([5, 0.03, 0.04], 1000),
        lines: [
          { math: '√(30² + 40²) = 50', why: 'both harmonics together, in millivolts' },
          { math: '{50 mV|5 V} = 0.01 = 1 %', why: 'beside the tone itself' },
          { math: 'THD = {√(V_2² + V_3² + …)|V_1}', why: 'your two steps in letters' },
        ],
      },
      insight:
        'THD puts all harmonics together and compares them with the tone. Below 1 %, the wave looks pure although it is not.',
    },
  ],
};
