import type { TheoryStep } from '../../model/types.ts';

export const power: Record<string, TheoryStep[]> = {
  'one-way-only': [
    {
      id: 'diode',
      title: 'The diode is a one-way valve',
      purpose:
        'The diode conducts while its anode is above its cathode, and blocks otherwise. So the load gets the positive half of each wave, and nothing during the negative half.\n\nWhile it conducts, a silicon diode keeps about 0.7 V. That is the price of the valve.',
      law: { name: "Kirchhoff's voltage law at the peak", formula: 'V_peak = V_in - V_D' },
      sum: {
        question: 'How high do the peaks at the load get?',
        gives: ['peak at the load', 'V'],
        known: {
          V_in: [10, 'V', 'peak of the transformer'],
          V_D: [0.7, 'V', 'kept by the diode'],
        },
        measuredBy: { goal: 'peak', within: 0.04 },
      },
      use: 'Connect the diode in line, with its stripe, the cathode, toward the load. During the other half it has to hold back the full 10 V. A 1N4007 holds back 1000 V.',
    },
    {
      id: 'load',
      title: 'The load decides the current',
      purpose:
        'The resistor stands for whatever you want to power. The diode only decides **when** current flows. **How much** is up to the voltage and the load.',
      law: { name: "Ohm's law", formula: 'I = V_peak / R' },
      sum: {
        question: 'How much current does the diode carry at the peak?',
        gives: ['peak current', 'A'],
        known: {
          V_peak: [9.3, 'V', 'peak at the load'],
          R: [1000, 'Ω', 'the load'],
        },
      },
      use: 'A 1N4007 can carry 1 A, about a hundred times as much. A small 1N4148 would do here too.',
    },
    {
      id: 'bridge',
      title: 'Four diodes use both halves',
      purpose:
        'In a **bridge**, two diodes conduct during the positive half and the other two during the negative half. Each pair leads the current through the load in the same direction. The current now passes two diodes in a row, so the loss doubles, but no half is wasted.\n\nThe average of a row of half waves is 2 ÷ π of their peak.',
      law: { name: 'Average behind a bridge', formula: 'V_avg = 2 * (V_in - 2 * V_D) / π' },
      sum: {
        question: 'What does the load get on average?',
        gives: ['average at the load', 'V'],
        known: {
          V_in: [10, 'V', 'peak of the transformer'],
          V_D: [0.7, 'V', 'kept by each diode'],
        },
        measuredBy: { goal: 'mean', bonus: 'both-halves', within: 0.1 },
      },
      use: 'For the bonus. With a single diode it would be (10 V − 0.7 V) ÷ π, or 3 V. The formula comes out a little high, because the diodes also close early at both ends of each half.',
    },
  ],
  'fill-the-gaps': [
    {
      id: 'load',
      title: 'Know what the load takes',
      purpose:
        'Between two peaks the diode blocks, and the load lives on what is stored. So the first question is how much current has to come out of the store.',
      law: { name: "Ohm's law", formula: 'I = V / R' },
      sum: {
        question: 'How much current does the load take?',
        gives: ['load current', 'A'],
        known: {
          V: [16.3, 'V', 'peak of 17 V, less one diode'],
          R: [1000, 'Ω', 'the load'],
        },
      },
      use: 'The voltage falls a little between the peaks, and the current with it. For choosing a capacitor, the peak is close enough and on the safe side.',
    },
    {
      id: 'capacitor',
      title: 'The capacitor carries it across the gap',
      purpose:
        'A capacitor stores charge: Q = C × V. Take a current out of it for a while, and its voltage falls by the charge that left, divided by its size. That fall is the **ripple**.\n\nWith one diode there is one refill per wave, so it has to last for 1 ÷ 50 Hz = 20 ms.',
      law: { name: 'Discharge with a steady current', formula: 'ΔV = I * t / C' },
      sum: {
        question: 'Which capacitor keeps the ripple at 0.75 V, half of what is allowed?',
        formula: 'C = I * t / ΔV',
        gives: ['capacitance', 'F'],
        known: {
          I: [0.0163, 'A', 'load current'],
          t: [0.02, 's', 'from one refill to the next'],
          ΔV: [0.75, 'V', 'ripple that you accept'],
        },
        choose: 4.7e-4,
      },
      use: 'Connect it across the load, plus on top, and choose a rated voltage well above 17 V. Leaving a margin of two is a good habit, because electrolytics are often 20 % off and shrink with age.',
    },
    {
      id: 'ripple',
      title: 'Predict the ripple',
      purpose:
        'Now go back from the standard value to the result. A **bridge** refills the capacitor twice per wave, so with one of those the time in this formula is only 10 ms.',
      law: { name: 'Ripple', formula: 'ΔV = I * t / C' },
      sum: {
        question: 'How much ripple is left with 470 µF and one diode?',
        gives: ['ripple', 'V'],
        known: {
          I: [0.0163, 'A', 'load current'],
          t: [0.02, 's', 'from one refill to the next'],
          C: [4.7e-4, 'F', 'your capacitor'],
        },
        measuredBy: { goal: 'ripple', within: 0.15 },
      },
      use: 'For the bonus, change the time to 10 ms and see what a bridge does. The real ripple is a little smaller, because the refill starts before the peak.',
    },
  ],
  'hold-a-voltage': [
    {
      id: 'load',
      title: 'What the load needs',
      purpose:
        'The Zener and the load sit side by side and share the current that arrives through the resistor. Whatever the load does not take, the Zener does. So begin with the load.',
      law: { name: "Ohm's law", formula: 'I_L = V_Z / R_L' },
      sum: {
        question: 'How much current does the load take at 5.1 V?',
        gives: ['load current', 'A'],
        known: {
          V_Z: [5.1, 'V', 'the Zener voltage'],
          R_L: [1000, 'Ω', 'the load'],
        },
      },
      use: 'The Zener stands across the load, with its stripe on top. It only holds its voltage while some current is left for it, and 5 mA is a common minimum.',
    },
    {
      id: 'resistor',
      title: 'The resistor takes the difference',
      purpose:
        'Something has to stand between a supply that wanders and a point that stays put. The resistor takes the difference in voltage. Without it, the Zener would try to pull the whole supply down to 5.1 V and burn.\n\nChoose it for the worst moment: the lowest supply voltage, when the least current arrives.',
      law: { name: 'Series resistor of a Zener', formula: 'R = (V_min - V_Z) / (I_L + I_Z)' },
      sum: {
        question: 'Which resistor still feeds both at 10 V?',
        gives: ['series resistor', 'Ω'],
        known: {
          V_min: [10, 'V', 'lowest supply voltage'],
          V_Z: [5.1, 'V', 'the Zener voltage'],
          I_L: [0.0051, 'A', 'for the load'],
          I_Z: [0.005, 'A', 'for the Zener'],
        },
        choose: 470,
      },
      use: 'Round down, not up. A smaller resistor leaves more for the Zener. For the bonus, put in the 15.5 mA of the heavier load and let the Zener go down to almost nothing: about 300 Ω.',
    },
    {
      id: 'heat',
      title: 'The other extreme is about heat',
      purpose:
        'At the highest supply voltage nothing is short, but everything gets warm. The resistor now has the most voltage across it, and its heat grows with the square of that.',
      law: { name: 'Heat in a resistor', formula: 'P = (V_max - V_Z) ^ 2 / R' },
      sum: {
        question: 'How much heat does 470 Ω make at 14 V?',
        gives: ['heat in the resistor', 'W'],
        known: {
          V_max: [14, 'V', 'highest supply voltage'],
          V_Z: [5.1, 'V', 'the Zener voltage'],
          R: [470, 'Ω', 'your resistor'],
        },
      },
      use: 'It has to stay below 0.25 W for an ordinary resistor. Try 300 Ω in the field above, and you see why the bonus needs one for 0.5 W.',
    },
    {
      id: 'zener-heat',
      title: 'And the Zener?',
      purpose:
        'The Zener gets all the current that the load leaves over. At 14 V that is the most. If somebody unplugs the load, it even gets everything.',
      law: {
        name: 'Heat in the Zener',
        formula: 'P_Z = V_Z * ((V_max - V_Z) / R - I_L)',
      },
      sum: {
        question: 'How much heat does the Zener make at 14 V?',
        gives: ['heat in the Zener', 'W'],
        known: {
          V_Z: [5.1, 'V', 'the Zener voltage'],
          V_max: [14, 'V', 'highest supply voltage'],
          R: [470, 'Ω', 'your resistor'],
          I_L: [0.0051, 'A', 'taken by the load'],
        },
      },
      use: 'A BZX55 is rated for 0.5 W, so there is room. Set the load current to 0 to see what happens when the load is unplugged.',
    },
  ],
  'keep-it-steady': [
    {
      id: 'load',
      title: 'The computer sets the current',
      purpose:
        'Asleep, the computer looks like 5 kΩ, and awake like 50 Ω. A Zener would need a resistor that suits both. A **regulator** adapts by itself, up to its limit of 1 A or more.',
      law: { name: "Ohm's law", formula: 'I = V_out / R' },
      sum: {
        question: 'How much current does the busy computer take?',
        gives: ['load current', 'A'],
        known: {
          V_out: [5, 'V', 'what it gets'],
          R: [50, 'Ω', 'the busy computer'],
        },
      },
      use: 'Connect the regulator between the supply and the load: in, common to ground, out.',
    },
    {
      id: 'headroom',
      title: 'The regulator needs headroom',
      purpose:
        'Inside, a transistor drops whatever is too much. To keep control, a 7805 needs its input at least **2 V above its output**, so 7 V. What counts is the lowest moment: the bottom of the ripple, while the load pulls on the resistance of the supply.',
      law: { name: 'Lowest input voltage', formula: 'V_low = V_raw - V_dip - I * R_S' },
      sum: {
        question: 'How low does the input get?',
        gives: ['lowest input voltage', 'V'],
        known: {
          V_raw: [11, 'V', 'average of the raw supply'],
          V_dip: [1.5, 'V', 'how far the ripple dips'],
          I: [0.1, 'A', 'load current'],
          R_S: [20, 'Ω', 'inside the supply'],
        },
      },
      use: 'There is half a volt to spare. For the bonus the supply sags to 9.5 V. Put that in, and you see why the ripple breaks through.',
    },
    {
      id: 'heat',
      title: 'The surplus turns into heat',
      purpose:
        'The regulator passes on the same current that it takes in, but at a lower voltage. The difference in power has nowhere to go but into heat.',
      law: { name: 'Heat in a linear regulator', formula: 'P = (V_in - V_out) * I' },
      sum: {
        question: 'How much heat does the regulator make?',
        gives: ['heat', 'W'],
        known: {
          V_in: [9, 'V', 'at its input on average, after 2 V are lost in the supply'],
          V_out: [5, 'V', 'at its output'],
          I: [0.1, 'A', 'load current'],
        },
      },
      use: 'In free air, an L7805 gets about 50 °C warmer for every watt, often more. This one gets warm and stays safe. With 1 A it would need a heat sink.',
    },
    {
      id: 'capacitor',
      title: 'A capacitor fills the dips',
      purpose:
        'A large capacitor at the input works against the 20 Ω of the supply as a **low-pass filter**: the average passes, and the ripple of 100 Hz is held back. The further the corner lies below 100 Hz, the less of it is left.',
      law: { name: 'Corner frequency', formula: 'f_c = 1 / (2 * π * R_S * C)' },
      sum: {
        question: 'Which capacitor puts the corner at 17 Hz, about a sixth of the ripple?',
        formula: 'C = 1 / (2 * π * R_S * f_c)',
        gives: ['capacitance', 'F'],
        known: {
          R_S: [20, 'Ω', 'inside the supply'],
          f_c: [17, 'Hz', 'the corner that you want'],
        },
        choose: 4.7e-4,
      },
      use: 'For the bonus. A sixth of the ripple is a dip of 0.25 V in place of 1.5 V. Put 9.5 V and 0.25 V into the step about headroom: it is just enough.',
    },
  ],
  'build-bench-supply': [
    {
      id: 'reservoir',
      title: 'Bridge and capacitor make the raw supply',
      purpose:
        'The bridge turns both halves of the wave upward, and the capacitor carries the load from one to the next, 10 ms later. The regulator behind it can swallow the ripple that is left, as long as the dips stay well above 12 V.',
      law: { name: 'Ripple', formula: 'ΔV = I * t / C' },
      sum: {
        question: 'How far does 470 µF dip with the load at 12 V?',
        gives: ['ripple of the raw supply', 'V'],
        known: {
          I: [0.12, 'A', '12 V through 100 Ω'],
          t: [0.01, 's', 'from one refill to the next'],
          C: [4.7e-4, 'F', 'the capacitor'],
        },
      },
      use: 'The peaks reach about 18 V: 20 V less two diodes and what the transformer loses. So the dips stay above 15 V, which is enough. With one diode missing, only every second half of the wave arrives, and they would fall below what the regulator needs. Rate the capacitor for 35 V.',
    },
    {
      id: 'reference',
      title: 'The TL431 is the judge',
      purpose:
        'The TL431 compares its third leg with an exact 2.5 V inside. The knob and R2 divide the output, so the judge sees a fixed fraction of it. It corrects until that fraction is 2.5 V. So the ratio of two resistors sets the output, and nothing else does.',
      law: { name: 'Output of a TL431', formula: 'V_out = V_ref * (1 + R_1 / R_2)' },
      sum: {
        question:
          'Which resistor from the third leg to ground gives 12.6 V with the knob all the way up?',
        formula: 'R_2 = R_1 / (V_out / V_ref - 1)',
        gives: ['resistor from the third leg to ground', 'Ω'],
        known: {
          R_1: [2500, 'Ω', 'the knob, all the way up'],
          V_out: [12.6, 'V', 'a little more than the 12 V you need'],
          V_ref: [2.5, 'V', 'the reference inside'],
        },
        choose: 620,
      },
      use: 'With the knob down, R1 is zero and the formula gives 2.5 V. That is the lowest this supply can go.',
    },
    {
      id: 'output',
      title: 'Predict the highest voltage',
      purpose:
        'The transistor, the ripple and the load do not appear in this formula. That is the point of **feedback**: the judge corrects for all of them, and only the reference and two resistors remain.',
      law: { name: 'Output of a TL431', formula: 'V_out = V_ref * (1 + R_1 / R_2)' },
      sum: {
        question: 'What does the supply give with 620 Ω and the knob up?',
        gives: ['highest output', 'V'],
        known: {
          V_ref: [2.5, 'V', 'the reference inside'],
          R_1: [2500, 'Ω', 'the knob, all the way up'],
          R_2: [620, 'Ω', 'your resistor'],
        },
        measuredBy: { goal: 'up', within: 0.02 },
      },
      use: 'Compare it with the first goal after the test.',
    },
    {
      id: 'feed',
      title: 'The TIP41C is the strong hand',
      purpose:
        'The power transistor carries the load current, and its base only needs a small part of it: the load current divided by β. One resistor from the raw supply feeds that base **and** the TL431, which takes away what is too much. The TL431 needs 1 mA to work at all.',
      law: { name: 'Feeding base and reference', formula: 'R = (V_C - V_B) / (I_K + I_B)' },
      sum: {
        question: 'Which resistor feeds the base and the judge, even at 12.6 V?',
        gives: ['feed resistor', 'Ω'],
        known: {
          V_C: [15.6, 'V', 'the raw supply in its dips'],
          V_B: [
            13.4,
            'V',
            'at the base: 12.6 V and about 0.7 V, and a little for the sense resistor',
          ],
          I_K: [0.001, 'A', 'for the TL431'],
          I_B: [0.0012, 'A', '120 mA for the load, divided by a β of about 100'],
        },
        choose: 1000,
      },
      use: 'From the plus of the capacitor to the base of the TIP41C, rated for ½ W, because with the output shorted it carries nearly the whole raw voltage. The cathode of the TL431 goes to the same point.',
    },
    {
      id: 'limit',
      title: 'A small resistor watches the current',
      purpose:
        'All the output current passes through the sense resistor and leaves a small voltage across it. Base and emitter of a second transistor are connected to its ends. At about 0.65 V that transistor wakes up and takes the base current away from the TIP41C, so the output current cannot rise any further.',
      law: { name: 'Current limit', formula: 'I_max = V_BE / R' },
      sum: {
        question: 'Which resistor stops at 0.55 A?',
        formula: 'R = V_BE / I_max',
        gives: ['sense resistor', 'Ω'],
        known: {
          V_BE: [0.65, 'V', 'wakes the small transistor'],
          I_max: [0.55, 'A', 'the most that you allow'],
        },
        choose: 1.2,
      },
      use: 'Give it a power rating of 1 W. At the limit it makes about 0.65 V × 0.55 A = 0.36 W of heat.',
    },
    {
      id: 'heat',
      title: 'The heat sink is part of the circuit',
      purpose:
        'In a short circuit, the TIP41C has the whole raw voltage across it **and** the limit current through it. All of that becomes heat. Heat flows like current: temperature is the push, power is the flow, and the way out has a resistance, in kelvin per watt.',
      law: { name: "Ohm's law for heat", formula: 'T = T_air + P * R_th' },
      sum: {
        question: 'How much heat resistance is allowed in total?',
        formula: 'R_th = (T_max - T_air) / (V_C * I_max)',
        gives: ['from the chip to the air', 'K/W'],
        known: {
          T_max: [150, '°C', 'the most that the chip can take'],
          T_air: [25, '°C', 'the air'],
          V_C: [18, 'V', 'the raw supply'],
          I_max: [0.54, 'A', 'the current limit'],
        },
      },
      use: 'About 2 K/W of that are inside the TIP41C already. Without a heat sink, the case adds around 60. A heat sink of 5 K/W leaves a good margin: set "Heat path, case to air" to it.',
    },
  ],
};
