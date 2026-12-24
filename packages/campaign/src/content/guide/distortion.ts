import type { Guide } from '../../model/types.ts';
import { voltage } from '../bench.ts';

export const distortion: Record<string, Guide> = {
  'clip-the-tops': {
    steps: [
      {
        id: 'diodes',
        title: 'A lid for the wave',
        why: 'Below 0.4 V a diode is asleep. A little above 0.5 V it lets through whatever comes. From the signal to ground, it is a **lid** at a fixed height.',
        guess: {
          question: 'One diode is a lid for the upper half. What limits the lower half?',
          options: ['The same diode', 'A second one, turned around', 'Nothing can'],
          right: 1,
          because: 'Each looks in one direction, so it takes one for each half.',
        },
        sum: false,
      },
      {
        id: 'resistor',
        title: 'Who takes the rest?',
        why: 'The guitar pushes up to 3 V, and the lid stops at 0.6 V. A resistor in line takes the difference and sets the current.',
        take: [
          { part: 'r', as: 'in line', at: { x: 6, y: -6 } },
          { part: 'd1', as: 'for the upper half', at: { x: 12, y: 0 }, rotation: 90 },
          {
            part: 'd2',
            as: 'for the lower half',
            at: { x: 17, y: 0 },
            rotation: 0,
          },
        ],
        act: 'The resistor goes in line, and the first diode from the signal down to ground.',
        yours: {
          wires: [
            ['input.a', 'd2.cathode'],
            ['d2.anode', 'ground.gnd'],
          ],
          ask: 'The first diode is a lid for the upper half. Which way round does the second one go, so that it stops **the lower half**?',
          because:
            'When the signal goes below zero, current comes up from ground through this diode.',
        },
      },
      {
        id: 'height',
        title: 'Predict the height of the lid',
        why: 'The voltage of a diode follows from its current, but hardly changes with it. Ten times the current adds only 0.1 V. The two constants are from the data sheet.',
      },
    ],
    meaning: {
      top: {
        low: 'The wave stops too early, or hardly arrives. Nothing but diodes may lead to ground.',
        high: 'Nothing stops the upper half at 0.6 V. One diode has to point from the signal to ground, and only one in a row.',
      },
      bottom: {
        low: 'Nothing stops the lower half. A second diode has to point the other way, from ground to the signal.',
        high: 'The lower half stops too early, or hardly arrives. Nothing but diodes may lead to ground.',
      },
      quiet: {
        high: 'Quiet notes are bent too. The resistor in line is so large that even the tiny current of a sleeping diode matters.',
      },
      gives: {
        high: 'The diodes let through whatever comes. Only the resistor in line holds the current back, so it has to be larger, or it is missing.',
      },
      'fuzz/loud': {
        low: 'The edges are not steep enough yet. The further the wave would like to go above the lid, the steeper it crosses the gap. So lose less of it on the way.',
      },
    },
    again: {
      story:
        'In place of the diodes with their 0.6 V, you take red LEDs, which hold 1.7 V. A strong pickup gives peaks of 5 V and has 6 kΩ inside. At most 0.3 mA shall flow. Which resistor goes in line?',
      sum: {
        question: 'Which resistor limits the current to 0.3 mA?',
        formula: 'R = (V_in - V_D) / I - R_S',
        gives: ['resistor in line', 'Ω'],
        known: {
          V_in: [5, 'V', 'peak of the pickup'],
          V_D: [1.7, 'V', 'where the lid sits'],
          I: [0.0003, 'A', 'the most that shall flow'],
          R_S: [6000, 'Ω', 'inside the pickup'],
        },
      },
      decoys: [[0.6, 'V']],
      because:
        'Another lid, the same idea: what is above it has to stay in the resistances. The one inside the pickup already does a part.',
    },
  },
  'clip-one-side': {
    steps: [
      {
        id: 'single',
        title: 'One diode for the upper side',
        why: 'The upper side works as before: one diode from the signal to ground, and a resistor in line that takes the rest.',
        take: [
          { part: 'r', as: 'in line', at: { x: 6, y: -12 } },
          { part: 'd1', as: 'for the upper side', at: { x: 12, y: -4 }, rotation: 90 },
        ],
        act: 'The diode points from the signal down to ground.',
      },
      {
        id: 'row',
        title: 'Two in a row for the lower side',
        why: 'In a row, the same current passes both, and each keeps its voltage. So the voltages **add up**, and the lid sits twice as far from zero.',
        take: [
          { part: 'd2', as: 'at the signal', at: { x: 17, y: -8 }, rotation: 270 },
          { part: 'd3', as: 'below it, at ground', at: { x: 17, y: -2 }, rotation: 270 },
        ],
        act: 'Both point up. One hangs on the signal, the other stands on ground.',
        yours: {
          wires: [['d2.anode', 'd3.cathode']],
          ask: 'One diode holds 0.6 V. How do you join these two, so that their voltages **add up**?',
          because: 'The same current has to pass both, and each keeps its own voltage.',
        },
      },
    ],
    meaning: {
      top: {
        low: 'The upper side stops too early. Nothing but a diode may lead to ground.',
        high: 'The upper side has no lid at 0.6 V. A single diode has to point from the signal to ground.',
      },
      bottom: {
        low: 'The lower side goes too far. Two diodes in a row stop it at about −1.1 V, and an LED at −1.7 V. Both have to point toward the signal.',
        high: 'The lower side stops too early, like the upper one. It takes two diodes in a row there, or an LED.',
      },
      quiet: {
        high: 'Quiet notes are bent too. The resistor in line is so large that even the tiny current of a sleeping diode matters.',
      },
      gives: {
        high: 'The diodes let through whatever comes. Only the resistor in line holds the current back, so it has to be larger, or it is missing.',
      },
      'further/bottom': {
        high: 'It takes a higher lid: three diodes in a row, or a single red LED.',
      },
    },
    again: {
      story:
        'You want a lid at about 2.1 V and only have ordinary diodes. Each keeps 0.53 V, and your signal peaks at 5 V. Where does a row of 4 stop the wave?',
      sum: {
        question: 'Where does a row of 4 diodes stop the wave?',
        formula: 'V = n * V_D',
        gives: ['height of the lid', 'V'],
        known: {
          n: [4, '', 'diodes in the row'],
          V_D: [0.53, 'V', 'what each one keeps'],
        },
      },
      decoys: [[5, 'V']],
      because:
        'How loud you play changes how much is cut off, but not where. The lid only depends on the diodes.',
    },
  },
  'bend-it-softly': {
    steps: [
      {
        id: 'gain',
        title: 'Lift the quiet notes',
        why: 'For quiet notes this is the amplifier from "Gain you can trust": part of the output comes back to the − input, and two resistors set the gain.',
        take: [
          { part: 'u', as: 'op-amp', at: { x: 18, y: -8 } },
          {
            part: 'r2',
            as: 'from the output to −',
            name: 'R2',
            at: { x: 18, y: -14 },
            rotation: 180,
          },
          { part: 'r1', as: 'from − to ground', name: 'R1', at: { x: 12, y: -4 }, rotation: 90 },
        ],
        act: 'The guitar goes to the + input. The op-amp needs both supplies.',
      },
      {
        id: 'diodes',
        title: 'Bend the loud ones',
        why: 'Across R2, two diodes wake up as soon as a note gets loud. Then they take over from R2, and the gain falls **gradually**. The output is the guitar plus the voltage of a diode, so it never goes quite flat.',
        take: [
          { part: 'd1', as: 'for the upper half', at: { x: 18, y: -18 }, rotation: 180 },
          { part: 'd2', as: 'for the lower half', at: { x: 18, y: -21 } },
        ],
        act: 'The two lie one each way round.',
        yours: {
          wires: [
            ['d1.cathode', 'u.in-'],
            ['d2.anode', 'u.in-'],
          ],
          ask: 'Both diodes hang on the output, one each way round. Where do their free ends go, so that they turn down **the gain**, not the output?',
          because:
            'Beside R2, they make its resistance smaller for loud notes. To ground, they would cut the output off hard.',
        },
      },
      {
        id: 'quiet',
        title: 'Predict the quiet note',
        why: 'At 10 mV the diodes sleep, so only the two resistors count.',
      },
    ],
    meaning: {
      boost: {
        low: 'Quiet notes get too little gain. The resistor from the output to the − input has to be at least 19 times the one to ground.',
      },
      limit: {
        high: 'Nothing stops the loud notes. Two diodes belong across the resistor from the output to the − input, one each way round.',
      },
      soft: {
        low: 'The loud note is not bent. The diodes sleep, because the gain is too small, or they are not across the feedback resistor.',
        high: 'The edges are hard. Diodes from the output to ground cut the wave off. In the feedback they bend it.',
      },
      'tight/low': {
        low: 'Hardly any bass is left. The capacitor in line with the resistor to ground is too small, or it blocks the whole signal.',
        high: 'Low notes get as much gain as the others. A small capacitor between the resistor to ground and ground itself takes it away from them.',
      },
    },
    again: {
      story:
        'A bass player wants a gain of 48, with 1 kΩ from the − input to ground. The next device has 10 kΩ. Which R2 goes from the output to the − input?',
      sum: {
        question: 'Which R2 gives a gain of 48?',
        formula: 'R_2 = (G - 1) * R_1',
        gives: ['from the output to the − input', 'Ω'],
        known: {
          G: [48, '', 'the gain for quiet notes'],
          R_1: [1000, 'Ω', 'from the − input to ground'],
        },
      },
      decoys: [[10_000, 'Ω']],
      because:
        'The next device does not enter: the op-amp makes up for it. With more gain, softer notes already reach the diodes.',
    },
  },
  glow: {
    steps: [
      {
        id: 'cathode',
        title: 'Let the tube find its rest',
        why: 'In a tube, the **grid** steers the current from cathode to plate. It has to be about 1.2 V below the cathode. A resistor lifts the cathode with the tube’s own current, so it finds its balance.',
        take: [
          { part: 'v', as: 'the tube', at: { x: 18, y: -10 } },
          {
            part: 'cathode',
            as: 'from the cathode to ground',
            name: 'RK',
            at: { x: 18, y: -3 },
            rotation: 90,
          },
        ],
        act: 'The grid goes to the guitar.',
      },
      {
        id: 'plate',
        title: 'Turn current into voltage',
        why: 'As with a transistor, a resistor on top turns the current into a voltage. At rest, the plate needs room above and below.',
        take: [
          {
            part: 'plate',
            as: 'from the supply to the plate',
            name: 'RP',
            at: { x: 18, y: -16 },
            rotation: 90,
          },
          {
            part: 'leak',
            as: 'from the grid to ground',
            name: 'RG',
            at: { x: 13, y: -5 },
            rotation: 90,
          },
        ],
        act: 'The resistor at the grid holds it at zero when no guitar is plugged in.',
        watch: {
          about: 'At the plate, at rest',
          signal: voltage('v.plate', 'ground.gnd'),
          expect: 170,
          far: 'Look at the cathode first. It should be 1.2 V above ground.',
        },
      },
      {
        id: 'coupling',
        title: 'Keep 170 V to yourself',
        why: 'The next stage must never see the voltage of the plate. A capacitor holds it back and lets the wave through. It has to **withstand** the full supply, so take one for 400 V.',
        take: [{ part: 'out', as: 'to the next stage', at: { x: 23, y: -13 } }],
        act: 'Its other end goes to the next stage.',
        watch: {
          about: 'Steady voltage at the next stage',
          signal: voltage('input.a', 'input.b'),
          expect: 0,
          goal: 'safe',
          far: 'The only way from the plate has to lead through the capacitor.',
        },
        yours: {
          wires: [['v.plate', 'out.a']],
          ask: 'The capacitor leads to the next stage. Where is the **large** wave that it should take along?',
          because:
            'The current through the tube makes the wave at the plate, across the resistor on top.',
        },
      },
      {
        id: 'gain',
        title: 'Predict the gain',
        why: 'The tube could amplify 100 times. It loses a part in its own resistance, and another because the cathode moves along with the wave.',
      },
    ],
    meaning: {
      gain: {
        low: 'The tube amplifies too little. A larger resistor at the plate gives more, as long as the plate rests near the middle.',
      },
      clean: {
        high: 'Even quiet notes are bent, so the tube rests at the wrong place. The grid should be about 1.2 V below the cathode.',
      },
      bent: {
        low: 'A loud note should run into the limits of the tube. It does not, so the gain is too small.',
      },
      safe: {
        low: 'A steady voltage reaches the next stage. The only way there has to lead through a capacitor.',
        high: 'The voltage of the plate reaches the next stage. The only way there has to lead through a capacitor.',
      },
      'gain/gain': {
        low: 'The cathode moves along with the wave and works against it. A large capacitor beside its resistor keeps it still.',
      },
    },
    again: {
      story:
        'Another amplifier runs its tube from 300 V. Its plate resistor is 220 kΩ, and at rest 0.6 mA flows. The cathode rests at 1.5 V. Where does the plate rest?',
      sum: {
        question: 'Where does the plate rest?',
        formula: 'V_P = V_S - I * R_P',
        gives: ['plate at rest', 'V'],
        known: {
          V_S: [300, 'V', 'the supply'],
          I: [0.0006, 'A', 'the resting current'],
          R_P: [220_000, 'Ω', 'the plate resistor'],
        },
      },
      decoys: [[1.5, 'V']],
      because:
        'The resistor takes 132 V, and the plate gets the rest. It is the same sum as for the collector of a transistor, only at voltages that can kill.',
    },
  },
  'build-overdrive': {
    steps: [
      {
        id: 'half',
        title: 'Half the battery is the new zero',
        why: 'The wave goes both ways, and below ground there is nothing. Two equal resistors make a point in the middle to swing around, and a capacitor keeps it still.',
        sum: {
          question: 'With 10 kΩ each, how much current do they take from the battery?',
          formula: 'I = V / (2 * R)',
          gives: ['through both resistors', 'A'],
          known: {
            V: [9, 'V', 'the battery'],
            R: [10_000, 'Ω', 'each of the two'],
          },
        },
        take: [
          {
            part: 'top',
            as: 'from the battery to the middle',
            name: 'Rtop',
            at: { x: 11, y: -17 },
            rotation: 90,
          },
          {
            part: 'bottom',
            as: 'from the middle to ground',
            name: 'Rbottom',
            at: { x: 11, y: -9 },
            rotation: 90,
          },
          { part: 'half', as: 'keeps the middle still', at: { x: 14, y: -9 }, rotation: 90 },
        ],
        act: 'The capacitor goes from the middle to ground.',
        watch: {
          about: 'In the middle',
          signal: voltage('top.b', 'ground.gnd'),
          expect: 4.5,
          far: 'The two equal resistors go in a row from the battery to ground.',
        },
      },
      {
        id: 'input',
        title: 'Let the guitar in',
        why: 'The + input rests at the middle, through 1 MΩ, which hardly loads the pickup. The capacitor in front keeps the 4.5 V away from the guitar. Together they make a high-pass filter.',
        take: [
          { part: 'u', as: 'op-amp', at: { x: 24, y: -4 } },
          {
            part: 'bias',
            as: 'holds the + input',
            name: 'Rbias',
            at: { x: 5, y: -9 },
            rotation: 90,
          },
          { part: 'in', as: 'from the guitar to the + input', at: { x: 4, y: -4 } },
        ],
        act: 'The op-amp runs from the battery: V+ to its plus, V− to ground.',
        watch: {
          about: 'At the + input, at rest',
          signal: voltage('u.in+', 'ground.gnd'),
          expect: 4.5,
          far: 'The 1 MΩ goes to the middle, and the guitar only to its capacitor.',
        },
        yours: {
          wires: [['bias.a', 'top.b']],
          ask: 'The resistor at the + input tells it where to rest. Where does the other end go, so that the wave has room **both ways**?',
          because: 'At half the battery, the wave can swing up and down by the same amount.',
        },
      },
      {
        id: 'drive',
        title: 'Drive is a gain that you can turn',
        why: 'The knob takes the place of R2. Across it lie two diodes, as in "Bend it softly". Down, the gain is one and they sleep. Up, even a soft touch wakes them.',
        take: [
          { part: 'd1', as: 'across Drive', at: { x: 20, y: -16 }, rotation: 180 },
          { part: 'd2', as: 'across Drive, turned around', at: { x: 20, y: -19 } },
          {
            part: 'r1',
            as: 'from the − input down',
            name: 'R1',
            at: { x: 17, y: -5 },
            rotation: 180,
          },
        ],
        act: 'End A of Drive goes to the output, and its wiper to the − input.',
      },
      {
        id: 'bass',
        title: 'One capacitor, two jobs',
        why: 'Between R1 and ground, it blocks steady current, so that the 4.5 V are not amplified too. And it decides how low the full gain reaches.',
        take: [{ part: 'c1', as: 'from R1 to ground', at: { x: 13, y: 1 }, rotation: 90 }],
        act: 'R1 has no other way to ground.',
        watch: {
          about: 'At the output of the op-amp, at rest',
          signal: voltage('u.out', 'ground.gnd'),
          expect: 4.5,
          far: 'If it sticks near 0 or 9 V, the steady part is amplified. R1 may only reach ground through its capacitor.',
        },
      },
      {
        id: 'level',
        title: 'Level divides the output',
        why: 'The bent wave always has about the same height. Level is a divider that passes on a share **p** of it. The capacitor in front removes the 4.5 V.',
        take: [{ part: 'out', as: 'from the op-amp to Level', at: { x: 31, y: -4 } }],
        act: 'End B to the capacitor, end A to ground, and the wiper to the amplifier.',
        watch: {
          about: 'Steady voltage at the amplifier',
          signal: voltage('input.a', 'input.b'),
          expect: 0,
          goal: 'centred',
          far: 'The only way from the op-amp to Level has to lead through the capacitor.',
        },
      },
    ],
    meaning: {
      clean: {
        high: 'With Drive down, the diodes should sleep. The knob has to reach zero between the output and the − input.',
      },
      alive: {
        low: 'Even with Drive down, the guitar should come through as it is. Follow the wave: capacitor, + input, output, capacitor, Level.',
      },
      driven: {
        low: 'With Drive up, the diodes should wake up. They belong across the knob, one each way round, and the gain has to be large. A smaller resistor from the − input down gives more.',
      },
      loud: {
        low: 'The bent wave is too small. If the diodes lie from the output to ground, they take too much. They belong across Drive.',
      },
      silent: {
        high: 'With Level down, its wiper should touch ground. End A of Level goes there.',
      },
      centred: {
        low: 'A steady voltage reaches the amplifier. The only way there has to lead through a capacitor.',
        high: 'The 4.5 V in the middle reach the amplifier. The only way there has to lead through a capacitor.',
      },
      'battery/current': {
        high: 'Two things take current all the time: the op-amp, and the two resistors at the middle. Look up how much each op-amp needs, and take larger resistors.',
      },
    },
    again: {
      story:
        'You want a pedal for metal, with a gain of 201. Drive has 500 kΩ, and Level 100 kΩ. Which R1 goes from the − input down?',
      sum: {
        question: 'Which R1 gives a gain of 201 with Drive up?',
        formula: 'R_1 = R_drive / (G - 1)',
        gives: ['from the − input down', 'Ω'],
        known: {
          R_drive: [500_000, 'Ω', 'Drive, all the way up'],
          G: [201, '', 'the most that you want'],
        },
      },
      decoys: [[100_000, 'Ω']],
      because:
        'Level comes later and only divides. How hard the diodes are driven is decided by Drive and R1.',
    },
  },
};
