import type { TheoryStep } from '../../model/types.ts';

export const tone: Record<string, TheoryStep[]> = {
  'take-the-edge-off': [
    {
      id: 'capacitor',
      title: 'The capacitor is a way out for high notes',
      purpose:
        'From the end of the resistor to ground, the capacitor offers the signal a second way. How easy that way is depends on the frequency: the faster the wave, the lower the **reactance**.\n\nSo at the bottom it is hardly there, and at the top it leads the hiss to ground.',
      law: { name: 'Reactance of a capacitor', formula: 'X_C = 1 / (2 * π * f * C)' },
      sum: {
        question: 'How much does 0.33 µF resist the hiss at 10 kHz?',
        gives: ['reactance at 10 kHz', 'Ω'],
        known: {
          f: [10_000, 'Hz', 'the hiss'],
          C: [3.3e-7, 'F', 'the capacitor'],
        },
      },
      use: 'Now put in 100 Hz. The result is a hundred times larger, and the music does not take this way.',
    },
    {
      id: 'resistor',
      title: 'The resistor gives it something to work against',
      purpose:
        'Without a resistor, the capacitor would only burden the player, and the player would hold the voltage up. The resistor stands in between and makes the two a **voltage divider**, whose lower half changes with frequency.\n\nWhere both are equally strong lies the **corner frequency**.',
      law: { name: 'Corner frequency', formula: 'f_c = 1 / (2 * π * R * C)' },
      sum: {
        question: 'With 1 kΩ, which capacitor puts the corner at 480 Hz?',
        formula: 'C = 1 / (2 * π * R * f_c)',
        gives: ['capacitance', 'F'],
        known: {
          R: [1000, 'Ω', 'the resistor, your choice'],
          f_c: [480, 'Hz', 'between the music and the hiss'],
        },
        choose: 3.3e-7,
      },
      use: 'Resistor in line, capacitor from its far end to ground. Only the product R × C counts, so 10 kΩ and 33 nF have the same corner. The input of 1 MΩ behind it is too light to matter.',
    },
    {
      id: 'left',
      title: 'What is left at 10 kHz',
      purpose:
        'Far above the corner, ten times the frequency leaves a tenth. The formula also covers the region around the corner, where the change is gradual.',
      law: { name: 'Gain of a low-pass filter', formula: 'A = 1 / sqrt(1 + (f / f_c) ^ 2)' },
      sum: {
        question: 'Which share of the hiss at 10 kHz gets through?',
        gives: ['share that gets through', '%'],
        known: {
          f: [10_000, 'Hz', 'the hiss'],
          f_c: [480, 'Hz', 'your corner'],
        },
        measuredBy: { goal: 'hiss', within: 0.08 },
      },
      use: 'Put in 100 Hz as well. Both goals ask for one of these two numbers.',
    },
    {
      id: 'second',
      title: 'Two filters multiply',
      purpose:
        'A second filter behind the first takes its share of what is left, so the two gains are multiplied. For that to hold, the second one must not load the first: give it ten times the resistance and a tenth of the capacitance. The corner stays the same.',
      law: { name: 'Two equal low-pass filters', formula: 'A = 1 / (1 + (f / f_c) ^ 2)' },
      sum: {
        question: 'What do two filters with a corner at 723 Hz leave at 10 kHz?',
        gives: ['share that gets through', '%'],
        known: {
          f: [10_000, 'Hz', 'the hiss'],
          f_c: [723, 'Hz', '1 kΩ with 0.22 µF, and 10 kΩ with 22 nF'],
        },
        measuredBy: { goal: 'hiss', bonus: 'steep', within: 0.15 },
      },
      use: 'For the bonus. The root is gone because it was squared: A × A.',
    },
  ],
  'clear-the-mud': [
    {
      id: 'resistor',
      title: 'Which resistance does the filter see?',
      purpose:
        'In a high-pass filter, the resistor to ground is where the signal is measured, and it gives the capacitor something to work against. But the recorder already has 10 kΩ to ground, side by side with yours. The filter only knows the two together.',
      law: { name: 'Resistors side by side', formula: 'R = R_1 * R_in / (R_1 + R_in)' },
      sum: {
        question: 'What do 1 kΩ and the recorder make together?',
        gives: ['resistance of the filter', 'Ω'],
        known: {
          R_1: [1000, 'Ω', 'your resistor'],
          R_in: [10_000, 'Ω', 'the recorder'],
        },
      },
      use: 'A small resistor of your own keeps you in charge. Whatever is plugged in later then changes little.',
    },
    {
      id: 'capacitor',
      title: 'The capacitor holds back the slow waves',
      purpose:
        'Now the capacitor stands in line. A slow wave gives it time to charge up and push back, and little arrives behind it. A fast wave is over before that happens.',
      law: { name: 'Corner frequency', formula: 'f_c = 1 / (2 * π * R * C)' },
      sum: {
        question: 'Which capacitor puts the corner at 370 Hz?',
        formula: 'C = 1 / (2 * π * R * f_c)',
        gives: ['capacitance', 'F'],
        known: {
          R: [909, 'Ω', 'your resistor and the recorder'],
          f_c: [370, 'Hz', 'between the rumble and the voice'],
        },
        choose: 4.7e-7,
      },
      use: 'Capacitor in line, resistor from its far end to ground.',
    },
    {
      id: 'left',
      title: 'What is left of the rumble',
      purpose:
        'It is the formula of the low-pass filter with the two frequencies swapped. Below the corner, half the frequency leaves about half the signal.',
      law: { name: 'Gain of a high-pass filter', formula: 'A = 1 / sqrt(1 + (f_c / f) ^ 2)' },
      sum: {
        question: 'Which share of the rumble at 50 Hz gets through?',
        gives: ['share that gets through', '%'],
        known: {
          f_c: [370, 'Hz', 'your corner'],
          f: [50, 'Hz', 'the rumble'],
        },
        measuredBy: { goal: 'rumble', within: 0.06 },
      },
      use: 'Then put in 1 kHz for the voice. A corner that is too high costs voice, and one that is too low lets rumble through. The two goals leave a window between them.',
    },
    {
      id: 'second',
      title: 'A second filter for free',
      purpose:
        'The 10 kΩ of the recorder can serve as the resistor of a second filter. All it takes is one more capacitor in line. The first filter is hardly loaded, because 10 kΩ is ten times its own 1 kΩ. The gains multiply.',
      law: { name: 'Corner frequency', formula: 'f_c = 1 / (2 * π * R_in * C)' },
      sum: {
        question: 'Which capacitor gives the second filter a corner at 340 Hz?',
        formula: 'C = 1 / (2 * π * R_in * f_c)',
        gives: ['second capacitor', 'F'],
        known: {
          R_in: [10_000, 'Ω', 'the recorder'],
          f_c: [340, 'Hz', 'the corner of the second filter'],
        },
        choose: 4.7e-8,
      },
      use: 'For the bonus. Each filter leaves about 15 % at 50 Hz, so together they leave 0.15 × 0.15, or 2 %.',
    },
  ],
  'find-the-note': [
    {
      id: 'coil',
      title: 'The coil resists quick changes',
      purpose:
        'A coil stores energy in its magnetic field and resists every change of its current. So its **reactance** grows with the frequency, just the other way round than that of a capacitor.\n\nFrom the signal to ground, it leads away everything that is low: here the motor.',
      law: { name: 'Reactance of a coil', formula: 'X_L = 2 * π * f * L' },
      sum: {
        question: 'How much does a coil of 10 mH resist the flute at 1 kHz?',
        gives: ['reactance at 1 kHz', 'Ω'],
        known: {
          f: [1000, 'Hz', 'the flute'],
          L: [0.01, 'H', 'the coil'],
        },
      },
      use: 'Remember this number. At 1 kHz, the capacitor beside it has to have exactly the same.',
    },
    {
      id: 'capacitor',
      title: 'The capacitor balances it at one note',
      purpose:
        'The capacitor leads away what is high: here the fan. In between is one frequency where both reactances are equal. There, the current of one is exactly the opposite of the other, so they feed each other and take nothing from outside. That is **resonance**.',
      law: { name: 'Resonance', formula: 'f_0 = 1 / (2 * π * sqrt(L * C))' },
      sum: {
        question: 'Which capacitor resonates with 10 mH at 1 kHz?',
        formula: 'C = 1 / ((2 * π * f_0) ^ 2 * L)',
        gives: ['capacitance', 'F'],
        known: {
          f_0: [1000, 'Hz', 'the flute'],
          L: [0.01, 'H', 'the coil'],
        },
      },
      use: 'There is no standard value for it, but capacitors side by side add up: 2.2 µF and 0.33 µF make 2.53 µF.',
    },
    {
      id: 'resistor',
      title: 'The resistor decides how picky it is',
      purpose:
        'The resistor in line lets the pair of coil and capacitor decide the voltage. The larger it is compared to the reactance, the less it disturbs the swinging, and the sharper the peak. This ratio is called **Q**.\n\nThe motor and the fan are in the same loop and add their 30 Ω to your resistor.',
      law: { name: 'Quality of the filter', formula: 'Q = R / X_L' },
      sum: {
        question: 'Which Q do you get with 100 Ω?',
        formula: 'Q = (R + R_S) / X_L',
        gives: ['Q', ''],
        known: {
          R: [100, 'Ω', 'your resistor'],
          R_S: [30, 'Ω', 'inside the motor and the fan'],
          X_L: [62.8, 'Ω', 'reactance of the coil at 1 kHz'],
        },
      },
      use: 'Resistor in line, and behind it coil and capacitors side by side to ground.',
    },
    {
      id: 'left',
      title: 'What is left beside the note',
      purpose:
        'At the resonance the bracket in this formula is zero, and everything passes. On both sides it grows, and Q says how quickly.',
      law: {
        name: 'Gain of a band-pass filter',
        formula: 'A = 1 / sqrt(1 + Q ^ 2 * (f / f_0 - f_0 / f) ^ 2)',
      },
      sum: {
        question: 'How much of the motor at 250 Hz gets through?',
        gives: ['share that gets through', '%'],
        known: {
          Q: [2.07, '', 'from the last step'],
          f: [250, 'Hz', 'the motor'],
          f_0: [1000, 'Hz', 'the resonance'],
        },
        measuredBy: { goal: 'motor', within: 0.08 },
      },
      use: 'For the bonus, put in 800 Hz and raise Q until less than 25 % is left. Then find the resistor for that Q with the last step. If it gets too large, the losses in the coil begin to cost you the flute.',
    },
  ],
  'turn-it-to-taste': [
    {
      id: 'filter',
      title: 'Resistor and capacitor make the dark sound',
      purpose:
        'With the knob down, this is an ordinary low-pass filter. The resistor stands in line, and the capacitor leads the treble to ground. Its corner decides how dark "all the way down" is.',
      law: { name: 'Corner frequency', formula: 'f_c = 1 / (2 * π * R * C)' },
      sum: {
        question: 'With 10 kΩ, which capacitor puts the corner at 720 Hz?',
        formula: 'C = 1 / (2 * π * R * f_c)',
        gives: ['capacitance', 'F'],
        known: {
          R: [10_000, 'Ω', 'the resistor in line'],
          f_c: [720, 'Hz', 'seven times below the treble at 5 kHz'],
        },
        choose: 2.2e-8,
      },
      use: 'Leave the lower end of the capacitor for the knob.',
    },
    {
      id: 'dark',
      title: 'Knob down',
      purpose:
        'At position 0 the wiper touches end A. The knob adds no resistance, and the capacitor sits directly on ground.',
      law: { name: 'Gain of a low-pass filter', formula: 'A = 1 / sqrt(1 + (f / f_c) ^ 2)' },
      sum: {
        question: 'How much of a 5 kHz tone is left?',
        gives: ['share that is left', '%'],
        known: {
          f: [5000, 'Hz', 'the treble'],
          f_c: [720, 'Hz', 'your corner'],
        },
        measuredBy: { goal: 'dark', within: 0.08 },
      },
      use: 'Put in 100 Hz too. The low notes stay, whatever the knob does.',
    },
    {
      id: 'bright',
      title: 'Knob up',
      purpose:
        'The potentiometer is used as a **variable resistor** here: end A to ground, and the wiper to the capacitor. All the way up, 100 kΩ stand in the way of the treble. For fast waves the capacitor itself is nearly a wire, so a plain voltage divider of two resistors is left.',
      law: { name: 'Voltage divider', formula: 'A = R_knob / (R + R_knob)' },
      sum: {
        question: 'How much of the treble gets through with the knob up?',
        gives: ['share that gets through', '%'],
        known: {
          R_knob: [100_000, 'Ω', 'the knob, all the way up'],
          R: [10_000, 'Ω', 'the resistor in line'],
        },
        measuredBy: { goal: 'bright', within: 0.04 },
      },
      use: 'Put in 50 kΩ for the middle of the turn. Still 83 %: almost all of the change is squeezed into the lowest part of the knob.',
    },
    {
      id: 'blend',
      title: 'As a blender, the knob is fair',
      purpose:
        'Use all three legs, and the wiper gives a mix of both ends in the ratio of its position **p**. End B gets the bright signal and end A the filtered one. Now each degree of the turn changes the mix by the same amount.',
      law: { name: 'Blending two signals', formula: 'A = p * A_bright + (1 - p) * A_dark' },
      sum: {
        question: 'How much treble is left in the middle?',
        gives: ['share that is left', '%'],
        known: {
          p: [0.5, '', 'position of the knob, from 0 to 1'],
          A_bright: [1, '', 'everything'],
          A_dark: [0.1, '', 'behind a filter with its corner at 500 Hz'],
        },
        measuredBy: { goal: 'half', bonus: 'half', within: 0.15 },
      },
      use: 'For the bonus: 4.7 kΩ and 68 nF make the dark copy. Give the filter a much smaller resistance than the 100 kΩ of the knob, or the knob loads it. The simulator shows a little less, because the filter also delays the wave, and delayed waves add up less well.',
    },
  ],
  'build-tone-stack': [
    {
      id: 'treble',
      title: 'A tiny capacitor for the treble',
      purpose:
        'The treble capacitor stands in line with the Treble knob of 250 kΩ and only lets the high end into it. It is a high-pass filter, and its small value puts the corner far up.',
      law: { name: 'Corner frequency', formula: 'f_c = 1 / (2 * π * R * C)' },
      sum: {
        question: 'Which capacitor lets notes above 2.5 kHz into the knob?',
        formula: 'C = 1 / (2 * π * R * f_c)',
        gives: ['treble capacitor', 'F'],
        known: {
          R: [250_000, 'Ω', 'the Treble knob'],
          f_c: [2500, 'Hz', 'where the treble begins'],
        },
        choose: 2.5e-10,
      },
      use: 'From the preamp to end B of Treble. The wiper is the output, so this knob blends the treble with whatever arrives at its other end.',
    },
    {
      id: 'slope',
      title: 'The slope resistor feeds the low end',
      purpose:
        '100 kΩ lead from the preamp to a common point. The two larger capacitors start from there and load that point more and more as the frequency rises. So little treble comes this way, and the resistor sets how steeply it falls. That is why it is called the **slope resistor**.',
      law: { name: 'Corner frequency', formula: 'f_c = 1 / (2 * π * R * C)' },
      sum: {
        question: 'From which frequency do 100 kΩ and the 47 nF of the middle begin to fall?',
        gives: ['corner of the low end', 'Hz'],
        known: {
          R: [100_000, 'Ω', 'the slope resistor'],
          C: [4.7e-8, 'F', 'the capacitor toward Middle'],
        },
      },
      use: 'That is surprisingly low. It is why the mids are scooped out: the low path has already faded there, and the treble path has not begun yet.',
    },
    {
      id: 'bass',
      title: 'Bass is a divider for the low notes',
      purpose:
        'For the lowest notes, the small capacitors are open and the 100 nF nearly a wire. What is left is a divider: the slope resistor above, and the Bass knob below. More resistance in the knob, more bass at the output.',
      law: { name: 'Voltage divider', formula: 'A = R_bass / (R_slope + R_bass)' },
      sum: {
        question: 'How much bass can arrive at most, with the knob up?',
        gives: ['upper limit for the bass', '%'],
        known: {
          R_bass: [250_000, 'Ω', 'the Bass knob, all the way up'],
          R_slope: [100_000, 'Ω', 'the slope resistor'],
        },
      },
      use: 'Use Bass as a variable resistor, its wiper joined to end B. At 80 Hz you measure less than this limit, because the 47 nF already take part of it away.',
    },
    {
      id: 'middle',
      title: 'Middle lifts everything off the ground',
      purpose:
        'In the mids both capacitors at the common point are nearly wires, and all that keeps the signal off the ground is the small Middle knob. Slope resistor and Middle form one more divider.',
      law: { name: 'Voltage divider', formula: 'A = R_middle / (R_slope + R_middle)' },
      sum: {
        question: 'How much of the mids is left with Middle up?',
        gives: ['share of the mids', '%'],
        known: {
          R_middle: [10_000, 'Ω', 'the Middle knob, all the way up'],
          R_slope: [100_000, 'Ω', 'the slope resistor'],
        },
        measuredBy: { goal: 'up', bonus: 'middle', within: 0.35 },
      },
      use: 'End A to ground, the wiper to the lower end of Bass. The simulator finds a little more, because some treble leaks in. Only a tenth is left, and so an amplifier stage always follows a tone stack.',
    },
  ],
};
