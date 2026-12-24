import type { TheoryStep } from '../../model/types.ts';

export const speakers: Record<string, TheoryStep[]> = {
  'save-the-tweeter': [
    {
      id: 'tweeter',
      title: 'The tweeter is a small resistance',
      purpose:
        'To the amplifier, a tweeter is mostly the wire of its coil: 8 Ω on the label, and 6.4 Ω when you measure it. Everything in line with it has to be judged against these few ohms.\n\nWhat matters for its survival is the power that reaches it at low notes.',
      law: { name: 'Average power of a sine wave', formula: 'P = V ^ 2 / (2 * R)' },
      sum: {
        question: 'How much power would the bass push into it without a filter?',
        gives: ['power in the tweeter', 'W'],
        known: {
          V: [4, 'V', 'peak from the amplifier'],
          R: [6.4, 'Ω', 'wire of the coil'],
        },
      },
      use: 'That is little. But put in 16 V, for a loud amplifier: 20 W are more than the thin wire can take for long, and the dome moves almost four times as far, close to its limit.',
    },
    {
      id: 'capacitor',
      title: 'The capacitor holds back the bass',
      purpose:
        'It is the coupling capacitor from the introduction, in line with the load. Only the load is a thousand times smaller now, so the capacitor has to be a thousand times larger.',
      law: { name: 'Corner frequency', formula: 'f_c = 1 / (2 * π * R * C)' },
      sum: {
        question: 'Which capacitor puts the corner at 1.1 kHz?',
        formula: 'C = 1 / (2 * π * R * f_c)',
        gives: ['capacitance', 'F'],
        known: {
          R: [8, 'Ω', 'the tweeter, by its label'],
          f_c: [1100, 'Hz', 'between the 100 Hz and the 5 kHz of the goals'],
        },
        choose: 1.8e-5,
      },
      use: 'Between the amplifier and the tweeter. In real speakers, use film capacitors here. They have no plus and minus.',
    },
    {
      id: 'left',
      title: 'What is left of the bass',
      purpose:
        'A tenth of the frequency leaves about a tenth of the voltage, and a hundredth of the power.\n\nThe real corner lies a little higher than planned, at 1.4 kHz, because the wire has 6.4 Ω and not 8 Ω.',
      law: { name: 'Gain of a high-pass filter', formula: 'A = 1 / sqrt(1 + (f_c / f) ^ 2)' },
      sum: {
        question: 'Which share of a 100 Hz note reaches the tweeter?',
        gives: ['share that arrives', '%'],
        known: {
          f_c: [1400, 'Hz', 'the real corner'],
          f: [100, 'Hz', 'the bass'],
        },
        measuredBy: { goal: 'bass', within: 0.12 },
      },
      use: 'Put in 5 kHz as well: that has to stay above 85 %.',
    },
    {
      id: 'coil',
      title: 'A coil makes it twice as steep',
      purpose:
        'A coil across the tweeter is nearly a wire for slow waves. It leads away what the capacitor still lets through. Far below the resonance of the two, the tweeter no longer matters, and what is left falls with the **square** of the frequency.',
      law: {
        name: 'Two parts, far below the resonance',
        formula: 'A = (2 * π * f) ^ 2 * L * C',
      },
      sum: {
        question: 'What do 15 µF and 1 mH leave at 100 Hz?',
        gives: ['share that arrives', '%'],
        known: {
          f: [100, 'Hz', 'the bass'],
          L: [0.001, 'H', 'the coil'],
          C: [1.5e-5, 'F', 'the capacitor'],
        },
        measuredBy: { goal: 'bass', bonus: 'second-order', within: 0.15 },
      },
      use: 'For the bonus. Half the frequency now leaves a quarter.',
    },
  ],
  'what-a-speaker-asks': [
    {
      id: 'speaker',
      title: 'The voice coil is a coil',
      purpose:
        'The voice coil of the woofer has the resistance of its wire, 6.4 Ω, and an inductance of 0.5 mH. The higher the note, the more the inductance resists. So the speaker takes less and less current.',
      law: { name: 'Reactance of a coil', formula: 'X_L = 2 * π * f * L' },
      sum: {
        question: 'How large is this reactance at 10 kHz?',
        gives: ['reactance at 10 kHz', 'Ω'],
        known: {
          f: [10_000, 'Hz', 'a high note'],
          L: [0.0005, 'H', 'the voice coil'],
        },
      },
      use: 'That is five times the resistance of the wire. At 1 kHz it is still small. Test the speaker alone and compare the two currents.',
    },
    {
      id: 'resistor',
      title: 'The resistor stands in for the wire',
      purpose:
        'The idea of a **Zobel network** is a second branch that takes exactly what the speaker refuses. At very high notes the speaker takes nothing, so the branch alone has to look like 6.4 Ω. That is the job of its resistor.',
      law: { name: "Ohm's law", formula: 'I = V / R' },
      sum: {
        question: 'How much current should the amplifier give at any note?',
        gives: ['current, from peak to peak', 'A'],
        known: {
          V: [2, 'V', 'the amplifier, from peak to peak'],
          R: [6.4, 'Ω', 'what it should always see'],
        },
        measuredBy: { goal: 'high', within: 0.12 },
      },
      use: 'The next standard value is 6.8 Ω, and it is close enough.',
    },
    {
      id: 'capacitor',
      title: 'The capacitor mirrors the coil',
      purpose:
        'At low notes the speaker takes its full current, so the branch has to stay out of it. A capacitor in line with the resistor does that and opens gradually as the notes rise. If its time constant R × C equals that of the voice coil, L ÷ R, one opens exactly as fast as the other closes.',
      law: { name: 'Zobel network', formula: 'C = L / R ^ 2' },
      sum: {
        question: 'Which capacitor balances the voice coil?',
        gives: ['capacitance', 'F'],
        known: {
          L: [0.0005, 'H', 'the voice coil'],
          R: [6.4, 'Ω', 'its wire'],
        },
        choose: 1.2e-5,
      },
      use: 'Resistor and capacitor in a row, straight across the speaker.',
    },
    {
      id: 'resonance',
      title: 'The cone is a circuit too',
      purpose:
        'Cone and suspension are a weight on a spring, and they swing best at 50 Hz. While they do, the coil moves in its magnet and generates a voltage against the amplifier. From outside this looks like a coil and a capacitor side by side.\n\nTo balance it, use the mirror image: a coil, a capacitor and a resistor **in a row**, tuned to the same frequency.',
      law: { name: 'Resonance', formula: 'f_0 = 1 / (2 * π * sqrt(L * C))' },
      sum: {
        question: 'Which capacitor goes with a coil of 12.5 mH?',
        formula: 'C = 1 / ((2 * π * f_0) ^ 2 * L)',
        gives: ['capacitance', 'F'],
        known: {
          f_0: [50, 'Hz', 'resonance of the woofer'],
          L: [0.0125, 'H', 'the coil'],
        },
        choose: 8e-4,
      },
      use: 'For the bonus, across the speaker as well, with about 7 Ω in the branch, counting the wire of the coil. Parts of this size are the reason why few real speakers do it.',
    },
  ],
  'share-the-work': [
    {
      id: 'tweeter',
      title: 'The capacitor feeds the tweeter',
      purpose:
        'This is the high-pass filter from "Save the tweeter". You decide where the two speakers meet. Around 2 kHz, the woofer still keeps up and the tweeter is already safe.',
      law: { name: 'Corner frequency', formula: 'f_c = 1 / (2 * π * R * C)' },
      sum: {
        question: 'Which capacitor puts the corner of the tweeter at 2 kHz?',
        formula: 'C = 1 / (2 * π * R * f_c)',
        gives: ['capacitance', 'F'],
        known: {
          R: [8, 'Ω', 'the tweeter'],
          f_c: [2000, 'Hz', 'where the tweeter takes over'],
        },
        choose: 1e-5,
      },
      use: 'From the amplifier to the tweeter. Both filters start at the same point, side by side, so they do not disturb each other.',
    },
    {
      id: 'woofer',
      title: 'The coil feeds the woofer',
      purpose:
        'A coil in line is the mirror image: it lets slow waves through and holds back fast ones. Its corner lies where its reactance equals the resistance of the speaker.',
      law: { name: 'Corner of a coil', formula: 'f_c = R / (2 * π * L)' },
      sum: {
        question: 'Which coil begins to hold back the woofer at 1.3 kHz?',
        formula: 'L = R / (2 * π * f_c)',
        gives: ['inductance', 'H'],
        known: {
          R: [8, 'Ω', 'the woofer'],
          f_c: [1300, 'Hz', 'where the woofer steps back'],
        },
        choose: 0.001,
      },
      use: 'From the amplifier to the woofer. The whole current of the woofer passes through it, so use a coil with thick wire.',
    },
    {
      id: 'treble',
      title: 'How much treble the woofer still gets',
      purpose:
        'Up there, the woofer is mostly the coil in its magnet. Two coils in a row divide the voltage like two resistors, whatever the frequency is. That is why the formula has no f in it, and why this filter does not get any better at higher notes.',
      law: { name: 'Divider of two coils', formula: 'A = L_W / (L + L_W)' },
      sum: {
        question: 'Which share of an 8 kHz note reaches the woofer?',
        gives: ['share that arrives', '%'],
        known: {
          L_W: [0.0005, 'H', 'the voice coil of the woofer'],
          L: [0.001, 'H', 'your coil'],
        },
        measuredBy: { goal: 'woofer-treble', within: 0.12 },
      },
      use: 'The goal allows 40 %. Balancing the voice coil, as in "What a speaker asks for", would help a lot here.',
    },
    {
      id: 'steep',
      title: 'Second parts make it steeper',
      purpose:
        'A coil across the tweeter leads away the rest of the bass. A capacitor across the woofer does the same with the treble. Far above the resonance of coil and capacitor, what is left falls with the square of the frequency.',
      law: {
        name: 'Two parts, far above the resonance',
        formula: 'A = 1 / ((2 * π * f) ^ 2 * L * C)',
      },
      sum: {
        question: 'What do 1 mH and 15 µF leave for the woofer at 8 kHz?',
        gives: ['share that arrives', '%'],
        known: {
          f: [8000, 'Hz', 'the treble'],
          L: [0.001, 'H', 'in line with the woofer'],
          C: [1.5e-5, 'F', 'across the woofer'],
        },
        measuredBy: { goal: 'woofer', bonus: 'steep', within: 0.15 },
      },
      use: 'For the goals, only the tweeter needs its second part: 0.5 mH across it. The capacitor across the woofer is for the bonus.',
    },
  ],
  'push-and-pull': [
    {
      id: 'speaker',
      title: 'Find out what the speaker wants',
      purpose:
        'A speaker is a load of a few ohms, so a few volts already mean a lot of current. The preamp has 47 Ω inside and could never deliver that.',
      law: { name: "Ohm's law at the peak", formula: 'I_peak = V_peak / R' },
      sum: {
        question: 'How much current flows at a peak of 3.2 V?',
        gives: ['peak current', 'A'],
        known: {
          V_peak: [3.2, 'V', 'at the speaker'],
          R: [8, 'Ω', 'the woofer'],
        },
      },
      use: 'That rules out small transistors, which end at 0.2 A. A TIP41C and a TIP42C carry 6 A.',
    },
    {
      id: 'transistors',
      title: 'One pushes, one pulls',
      purpose:
        'Both transistors are followers: the emitter copies the base and adds current. The NPN can only push, and the PNP can only pull, so each takes its own half of the wave. The copy is lower by the voltage from base to emitter, on both sides.',
      law: { name: 'Peak to peak behind followers', formula: 'V_out = 2 * (V_in - V_BE)' },
      sum: {
        question: 'How much of the preamp arrives at the speaker?',
        gives: ['at the speaker, from peak to peak', 'V'],
        known: {
          V_in: [4, 'V', 'peak of the preamp'],
          V_BE: [0.75, 'V', 'from base to emitter at this current'],
        },
        measuredBy: { goal: 'loud', within: 0.1 },
      },
      use: 'NPN collector to +12 V, PNP collector to −12 V, both bases to the preamp, and both emitters to the speaker.',
    },
    {
      id: 'gap',
      title: 'The gap in the middle',
      purpose:
        'While the preamp is within 0.65 V of zero, both transistors sleep, and the speaker gets nothing. The louder the wave, the less this matters. That is why **crossover distortion** is worst on quiet notes.',
      law: { name: 'Share of the wave in the gap', formula: 'A = V_BE / V_in' },
      sum: {
        question: 'How much of the height of this wave is lost in the gap?',
        gives: ['share of the peak', '%'],
        known: {
          V_BE: [0.65, 'V', 'where a transistor wakes up'],
          V_in: [4, 'V', 'peak of the preamp'],
        },
      },
      use: 'Now put in 0.8 V, a quiet passage: most of the wave is gone. Look at the scope near zero.',
    },
    {
      id: 'bias',
      title: 'Two diodes keep both awake',
      purpose:
        'The bases have to be about 1.3 V apart, so that one transistor starts before the other stops. Two diodes in a row keep just that voltage, as long as a current flows through them. Two resistors from the supplies provide it, and at the peaks they also feed the bases.',
      law: { name: "Ohm's law", formula: 'I = (V_S - V_D) / R' },
      sum: {
        question: 'Which resistors give 24 mA?',
        formula: 'R = (V_S - V_D) / I',
        gives: ['resistor from each supply', 'Ω'],
        known: {
          V_S: [12, 'V', 'each supply'],
          V_D: [0.7, 'V', 'across one diode'],
          I: [0.024, 'A', 'enough for the diodes and the bases'],
        },
        choose: 470,
      },
      use: 'For the bonus: a resistor from +12 V to the upper base, two diodes down to the lower base, a resistor to −12 V, and the preamp between the diodes. The resistors make 0.27 W each, so choose 1 W.',
    },
    {
      id: 'heat',
      title: 'What the transistors turn into heat',
      purpose:
        'The supplies deliver more than the speaker gets, and the transistors turn the rest into heat. The first term is what both supplies deliver, and the second what arrives at the speaker. Each transistor gets half of the difference.',
      law: {
        name: 'Heat in each transistor',
        formula: 'P = V_S * V_peak / (π * R) - V_peak ^ 2 / (4 * R)',
      },
      sum: {
        question: 'How much heat does each one make?',
        gives: ['heat in each transistor', 'W'],
        known: {
          V_S: [12, 'V', 'each supply'],
          V_peak: [3.2, 'V', 'at the speaker'],
          R: [8, 'Ω', 'the woofer'],
        },
      },
      use: 'In free air a TIP41C gets rid of about 2 W, so this is just fine. With the diodes a resting current is added, and it needs a heat sink: "Heat path, case to air" at 8 K/W.',
    },
  ],
  'build-powered-speaker': [
    {
      id: 'gain',
      title: 'The op-amp sets the volume',
      purpose:
        'A phone gives 0.6 V from peak to peak, and the woofer should get at least 6 V, with some reserve. Two resistors in the feedback decide how much larger the output is.',
      law: { name: 'Non-inverting amplifier', formula: 'G = 1 + R_2 / R_1' },
      sum: {
        question:
          '1 kΩ goes from the − input to ground. Which resistor from the output to the − input gives fourteen?',
        formula: 'R_2 = (G - 1) * R_1',
        gives: ['feedback resistor', 'Ω'],
        known: {
          G: [14, '', 'the gain that you want'],
          R_1: [1000, 'Ω', 'from the − input to ground'],
        },
        choose: 13_000,
      },
      use: 'Phone to the + input. R2 goes to the **emitters** of the transistors and not to the output of the op-amp.',
    },
    {
      id: 'output',
      title: 'What the woofer gets',
      purpose:
        'At 100 Hz the coil of the crossover is nearly a wire, with 0.3 Ω. The woofer therefore gets almost the whole output of the amplifier.',
      law: { name: 'Output of the amplifier', formula: 'V_out = V_in * (1 + R_2 / R_1)' },
      sum: {
        question: 'How large is a 100 Hz note at the woofer?',
        gives: ['at the woofer, from peak to peak', 'V'],
        known: {
          V_in: [0.6, 'V', 'the phone, from peak to peak'],
          R_2: [13_000, 'Ω', 'feedback resistor'],
          R_1: [1000, 'Ω', 'from the − input to ground'],
        },
        measuredBy: { goal: 'woofer', within: 0.08 },
      },
      use: 'It is more than the 6 V of the goal. The transistors need another 0.7 V above the peaks, far from the 12 V of the supply.',
    },
    {
      id: 'transistors',
      title: 'The transistors take over the current',
      purpose:
        'The op-amp can give 30 mA, and the woofer asks for much more. The TIP41C and the TIP42C deliver it, and the op-amp only feeds their bases.',
      law: { name: 'Base current at the peak', formula: 'I_B = V_peak / (R * β)' },
      sum: {
        question: 'How much does the op-amp still have to give?',
        gives: ['base current at the peak', 'A'],
        known: {
          V_peak: [4.2, 'V', 'at the woofer'],
          R: [6.4, 'Ω', 'the wire of its coil'],
          β: [80, '', 'a TIP41C at this current'],
        },
      },
      use: 'That is well within its 30 mA. Both transistors get a heat sink: "Heat path, case to air" at 8 K/W.',
    },
    {
      id: 'feedback',
      title: 'Why the feedback starts at the emitters',
      purpose:
        'The gap between the transistors is an error that the op-amp can see there and correct. How well it does depends on its spare gain, which shrinks with the frequency.',
      law: { name: 'Error with feedback', formula: 'V_error = V_gap * f * G / GBW' },
      sum: {
        question: 'How much of the gap is left at 100 Hz?',
        gives: ['error at the output', 'V'],
        known: {
          V_gap: [1.3, 'V', 'between the two transistors'],
          f: [100, 'Hz', 'the bass note'],
          G: [14, '', 'your gain'],
          GBW: [3e6, 'Hz', 'from the data sheet of the RC4558'],
        },
      },
      use: 'Less than a millivolt. Now put in 8 kHz: eighty times as much. This is why the bonus also needs diodes that make the gap itself smaller.',
    },
    {
      id: 'crossover',
      title: 'The crossover divides the work',
      purpose:
        'Take it over from "Share the work". It starts at the emitters. The capacitor and the coil of the tweeter are strongest around their resonance, and below it the tweeter is protected twice.',
      law: { name: 'Resonance', formula: 'f_0 = 1 / (2 * π * sqrt(L * C))' },
      sum: {
        question: 'Where do 10 µF and 0.5 mH take over for the tweeter?',
        gives: ['where the tweeter begins', 'Hz'],
        known: {
          L: [0.0005, 'H', 'across the tweeter'],
          C: [1e-5, 'F', 'in line with the tweeter'],
        },
      },
      use: 'The woofer gets 1 mH in line. The bass in the tweeter stays far below the 0.5 V that are allowed.',
    },
    {
      id: 'idle',
      title: 'Awake, but cool',
      purpose:
        'Two diodes between the bases keep both transistors just open. A resistor from +12 V feeds them. It has to give the diodes their current, and a capacitor across the diodes helps the bases at the peaks.\n\nSmall resistors at the emitters keep the resting current from running away as the transistors get warm.',
      law: { name: "Ohm's law", formula: 'I = (V_S - V_B) / R' },
      sum: {
        question: 'Which resistor gives the diodes 5 mA?',
        formula: 'R = (V_S - V_B) / I',
        gives: ['resistor from +12 V', 'Ω'],
        known: {
          V_S: [12, 'V', 'the supply'],
          V_B: [0.65, 'V', 'the upper base, in silence'],
          I: [0.005, 'A', 'for the diodes'],
        },
        choose: 2200,
      },
      use: 'For the bonuses. The op-amp goes to the lower base, 47 µF across the diodes, and 2.2 Ω at each emitter.',
    },
  ],
};
