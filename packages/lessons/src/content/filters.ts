import type { FilterView, Lesson, TracesView } from '../types.ts';
import { kilohms, microfarads, volts } from './units.ts';
import { wave } from './wave.ts';

const MICROFARAD = 1e-6;
/** Peak current through 1 µF with a wave of 1 V, in milliamps. */
const current = (hertz: number) => 2 * Math.PI * hertz * MICROFARAD * 1000;

const pace = (more: Partial<TracesView> & Pick<TracesView, 'traces'>): TracesView => ({
  kind: 'traces',
  span: 0.02,
  division: 0.0025,
  range: [-1.5, 1.5],
  step: 0.5,
  unit: 'V',
  ...more,
});

const filter = (more: Partial<FilterView> = {}): FilterView => ({
  kind: 'filter',
  upper: 'capacitor',
  ohms: 1000,
  farads: MICROFARAD,
  ...more,
});

const HALF = Math.SQRT1_2;
const corner: TracesView = {
  kind: 'traces',
  traces: [
    { channel: 1, name: 'both together', at: wave(1, 159) },
    { channel: 2, name: 'resistor', at: wave(HALF, 159, 0, 45) },
    { channel: 3, name: 'capacitor', at: wave(HALF, 159, 0, -45) },
  ],
  span: 0.0125,
  division: 0.00125,
  range: [-1.5, 1.5],
  step: 0.5,
  unit: 'V',
};

export const filters: Lesson = {
  id: 'filters',
  title: 'Where a filter begins',
  summary: 'How a capacitor and a resistor keep some notes and let others go.',
  steps: [
    {
      id: 'pace',
      title: 'Quick waves move more charge',
      text: 'A capacitor passes a wave on by taking in charge and giving it back. These two waves have the **same peak of 1 V**, but one is twice as quick as the other. Each is connected to a capacitor of 1 µF.\n\nTo reach the same height, the same charge has to flow in.',
      view: pace({
        traces: [
          { channel: 1, name: '100 Hz', at: wave(1, 100) },
          { channel: 2, name: '200 Hz', at: wave(1, 200) },
        ],
      }),
      ask: {
        kind: 'choice',
        question: 'How much current does the quick wave push into its capacitor?',
        options: [
          {
            text: 'The same, because both have the same voltage',
            because:
              'For a resistor you would be right. A capacitor does not ask how high the voltage is, but how quickly it changes. The same charge has to get in, and there is less time for it.',
          },
          {
            text: 'Twice as much',
            right: true,
            because:
              'The same charge has to flow in half the time. Current is charge for each second, so it doubles.',
          },
          {
            text: 'Half as much, because it has less time',
            because:
              'With half the current in half the time, only a quarter of the charge would get in. But the capacitor has to reach the same 1 V.',
          },
        ],
      },
      answered: {
        view: pace({
          traces: [
            { channel: 1, name: '100 Hz', at: wave(current(100), 100, 0, 90) },
            { channel: 2, name: '200 Hz', at: wave(current(200), 200, 0, 90) },
          ],
          unit: 'mA',
        }),
      },
      insight: 'The quicker a wave, the more current a capacitor lets through at the same voltage.',
    },
    {
      id: 'reactance',
      title: 'Like a resistor that depends on the note',
      text: 'More current at the same voltage means that the capacitor **resists less**. So you can state in ohms how much it holds back, but only for one frequency at a time. This is its **reactance**, X_C.\n\nAt **1 kHz**, 1 µF has a reactance of about **160 Ω**.',
      view: pace({
        traces: [{ channel: 2, name: 'at 1 kHz', at: wave(1, 1000) }],
        span: 0.004,
        division: 0.0005,
      }),
      ask: {
        kind: 'work',
        question: 'How much does the same capacitor resist at 100 Hz?',
        unit: kilohms,
        answer: 1600,
        because:
          'The wave is ten times slower, so ten times less current flows at the same voltage. That is ten times the resistance: 1600 Ω, or 1.6 kΩ.',
        mistakes: [
          {
            value: 16,
            because:
              'You divided by ten. That would mean that slow waves get through more easily, but they move less charge in each second.',
          },
          {
            value: 160,
            because:
              'A resistor has the same ohms for every note. For a capacitor they depend on how quick the wave is.',
          },
          {
            value: 16000,
            because: 'From 1 kHz to 100 Hz it is ten times slower, not a hundred times.',
          },
        ],
        hint: 'How many times slower is 100 Hz than 1 kHz? How much less current flows then?',
      },
      answered: {
        view: pace({
          traces: [{ channel: 1, name: 'at 100 Hz', at: wave(1, 100) }],
        }),
        lines: [{ math: '10 × 160 Ω = 1.6 kΩ', why: 'ten times slower, ten times the resistance' }],
      },
      insight:
        'A capacitor resists low notes a lot and high notes hardly at all. A steady voltage does not get through at all.',
    },
    {
      id: 'letters',
      title: 'Which formula can it be?',
      text: 'You already know how reactance behaves:\n\nTwice the frequency **halves** it.\n\nTwice the capacitance also **halves** it, because each volt then takes twice the charge.\n\nA factor of 2π is left. It comes from the round shape of the wave, which climbs that much more steeply in its middle.',
      view: pace({
        traces: [{ channel: 1, name: 'at 100 Hz', at: wave(1, 100) }],
      }),
      ask: {
        kind: 'choice',
        question: 'Which formula does all of that?',
        options: [
          {
            math: 'X_C = 2π × f × C',
            because:
              'Here, twice the frequency gives twice the reactance. It should be half. What makes a result smaller has to stand below the line.',
          },
          {
            math: 'X_C = {1|2π × f × C}',
            right: true,
            because:
              'Both f and C stand below the line, so doubling either one halves the result. With 1 kHz and 1 µF, it gives the 160 Ω that you know.',
          },
          {
            math: 'X_C = {f|2π × C}',
            because:
              'The capacitance is in the right place, but the frequency is not. Here, quick waves would be held back more.',
          },
        ],
      },
      answered: {
        view: pace({
          traces: [{ channel: 1, name: 'at 100 Hz', at: wave(1, 100) }],
        }),
        lines: [
          { math: 'X_C = {1|2π × f × C}' },
          { math: '{1|2π × 1 kHz × 1 µF} = 159 Ω', why: 'the capacitor from before' },
        ],
      },
      insight:
        'In X_C = 1 ÷ (2π × f × C), frequency and capacitance stand below the line, because more of either lets more through.',
    },
    {
      id: 'place',
      title: 'A divider that knows the note',
      text: 'You know how two resistors split a voltage. Here, the upper one is a **capacitor**. The notes go in at the top, and you listen **between** the two parts.',
      view: filter({ isCurveHidden: true }),
      ask: {
        kind: 'choice',
        question: 'Which notes get to the output?',
        options: [
          {
            text: 'The high ones',
            right: true,
            because:
              'For high notes, the capacitor has only a few ohms, so nearly the whole voltage is left for the resistor below. For low notes, the capacitor has far more ohms and keeps nearly everything.',
          },
          {
            text: 'The low ones',
            because:
              'For low notes, the capacitor has many ohms. In a divider, the part with more ohms gets more of the voltage, so it stays above, and little is left at the output.',
          },
          {
            text: 'All of them, only quieter',
            because:
              'Two resistors would do that. The capacitor has different ohms for every note, so the share changes with the note.',
          },
        ],
      },
      answered: { view: filter() },
      insight:
        'A resistor and a capacitor are a divider whose shares depend on the note. Where the capacitor stands decides which notes get through.',
    },
    {
      id: 'corner',
      title: 'Where both are equal',
      text: 'At one frequency, the capacitor has exactly as many ohms as the resistor. This is the **corner** of the filter. Here it is at 159 Hz, where both have 1 kΩ.\n\nTwo equal resistors would leave **50 %** at the output.',
      view: filter({ isCurveHidden: true }),
      ask: {
        kind: 'choice',
        question:
          'The current of a capacitor is strongest while its voltage changes quickest, not at its peak. How much is left at the output?',
        options: [
          {
            text: '50 %, like with two resistors',
            because:
              'Then both would peak with half a volt at the same moment. But the capacitor peaks later than the resistor. If each had only half, they could never reach the full voltage together.',
          },
          {
            text: 'More than half',
            right: true,
            because:
              'The two do not peak at the same moment. Each has 71 % of the voltage, and yet together they make 100 % at every moment. You can check that in the picture by adding two of the lines.',
          },
          {
            text: 'Less than half',
            because:
              'At every moment, the voltages of both parts add up to the whole. Since they peak at different moments, each of them has to be larger than half, not smaller.',
          },
        ],
      },
      answered: {
        view: corner,
        lines: [
          {
            math: '0.71² + 0.71² = 1',
            why: 'they add up like the sides of a right-angled triangle',
          },
        ],
      },
      insight:
        'At the corner, both parts have the same ohms, and 71 % of the voltage is left. The two peak at different moments.',
    },
    {
      id: 'where',
      title: 'Find the corner',
      text: 'At the corner frequency f_c, the resistor and the capacitor have the same ohms. So you can write the reactance in place of R.',
      view: filter({ marks: [159.155] }),
      lines: [
        { math: 'R = X_C', why: 'that is what makes it the corner' },
        { math: 'R = {1|2π × f_c × C}', why: 'the reactance at this frequency' },
      ],
      ask: {
        kind: 'choice',
        question: 'You want f_c alone on one side. What do you do to both sides?',
        options: [
          {
            text: 'Multiply by R',
            because:
              'Then R × R would stand on the left, and f_c would still be below the line. First bring f_c up.',
          },
          {
            text: 'Divide by f_c',
            because:
              'f_c already stands below the line. Dividing by it once more puts it there twice. Do the opposite.',
          },
          {
            text: 'Multiply by f_c, then divide by R',
            right: true,
            because:
              'Multiplying brings f_c up to the left side, and dividing by R leaves it alone there. R and f_c have simply changed places.',
          },
        ],
      },
      answered: {
        view: filter({ marks: [159.155] }),
        lines: [
          { math: 'R = X_C', why: 'that is what makes it the corner' },
          { math: 'R = {1|2π × f_c × C}', why: 'the reactance at this frequency' },
          { math: 'f_c × R = {1|2π × C}', why: 'both sides multiplied by f_c' },
          { math: 'f_c = {1|2π × R × C}', why: 'both sides divided by R' },
        ],
      },
      insight:
        'The corner formula only says that the capacitor has as many ohms as the resistor at that frequency.',
    },
    {
      id: 'choose',
      title: 'Choose a capacitor',
      text: 'The input of an amplifier acts like **10 kΩ** to 0 V. You put a capacitor in front of it, to keep a steady voltage out. All the music should get through, so you want the corner at **16 Hz**, below what you can hear.',
      view: filter({ ohms: 10_000, isCapacitorAsked: true, isCurveHidden: true }),
      ask: {
        kind: 'work',
        question: 'How many microfarads do you need?',
        unit: microfarads,
        answer: 1 / (2 * Math.PI * 10_000 * 16),
        because:
          'At 16 Hz, the capacitor should have 10 kΩ, as many as the input. 1 divided by 2π, 10 kΩ and 16 Hz is 1 µF. A larger one would also do, because its corner lies even lower.',
        mistakes: [
          {
            value: 1 / (10_000 * 16),
            because: 'You left out the 2π. The result is about six times too large.',
          },
          {
            value: 1 / (2 * Math.PI * 10 * 16),
            because: 'You put in 10 Ω. The input has 10 kΩ, and that is 10 000 Ω.',
          },
          {
            value: 1e-9,
            because: 'The digits are right, but not the unit. 0.000001 F are 1 µF.',
          },
          {
            value: 1,
            because: 'The digits are right, but not the unit. 0.000001 F are 1 µF.',
          },
        ],
        hint: 'C changes places with f_c in the formula: C = 1 ÷ (2π × R × f_c). Put in 10 kΩ and 16 Hz. The notepad knows π.',
      },
      answered: {
        view: filter({ ohms: 10_000, marks: [15.9] }),
        lines: [
          { math: 'C = {1|2π × R × f_c}', why: 'C and f_c have changed places' },
          { math: '{1|2π × 10 kΩ × 16 Hz} = 1 µF', why: 'a value that you can buy' },
        ],
      },
      insight:
        'Decide which notes you need, and put the corner beyond them. The corner and the resistance give you the capacitor.',
    },
    {
      id: 'swapped',
      title: 'Now the other way round',
      text: 'A recording hisses at **100 kHz**, and that disturbs the next device. This time the **resistor** is above, with **1.6 kΩ**, and the **capacitor** below, with **10 nF**. The corner is at 10 kHz.\n\nAt 100 kHz, the capacitor has only about **160 Ω**. The hiss has a peak of 1 V.',
      view: filter({ upper: 'resistor', ohms: 1600, farads: 1e-8, isCurveHidden: true }),
      ask: {
        kind: 'work',
        question: 'What peak of the hiss is left at the output, to one digit?',
        unit: volts,
        answer: 0.1,
        because:
          'The capacitor is below now, and at 100 kHz it has a tenth of the ohms of the resistor. So about a tenth of the voltage is left for it. The notes below the corner get through.',
        mistakes: [
          {
            value: 0.71,
            because:
              'That is how much is left at the corner. The hiss is ten times above it, and there the capacitor has far fewer ohms than the resistor.',
          },
          {
            value: 1,
            because:
              'With the capacitor above, the hiss would get through. Now it is below, and with its few ohms it leads the hiss to 0 V.',
          },
          {
            value: 0.9,
            because:
              'That is about the share that the resistor keeps. The output lies below it, across the capacitor.',
          },
          {
            value: 10,
            because:
              'You divided the larger by the smaller. A divider of these two cannot give more than goes in.',
          },
        ],
        hint: 'Compare the ohms: 1.6 kΩ above and 160 Ω below. What share is left for the lower part?',
      },
      answered: {
        view: filter({ upper: 'resistor', ohms: 1600, farads: 1e-8, marks: [1e5] }),
        lines: [{ math: '{160 Ω|1.6 kΩ} = 0.1', why: 'far from the corner, this is close enough' }],
      },
      insight:
        'Swap the two parts, and the filter keeps the low notes. Ten times beyond the corner, only a tenth is left.',
    },
  ],
};
