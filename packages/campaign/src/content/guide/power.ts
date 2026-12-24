import type { Guide } from '../../model/types.ts';
import { voltage } from '../bench.ts';

const load = voltage('load.a', 'load.b');

export const power: Record<string, Guide> = {
  'one-way-only': {
    steps: [
      {
        id: 'diode',
        title: 'A valve for current',
        why: 'A **diode** lets current through in one direction only. While it conducts, it keeps about 0.7 V for itself.',
        guess: {
          question: 'What does the load get while the wave is below zero?',
          options: ['The same wave, turned upward', 'Nothing', 'Half of the voltage'],
          right: 1,
          because: 'The valve is shut then. One diode throws half of the wave away.',
        },
        take: [{ part: 'd', as: 'in line', at: { x: 10, y: -6 } }],
        act: 'The stripe is the side where current comes out.',
        watch: {
          about: 'At the load, on average',
          signal: load,
          expect: 2.8,
          far: 'If it is below zero, the diode points the wrong way.',
        },
        yours: {
          wires: [
            ['mains.out', 'd.anode'],
            ['d.cathode', 'load.a'],
          ],
          ask: 'Which way round does the diode go in line, so that current can only flow **to the load**?',
          because:
            'Current enters at the anode and leaves at the stripe. The other way round, the load would get the lower halves.',
        },
      },
      {
        id: 'load',
        title: 'How much must it carry?',
        why: 'The diode decides **when** current flows. How much flows is up to the voltage and the load, and the diode has to stand it.',
      },
    ],
    meaning: {
      positive: {
        low: 'The load still gets the lower half of the wave. The only way there has to lead through the diode.',
      },
      peak: {
        low: 'Too much is lost on the way. One diode costs 0.7 V. If you get almost nothing, it points the wrong way round.',
      },
      'both-halves/mean': {
        low: 'With half of the wave thrown away, more than 3 V is not possible. Four diodes can turn the lower half upward.',
      },
    },
    again: {
      story:
        'A bell transformer peaks at 14 V. In place of an ordinary diode with its 0.7 V, you take a Schottky type, which only keeps 0.4 V. How high do the peaks at the load get?',
      sum: {
        question: 'How high do the peaks get?',
        formula: 'V_peak = V_in - V_D',
        gives: ['peak at the load', 'V'],
        known: {
          V_in: [14, 'V', 'peak of the transformer'],
          V_D: [0.4, 'V', 'what this diode keeps'],
        },
      },
      decoys: [[0.7, 'V']],
      because:
        'At a low voltage, the few tenths that a diode keeps matter. That is why Schottky diodes are popular in small supplies.',
    },
  },
  'fill-the-gaps': {
    steps: [
      {
        id: 'load',
        title: 'What must last through the gap?',
        why: 'Between two peaks the diode is shut, and nothing arrives. The load goes on taking current, so something has to **store** it.',
      },
      {
        id: 'capacitor',
        title: 'A store of charge',
        why: 'A capacitor fills up at each peak and feeds the load in between. The more current, the longer the gap and the smaller the capacitor, the further it sinks. This is the **ripple**.',
        take: [
          { part: 'd', as: 'stripe toward the load', at: { x: 10, y: -6 } },
          {
            part: 'c',
            as: 'feeds the load in the gaps',
            at: { x: 19, y: 0 },
            rotation: 90,
          },
        ],
        act: 'The diode goes in line.',
        watch: {
          about: 'At the load, on average',
          signal: load,
          expect: 15.8,
          far: 'If it is about 5 V, the capacitor is not connected to both ends of the load.',
        },
        yours: {
          wires: [['c.plus', 'load.a']],
          ask: 'The capacitor has to feed the load while the diode is shut. On which side of the diode does its plus go?',
          because:
            'Behind the diode, its charge can only go to the load. In front of it, the transformer would take it back.',
        },
      },
      {
        id: 'ripple',
        title: 'Predict the ripple',
        why: 'You wanted 435 µF and took the next larger one. So the ripple gets a little smaller than planned.',
      },
    ],
    meaning: {
      floor: {
        low: 'Between the peaks, the voltage sinks too far. A larger capacitor lasts longer. If it goes down to zero, there is none across the load.',
      },
      ripple: {
        high: 'The capacitor empties too much from one peak to the next. Twice the capacitor makes half the ripple.',
      },
      'smooth/ripple': {
        high: 'Either take more capacitor, or refill it twice as often: a bridge of four diodes uses both halves of the wave.',
      },
    },
    again: {
      story:
        'An amplifier takes 0.5 A from a supply with a bridge, so the capacitor is refilled every 0.01 s. At 24 V, the ripple may be 2 V. Which capacitor?',
      sum: {
        question: 'Which capacitor keeps the ripple at 2 V?',
        formula: 'C = I * t / ΔV',
        gives: ['capacitance', 'F'],
        known: {
          I: [0.5, 'A', 'what the amplifier takes'],
          t: [0.01, 's', 'from one refill to the next'],
          ΔV: [2, 'V', 'the ripple that is allowed'],
        },
      },
      decoys: [[24, 'V']],
      because:
        'Only how far the voltage may sink counts, not how high it is. Now you know why amplifiers have such big cans.',
    },
  },
  'hold-a-voltage': {
    steps: [
      {
        id: 'load',
        title: 'Begin with the load',
        why: 'A **Zener diode** lets current through backwards, as soon as there are 5.1 V across it. Beside the load, it holds this voltage. What the load does not take, the Zener does.',
      },
      {
        id: 'resistor',
        title: 'Someone has to take the difference',
        why: 'The supply wanders from 10 to 14 V, and the load should not notice. The resistor in line takes the difference. At 10 V the least current arrives, and it still has to do for the load **and** the Zener.',
        take: [
          { part: 'r', as: 'in line', at: { x: 8, y: -6 } },
          { part: 'z', as: 'across the load', at: { x: 15, y: -1 } },
        ],
        act: 'The resistor goes in line.',
        watch: {
          about: 'At the load',
          signal: load,
          expect: 5.1,
          far: 'With 0.7 V the Zener is the wrong way round. With more than 6 V it is not connected.',
        },
        yours: {
          wires: [
            ['z.cathode', 'load.a'],
            ['z.anode', 'ground.gnd'],
          ],
          ask: 'Which way round does the Zener go across the load, so that it lets current through **only at 5.1 V**?',
          because:
            'It works backwards, with the stripe at the plus. The other way round, it would be a plain diode and hold just 0.7 V.',
        },
      },
      {
        id: 'heat',
        title: 'Now the other extreme',
        why: 'At 14 V there is plenty of current. The question is whether the resistor stays cool. An ordinary one can take 0.25 W.',
      },
    ],
    meaning: {
      low: {
        low: 'At 10 V too little current arrives, and the Zener falls asleep. The resistor does not have the whole 10 V: the load needs its 5.1 V, so 4.9 V are left. They have to push enough for the load and the Zener, so the resistor has to be smaller. With about 0.7 V, the Zener is the wrong way round.',
        high: 'Nothing holds the voltage. The Zener belongs across the load, with its stripe on top.',
      },
      high: {
        low: 'The load gets too little, even with 14 V. The resistor in line is far too large, or the Zener is the wrong way round.',
        high: 'Nothing holds the voltage. The Zener belongs across the load, with its stripe on top.',
      },
      'heavy/heavy': {
        low: 'The heavy load takes everything, and nothing is left for the Zener. A smaller resistor lets more through. Check its heat at 14 V, though.',
        high: 'Nothing holds the voltage. The Zener belongs across the load, with its stripe on top.',
      },
    },
    again: {
      story:
        'A car battery wanders between 11 V and 15 V. A sensor needs 9.1 V and takes 10 mA. Leave 5 mA for the Zener at the worst moment. Which resistor?',
      sum: {
        question: 'Which resistor still feeds both at the worst moment?',
        formula: 'R = (V_min - V_Z) / (I_L + I_Z)',
        gives: ['resistor in line', 'Ω'],
        known: {
          V_min: [11, 'V', 'the least that the battery gives'],
          V_Z: [9.1, 'V', 'what the sensor needs'],
          I_L: [0.01, 'A', 'for the sensor'],
          I_Z: [0.005, 'A', 'for the Zener'],
        },
      },
      decoys: [[15, 'V']],
      because:
        'The lowest voltage decides about the resistor. The highest one decides how warm everything gets.',
    },
  },
  'keep-it-steady': {
    steps: [
      {
        id: 'load',
        title: 'What does it take?',
        why: 'Asleep, the computer hardly takes anything. Awake, it takes a hundred times as much. One fixed resistor could never suit both.',
      },
      {
        id: 'headroom',
        title: 'Leave it some room',
        why: 'A **regulator** adapts by itself and drops whatever is too much. But it can only take away. It needs an input at least **2 V above** its output, even at the lowest moment.',
        take: [{ part: 'u', as: 'regulator', at: { x: 13, y: -6 } }],
        act: 'In goes to the raw supply, and out to the computer.',
        watch: {
          about: 'At the computer',
          signal: load,
          expect: 5,
          far: 'Compare the three legs: in, ground, out.',
        },
        yours: {
          wires: [['u.common', 'ground.gnd']],
          ask: 'The regulator holds 5 V between two of its legs. The computer sits on one of them. Which leg does it **count from**, and where does that one go?',
          because:
            'The 5 V are counted from this leg. Lift it by one volt, and the output rises by one volt.',
        },
      },
      {
        id: 'heat',
        title: 'Where does the rest go?',
        why: 'The same current goes in and comes out, but at a lower voltage. The power that is missing turns into **heat**.',
      },
    ],
    meaning: {
      asleep: {
        low: 'The regulator does not get enough, or its legs are mixed up. It needs 7 V at its input.',
        high: 'The voltage goes past the regulator. The only way to the computer has to lead through it, and its middle leg has to reach ground.',
      },
      busy: {
        low: 'With the full load, the voltage gives in. That is what a divider or a Zener does here. Let a regulator do it.',
        high: 'The voltage goes past the regulator. The only way to the computer has to lead through it.',
      },
      ripple: {
        high: 'The waves of the raw supply still reach the computer. A regulator takes them away, as long as its input never falls below 7 V.',
      },
      'calm/ripple': {
        high: 'In the dips, the input falls below 7 V and the regulator loses its grip. A large capacitor at its input fills the dips.',
      },
    },
    again: {
      story:
        'You supply a 12 V fan from 18 V, through a regulator. The fan takes 0.3 A, and the regulator could give 1 A. How much heat does the regulator make?',
      sum: {
        question: 'How much heat does the regulator make?',
        formula: 'P = (V_in - V_out) * I',
        gives: ['heat in the regulator', 'W'],
        known: {
          V_in: [18, 'V', 'at its input'],
          V_out: [12, 'V', 'at its output'],
          I: [0.3, 'A', 'through it'],
        },
      },
      decoys: [[1, 'A']],
      because:
        'The 6 V in between, times the current. That is enough to burn your finger, so this regulator wants a heat sink.',
    },
  },
  'build-bench-supply': {
    steps: [
      {
        id: 'reservoir',
        title: 'Turn the wave into a store',
        why: 'Four diodes turn both halves of the wave upward, and a capacitor fills the gaps. You know both from the last challenges. This time a refill comes every 10 ms.',
        take: [
          { part: 'd1', as: 'bridge, upper left', at: { x: 6, y: -7 } },
          { part: 'd2', as: 'bridge, upper right', at: { x: 6, y: -3 } },
          { part: 'd3', as: 'bridge, lower left', at: { x: 6, y: 3 }, rotation: 180 },
          { part: 'd4', as: 'bridge, lower right', at: { x: 6, y: 7 }, rotation: 180 },
          { part: 'c', as: 'the store, for 35 V', at: { x: 12, y: 0 }, rotation: 90 },
        ],
        act: 'Two stripes point at the plus of the capacitor. The other two diodes lead from its minus back to the transformer.',
        watch: {
          about: 'Across the store',
          signal: voltage('c.plus', 'c.minus'),
          expect: 18.4,
          far: 'All stripes have to point toward the plus of the capacitor, seen from its minus.',
        },
      },
      {
        id: 'reference',
        title: 'A judge that knows 2.5 V',
        why: 'The **TL431** compares its third leg with exactly 2.5 V. Knob and R2 show it a fixed share of the output. If that share is too large, it holds the output back.',
        take: [
          { part: 'judge', as: 'the judge', at: { x: 17, y: -6 }, mirrored: true },
          {
            part: 'r',
            as: 'from the third leg to ground',
            name: 'R2',
            at: { x: 22, y: -3 },
            rotation: 90,
          },
        ],
        act: 'The wiper of the knob and the upper end of R2 meet at the third leg.',
      },
      {
        id: 'feed',
        title: 'A strong hand',
        why: 'The judge is too weak to carry the load. A power transistor does that, as a follower. One resistor feeds its base, and the judge takes away what is too much.',
        take: [
          {
            part: 'q',
            as: 'power transistor, on a heat sink',
            at: { x: 17, y: -20 },
            rotation: 270,
          },
          {
            part: 'feed',
            as: 'from the store to its base',
            name: 'RB',
            at: { x: 14, y: -15 },
            rotation: 90,
          },
        ],
        act: 'Collector to the store. Base, judge and resistor meet at one point.',
      },
      {
        id: 'limit',
        title: 'And a limit',
        why: 'All of the output current goes through a small resistor. At 0.65 V across it, a second transistor wakes up and takes the base current away from the first. So a short circuit does no harm.',
        take: [
          { part: 'sense', as: 'in line with the output', name: 'RS', at: { x: 25, y: -20 } },
          {
            part: 'limit',
            as: 'watches over it',
            at: { x: 22, y: -16 },
            rotation: 270,
            mirrored: true,
          },
        ],
        act: 'Its base and emitter go to the two ends of the small resistor.',
        watch: {
          about: 'At the output, with the knob in the middle',
          signal: load,
          expect: 7.5,
          far: 'Check the third leg of the TL431 first. It should be at 2.5 V.',
        },
        yours: {
          wires: [['limit.collector', 'q.base']],
          ask: 'When too much flows, the small transistor wakes up. Where does its collector go, so that it **takes away** what keeps the power transistor open?',
          because:
            'It takes the current that would go into the base. Without it, the power transistor closes.',
        },
      },
      {
        id: 'output',
        title: 'Predict the highest voltage',
        why: 'The knob goes up to 2.5 kΩ. Neither the transistor nor the load is in the formula, because the judge makes up for them.',
      },
    ],
    meaning: {
      up: {
        low: 'If the voltage stops short of 12 V, look at the third leg of the TL431. The resistor from there to ground is too large, or the store dips too far.',
      },
      ripple: {
        high: 'The waves of the store come through. Either it dips too low for the regulator, because a diode is missing or the capacitor is too small, or nobody compares the output.',
      },
      down: {
        low: 'Hardly anything comes out. The base of the power transistor gets no current, or the TL431 is the wrong way round.',
        high: 'The knob does not reach the TL431. With the knob down, its third leg has to sit directly at the output.',
      },
      short: {
        low: 'Nothing comes out at all. Follow the current from the store through the power transistor and the small resistor.',
        high: 'Nothing limits the current. The small resistor has to be in line with all of it, with base and emitter of the second transistor at its ends. A smaller resistance allows more current.',
      },
      'clean/ripple': {
        high: 'The ripple of the store gets into the base through the feed resistor. Quiet that place with a capacitor, or split the resistor and hold its middle still.',
      },
    },
    again: {
      story:
        'You build a second supply for 5 V, again with the 2.5 V of a TL431 and a limit that acts at 0.65 V. R2 is 4.7 kΩ this time. Which R1 goes from the output to the third leg?',
      sum: {
        question: 'Which R1 gives 5 V?',
        formula: 'R_1 = R_2 * (V_out / V_ref - 1)',
        gives: ['from the output to the third leg', 'Ω'],
        known: {
          R_2: [4700, 'Ω', 'from the third leg to ground'],
          V_out: [5, 'V', 'what you want'],
          V_ref: [2.5, 'V', 'what the judge knows'],
        },
      },
      decoys: [[0.65, 'V']],
      because:
        'Half of the output is just 2.5 V, so both resistors are equal. The judge only ever sees the share, never the output itself.',
    },
  },
};
