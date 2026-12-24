import type { TheoryStep } from '../../model/types.ts';

export const distortion: Record<string, TheoryStep[]> = {
  'clip-the-tops': [
    {
      id: 'diodes',
      title: 'Diodes wake up at about half a volt',
      purpose:
        'The current through a diode grows **exponentially** with its voltage: every 0.1 V more gives roughly ten times the current. Below 0.4 V next to nothing flows, and a little above 0.5 V it is a lot. So for a wave, the diode is a lid at a fairly fixed height.\n\nOne diode is the lid for the upper half. The other one, turned around, does the same for the lower half.',
      law: { name: 'Diode law', formula: 'I = I_S * (exp(V / V_n) - 1)' },
      sum: {
        question: 'How much current flows at the peak of a quiet note, 0.1 V?',
        gives: ['current through the diode', 'A'],
        known: {
          I_S: [2.52e-9, 'A', 'a constant of the 1N4148'],
          V: [0.1, 'V', 'the quiet note'],
          V_n: [0.0453, 'V', 'also a constant, at room temperature'],
        },
      },
      use: 'About 20 billionths of an ampere: a quiet note does not notice the diodes. Try 0.5 V, then 0.6 V.',
    },
    {
      id: 'resistor',
      title: 'The resistor takes the rest',
      purpose:
        'The guitar pushes up to 3 V, and the diodes hold the output near 0.6 V. The difference has to stay somewhere, or guitar and diodes would fight and the current would only be limited by the guitar. The resistor takes it and sets the current.',
      law: { name: "Ohm's law", formula: 'I = (V_in - V_D) / (R_S + R)' },
      sum: {
        question: 'Which resistor limits the current to 0.42 mA?',
        formula: 'R = (V_in - V_D) / I - R_S',
        gives: ['resistor in line', 'Ω'],
        known: {
          V_in: [3, 'V', 'peak of a loud note'],
          V_D: [0.6, 'V', 'held by the diodes'],
          I: [0.00042, 'A', 'your choice'],
          R_S: [1000, 'Ω', 'inside the guitar'],
        },
        choose: 4700,
      },
      use: 'Between the guitar and the diodes. The value is not critical, and the next step shows why.',
    },
    {
      id: 'height',
      title: 'How high the lid is',
      purpose:
        'Turn the diode law around, and the voltage follows from the current. The logarithm makes it nearly constant: ten times the current adds only 0.1 V.',
      law: { name: 'Diode law, turned around', formula: 'V = V_n * ln(I / I_S + 1)' },
      sum: {
        question: 'Where do loud notes stop at 0.42 mA?',
        gives: ['voltage across the diode', 'V'],
        known: {
          V_n: [0.0453, 'V', 'a constant of the 1N4148'],
          I: [0.00042, 'A', 'current at the peak'],
          I_S: [2.52e-9, 'A', 'also a constant'],
        },
        measuredBy: { goal: 'top', within: 0.04 },
      },
      use: 'Put in ten times the current. The lid hardly moves.',
    },
    {
      id: 'harmonics',
      title: 'What you hear is multiples of the note',
      purpose:
        'Any wave that repeats is a sum of pure tones: the note itself and its multiples, the **harmonics**. Clip a wave hard on both sides, and it approaches a square wave. A square wave holds only the odd multiples, each weaker by its own number.',
      law: { name: 'Harmonics of a square wave', formula: 'V_n = 4 * V / (π * n)' },
      sum: {
        question: 'How strong is the third harmonic of a square wave of 0.55 V?',
        gives: ['peak of the harmonic', 'V'],
        known: {
          V: [0.55, 'V', 'height of the square wave'],
          n: [3, '', 'number of the harmonic, odd'],
        },
      },
      use: 'Put in 1 and compare: the third is a third of the note itself. Then look at the spectrum on the scope. For the bonus, make the edges steeper, because the steeper they are, the more of these harmonics you get.',
    },
  ],
  'clip-one-side': [
    {
      id: 'single',
      title: 'One diode for the upper side',
      purpose:
        'The upper side works as before. A single diode with its cathode at ground holds the wave at 0.5 to 0.6 V. The resistor in line sets the current through it.',
      law: { name: "Ohm's law", formula: 'I = (V_in - V_D) / (R_S + R)' },
      sum: {
        question: 'How much current does that diode carry with 4.7 kΩ?',
        gives: ['current at the peak', 'A'],
        known: {
          V_in: [3, 'V', 'peak of a loud note'],
          V_D: [0.55, 'V', 'held by the diode'],
          R_S: [1000, 'Ω', 'inside the guitar'],
          R: [4700, 'Ω', 'the resistor in line'],
        },
      },
      use: 'This half gives the hard edge of the sound.',
    },
    {
      id: 'row',
      title: 'Two diodes in a row for the lower side',
      purpose:
        'In a row, the same current passes both diodes, and each keeps its voltage. The voltages add up, so the lid on this side is twice as far from zero.',
      law: { name: 'Voltages in a row add up', formula: 'V_low = -n * V_D' },
      sum: {
        question: 'Where does the lower side stop with two diodes?',
        gives: ['lowest voltage', 'V'],
        known: {
          n: [2, '', 'number of diodes'],
          V_D: [0.53, 'V', 'kept by each'],
        },
        measuredBy: { goal: 'bottom', within: 0.05 },
      },
      use: 'Both point the same way: from ground toward the signal.',
    },
    {
      id: 'led',
      title: 'An LED does it with one part',
      purpose:
        'The material inside an LED only conducts at a much higher voltage, for red at about 1.7 V. It takes the place of three ordinary diodes. The light is no decoration: it shows when you are clipping.',
      law: { name: "Ohm's law", formula: 'I = (V_in - V_LED) / (R_S + R)' },
      sum: {
        question: 'How much current lights the LED at the peak, with 1 kΩ in line?',
        gives: ['current through the LED', 'A'],
        known: {
          V_in: [3, 'V', 'peak of a loud note'],
          V_LED: [1.7, 'V', 'held by the red LED'],
          R_S: [1000, 'Ω', 'inside the guitar'],
          R: [1000, 'Ω', 'the resistor in line'],
        },
      },
      use: 'For the bonus. Modern LEDs show a glow from a fraction of a milliamp on.',
    },
    {
      id: 'offset',
      title: 'An uneven wave is off center',
      purpose:
        'A wave that is held at two different heights spends half its time at each. Its average is no longer zero, but halfway between the two. Unevenness is what brings the even harmonics, and this shift comes with it.',
      law: { name: 'Average of a clipped wave', formula: 'V_avg = (V_top + V_low) / 2' },
      sum: {
        question: 'About where does the average lie?',
        gives: ['average', 'V'],
        known: {
          V_top: [0.55, 'V', 'upper lid'],
          V_low: [-1.06, 'V', 'lower lid'],
        },
      },
      use: 'Read the average on the scope. It is a little closer to zero, because the edges are not perfectly steep. In a pedal, a coupling capacitor behind the diodes removes it.',
    },
  ],
  'bend-it-softly': [
    {
      id: 'gain',
      title: 'Two resistors for quiet notes',
      purpose:
        'While a note is quiet, the diodes are asleep, and this is the plain amplifier from "Gain you can trust". R2 and R1 set how much a quiet note is boosted.',
      law: { name: 'Non-inverting amplifier', formula: 'G = 1 + R_2 / R_1' },
      sum: {
        question:
          '2.2 kΩ go from the − input to ground. Which resistor from the output to the − input gives a gain of 22?',
        formula: 'R_2 = (G - 1) * R_1',
        gives: ['resistor from the output to the − input', 'Ω'],
        known: {
          G: [22, '', 'a little more than the twenty of the goal'],
          R_1: [2200, 'Ω', 'from the − input to ground'],
        },
        choose: 47_000,
      },
      use: 'Guitar to the + input, and both supplies connected.',
    },
    {
      id: 'quiet',
      title: 'Check the quiet note',
      purpose:
        'The note of 10 mV leaves the amplifier with this height. Only the part that lies across R2 matters for the diodes, and it is still far below their half a volt.',
      law: { name: 'Output of the amplifier', formula: 'V_out = V_in * (1 + R_2 / R_1)' },
      sum: {
        question: 'How large does the quiet note get?',
        gives: ['output, from peak to peak', 'V'],
        known: {
          V_in: [0.01, 'V', 'the quiet note, from peak to peak'],
          R_2: [47_000, 'Ω', 'from the output to the − input'],
          R_1: [2200, 'Ω', 'from the − input to ground'],
        },
        measuredBy: { goal: 'boost', within: 0.03 },
      },
      use: 'It is just above the 0.2 V of the first goal.',
    },
    {
      id: 'diodes',
      title: 'Diodes in the feedback bend the loud ones',
      purpose:
        'The − input follows the guitar, so R1 sets a current of V ÷ R1. All of it has to come through R2 and the diodes. As soon as R2 would need more than about 0.45 V, the diodes take over, and their voltage hardly grows any more.\n\nThe output is the guitar **plus** that voltage. That is why it never flattens completely.',
      law: { name: 'Loud notes', formula: 'V_out = 2 * (V_in + V_D)' },
      sum: {
        question: 'How large does a note with a peak of 0.1 V get?',
        gives: ['output, from peak to peak', 'V'],
        known: {
          V_in: [0.1, 'V', 'peak of the loud note'],
          V_D: [0.44, 'V', 'across a diode at 45 µA'],
        },
        measuredBy: { goal: 'limit', within: 0.06 },
      },
      use: 'Two diodes straight across the 47 kΩ, one each way round. Without them, the same note would reach 4.5 V: put it into the last step.',
    },
    {
      id: 'capacitor',
      title: 'A small capacitor tightens the bass',
      purpose:
        'In line with R1, a capacitor adds its reactance at low notes. A larger resistance there means less gain. Below the corner the gain falls toward one, so low strings do not eat up all the room before the diodes.',
      law: { name: 'Corner frequency', formula: 'f_c = 1 / (2 * π * R_1 * C)' },
      sum: {
        question: 'Which capacitor puts the corner at 720 Hz, as in the famous green pedal?',
        formula: 'C = 1 / (2 * π * R_1 * f_c)',
        gives: ['capacitance', 'F'],
        known: {
          R_1: [2200, 'Ω', 'from the − input'],
          f_c: [720, 'Hz', 'above the low strings'],
        },
        choose: 1e-7,
      },
      use: 'For the bonus, between R1 and ground. The quiet note at 1 kHz loses a little as well, so raise R2 to 68 kΩ.',
    },
  ],
  glow: [
    {
      id: 'cathode',
      title: 'The cathode resistor sets the resting point',
      purpose:
        'The grid has to be about 1.2 V below the cathode, so that the tube rests halfway open. A resistor lifts the cathode: the resting current of the tube makes that voltage by itself. If the current grew, the cathode would rise and close the tube a little. It finds its own balance.',
      law: { name: "Ohm's law at the cathode", formula: 'V_K = I * R_K' },
      sum: {
        question: 'Which resistor gives 1.2 V at 0.8 mA?',
        formula: 'R_K = V_K / I',
        gives: ['cathode resistor', 'Ω'],
        known: {
          V_K: [1.2, 'V', 'cathode above grid'],
          I: [0.0008, 'A', 'resting current, from the data sheet'],
        },
        choose: 1500,
      },
      use: 'From the cathode to ground.',
    },
    {
      id: 'grid',
      title: 'The grid resistor holds the grid at zero',
      purpose:
        'The grid takes no current, so nothing holds it anywhere by itself. A resistor to ground does. It should be large, because the guitar has to feed it, and together with the resistance of the guitar it is a divider.',
      law: { name: 'Voltage divider', formula: 'A = R_G / (R_S + R_G)' },
      sum: {
        question: 'How much of the guitar arrives with 1 MΩ?',
        gives: ['share that arrives', '%'],
        known: {
          R_G: [1e6, 'Ω', 'from the grid to ground'],
          R_S: [10_000, 'Ω', 'inside the guitar'],
        },
      },
      use: 'This is why the inputs of guitar amplifiers have 1 MΩ to this day.',
    },
    {
      id: 'plate',
      title: 'The plate resistor makes the voltage',
      purpose:
        'The tube controls a current, and the plate resistor turns it into a voltage, like the collector resistor of a transistor. It also decides where the plate rests.',
      law: { name: 'Plate voltage', formula: 'V_P = V_S - I * R_P' },
      sum: {
        question: 'Where does the plate rest with 100 kΩ?',
        gives: ['plate voltage', 'V'],
        known: {
          V_S: [250, 'V', 'the supply'],
          I: [0.0008, 'A', 'resting current'],
          R_P: [100_000, 'Ω', 'plate resistor'],
        },
      },
      use: 'From the supply to the plate. The wave has 80 V of room above it and more than 100 V below.',
    },
    {
      id: 'gain',
      title: 'How much the tube amplifies',
      purpose:
        'A 12AX7 could amplify 100 times at best. This is its **µ**. Part of that is lost in the resistance of the tube itself, **r**, and part because the cathode moves along with the wave and works against the grid.\n\nThe load is the plate resistor side by side with the 1 MΩ of the next stage: 91 kΩ.',
      law: {
        name: 'Gain of a triode stage',
        formula: 'G = µ * R_L / (R_L + r + (µ + 1) * R_K)',
      },
      sum: {
        question: 'What becomes of a quiet note of 0.1 V?',
        formula: 'V_out = V_in * µ * R_L / (R_L + r + (µ + 1) * R_K)',
        gives: ['output, from peak to peak', 'V'],
        known: {
          V_in: [0.1, 'V', 'the quiet note, from peak to peak'],
          µ: [100, '', 'from the data sheet'],
          R_L: [91_000, 'Ω', 'plate resistor and next stage'],
          r: [70_000, 'Ω', 'the tube itself, at this current'],
          R_K: [1500, 'Ω', 'cathode resistor'],
        },
        measuredBy: { goal: 'gain', within: 0.1 },
      },
      use: 'For the bonus, a large capacitor across the cathode resistor keeps the cathode still. For the wave, R_K is then 0. Put that in.',
    },
    {
      id: 'coupling',
      title: 'One capacitor against 170 V',
      purpose:
        'The plate rests at 170 V, and the next stage must never see that. The coupling capacitor holds it back and only passes the wave. So it also has to **withstand** the full supply voltage, which reaches it while the tube is still cold.',
      law: { name: 'Corner frequency', formula: 'f_c = 1 / (2 * π * R * C)' },
      sum: {
        question: 'Which capacitor puts the corner at 7 Hz?',
        formula: 'C = 1 / (2 * π * R * f_c)',
        gives: ['coupling capacitor', 'F'],
        known: {
          R: [1e6, 'Ω', 'the next stage'],
          f_c: [7, 'Hz', 'below all notes'],
        },
        choose: 2.2e-8,
      },
      use: 'From the plate to the next stage. Set its "Rated voltage" to 400 V.',
    },
  ],
  'build-overdrive': [
    {
      id: 'half',
      title: 'Half the battery is the new zero',
      purpose:
        'The signal swings both ways, and there is nothing below ground. Two equal resistors make 4.5 V to swing around, and a capacitor keeps that point still. The resistors draw current all the time, so their size decides how long the battery lasts.',
      law: { name: "Ohm's law for both", formula: 'I = V / (2 * R)' },
      sum: {
        question: 'Which two resistors only take 45 µA?',
        formula: 'R = V / (2 * I)',
        gives: ['each of the two resistors', 'Ω'],
        known: {
          V: [9, 'V', 'the battery'],
          I: [4.5e-5, 'A', 'the current that you allow'],
        },
        choose: 100_000,
      },
      use: 'For the goals, 10 kΩ each will do, and they take 0.45 mA. For the bonus take 100 kΩ, and an op-amp that is frugal itself, such as an LM358.',
    },
    {
      id: 'input',
      title: 'The guitar comes in through a capacitor',
      purpose:
        '1 MΩ holds the + input at half the battery without loading the pickup. The capacitor in front keeps that voltage away from the guitar. The two form a high-pass filter.',
      law: { name: 'Corner frequency', formula: 'f_c = 1 / (2 * π * R * C)' },
      sum: {
        question: 'Where does 0.1 µF put its corner?',
        gives: ['corner at the input', 'Hz'],
        known: {
          R: [1e6, 'Ω', 'from the middle to the + input'],
          C: [1e-7, 'F', 'the input capacitor'],
        },
      },
      use: 'The lowest string of a guitar has 82 Hz, so nothing is lost.',
    },
    {
      id: 'drive',
      title: 'Drive is an adjustable gain',
      purpose:
        'Drive takes the place of R2 between the output and the − input. At zero the gain is one, and the diodes across it never wake up. All the way up, the gain is large enough to push even a soft touch into the diodes.',
      law: { name: 'Non-inverting amplifier', formula: 'G = 1 + R_drive / R_1' },
      sum: {
        question: 'Which resistor from the − input down gives a gain of 107 with Drive up?',
        formula: 'R_1 = R_drive / (G - 1)',
        gives: ['resistor at the − input', 'Ω'],
        known: {
          R_drive: [500_000, 'Ω', 'Drive, all the way up'],
          G: [107, '', 'the most that you want'],
        },
        choose: 4700,
      },
      use: 'End A of Drive to the output and its wiper to the − input. The diodes go across the two, one each way round.',
    },
    {
      id: 'bass',
      title: 'The capacitor below R1 does two jobs',
      purpose:
        'It blocks steady current, so the 4.5 V are not amplified 107 times. And it decides which low notes get the full gain. Many pedals choose it small on purpose to keep the bass tight.',
      law: { name: 'Corner frequency', formula: 'f_c = 1 / (2 * π * R_1 * C)' },
      sum: {
        question: 'Which capacitor gives the full gain down to 34 Hz?',
        formula: 'C = 1 / (2 * π * R_1 * f_c)',
        gives: ['capacitance', 'F'],
        known: {
          R_1: [4700, 'Ω', 'the resistor above it'],
          f_c: [34, 'Hz', 'below the lowest string'],
        },
        choose: 1e-6,
      },
      use: 'Between R1 and ground. When everything works, try 47 nF and listen: the corner is now at 720 Hz, and the sound gets leaner.',
    },
    {
      id: 'level',
      title: 'Level divides the output',
      purpose:
        'The clipped wave always has about the same height, whatever you play. Level is a potentiometer used as a divider and passes on the share **p** of it. The capacitor before it removes the 4.5 V.',
      law: { name: 'Potentiometer as a divider', formula: 'V_out = p * V_in' },
      sum: {
        question: 'How much comes out with Drive down and Level up?',
        gives: ['output, from peak to peak', 'V'],
        known: {
          p: [1, '', 'Level, from 0 to 1'],
          V_in: [0.2, 'V', 'the guitar at a gain of one, from peak to peak'],
        },
        measuredBy: { goal: 'alive', within: 0.04 },
      },
      use: 'End A to ground, end B to the capacitor, and the wiper to the amplifier.',
    },
  ],
};
