import type { Guide } from '../../model/types.ts';
import { voltage } from '../bench.ts';

const output = voltage('load.a', 'load.b');

export const amplifiers: Record<string, Guide> = {
  'small-moves-big': {
    steps: [
      {
        id: 'lamp',
        title: 'Start with what the lamp needs',
        why: 'The lamp will sit between 12 V and the transistor. So whatever the lamp takes, the transistor has to let through.',
      },
      {
        id: 'transistor',
        title: 'A small current opens the way',
        why: 'A current into the **base** lets one up to β times larger flow from **collector** to **emitter**. β differs from one transistor to the next, so give the base three times the minimum. Then it opens fully, whatever you got.',
        take: [{ type: 'npn', preset: 'S8050', as: 'transistor' }],
        act: 'Collector to the lower end of the lamp, emitter to ground. The base comes next.',
      },
      {
        id: 'resistor',
        title: 'Protect the base',
        why: 'From base to emitter, a transistor behaves like your LED, only with 0.7 V.',
        guess: {
          question: 'What happens if you connect 3.3 V to it directly?',
          options: [
            'It takes the 3 mA that it needs',
            'It takes as much as it can get',
            'Nothing, 3.3 V are not enough',
          ],
          right: 1,
          because:
            'Above 0.7 V the current shoots up. So a resistor has to take the rest of the voltage and set the current.',
        },
        take: [{ type: 'resistor', params: { resistance: 820 }, as: 'base resistor' }],
        act: 'Put it between the control signal and the base. Then press **Run**.',
        watch: {
          about: 'From the control signal',
          signal: { kind: 'current', into: 'control.minus' },
          expect: 2.6 / 820,
        },
      },
    ],
    meaning: {
      lit: {
        low: 'The transistor does not let enough through. Its base gets too little current and it is only half open, or its legs are in the wrong places: collector to the lamp, emitter to ground.',
      },
      dark: {
        high: 'The lamp finds a way to ground without the control signal. Its lower end may only go to the collector.',
      },
      control: {
        high: 'The base takes too much. Its resistor is too small, or missing.',
      },
      'feather/control': {
        high: 'One transistor cannot do it: 100 mA from 0.2 mA is a gain of 500. Let a first one feed the base of a second.',
      },
    },
    again: {
      story:
        'A microcontroller gives 5 V and should send 2 mA into the base. The base still keeps 0.7 V, and the lamp still runs from 12 V. Which resistor?',
      sum: {
        question: 'Which base resistor gives 2 mA?',
        formula: 'R = (V_in - V_BE) / I_B',
        gives: ['base resistor', 'Ω'],
        known: {
          V_in: [5, 'V', 'what pushes current into the base'],
          V_BE: [0.7, 'V', 'what the base keeps for itself'],
          I_B: [0.002, 'A', 'the current that you want in the base'],
        },
      },
      decoys: [[12, 'V']],
      because:
        'The 12 V belong to the loop of the lamp. The base has a loop of its own, and the transistor lets the small one control the large one.',
    },
  },
  'gain-you-can-trust': {
    steps: [
      {
        id: 'opamp',
        title: 'Make both inputs equal',
        why: 'An op-amp moves its output until its two inputs have the **same voltage**. If only a tenth of the output comes back to the − input, the output has to become ten times the microphone.',
        take: [{ type: 'opamp', preset: 'RC4558', as: 'op-amp' }],
        act: 'Microphone to the + input, output to the recorder. It also needs +9 V at V+ and −9 V at V−.',
      },
      {
        id: 'feedback',
        title: 'Two resistors set the gain',
        why: 'R2 and R1 are a voltage divider from the output to ground. Its middle goes back to the − input. This is **feedback**.',
        take: [
          { type: 'resistor', params: { resistance: 91_000 }, as: 'R2, from the output to −' },
          { type: 'resistor', params: { resistance: 10_000 }, as: 'R1, from − to ground' },
        ],
        act: 'Both meet at the − input. Then press **Run**.',
      },
      {
        id: 'output',
        title: 'Predict the output',
        why: 'You wanted 90 kΩ and took 91 kΩ.',
        guess: {
          question: 'How far off will the 2 V be?',
          options: ['About 1 %', 'About 10 %', 'Hard to say, op-amps differ a lot'],
          right: 0,
          because:
            'Only the ratio of the two resistors counts. What the op-amp itself does drops out, and that is why this gain can be trusted.',
        },
        watch: {
          about: 'At the recorder, from peak to peak',
          signal: output,
          as: 'swing',
          expect: 2.02,
        },
      },
    ],
    meaning: {
      gain: {
        low: 'Too much of the output comes back, so the op-amp is content with less. R2 is too small against R1. With exactly 0.2 V the gain is one, and the resistor to ground is missing.',
        high: 'Too little of the output comes back. R2 is too large against R1. Near 18 V nothing comes back at all, and the output slams from one supply to the other.',
      },
      clean: {
        high: 'The wave is bent. Either it runs into the supplies, because the gain is too high, or the + and − inputs are swapped.',
      },
      'exact/middle': {
        low: 'The ratio is a little below nine. Two resistors in a row come closer than one.',
        high: 'The ratio is a little above nine. Two resistors in a row come closer than one.',
      },
      'exact/high': {
        low: 'At 20 kHz the op-amp runs out of spare gain. Take a faster one, or check the ratio.',
        high: 'The ratio is a little above nine. Two resistors in a row come closer than one.',
      },
    },
    again: {
      story:
        'A keyboard gives 0.5 V, and the next device wants 3.5 V. R1 stays at 10 kΩ, and the supplies stay at 9 V. Which R2?',
      sum: {
        question: 'Which R2 gives 3.5 V?',
        formula: 'R_2 = (V_out / V_in - 1) * R_1',
        gives: ['resistor from the output to the − input', 'Ω'],
        known: {
          V_out: [3.5, 'V', 'what should come out'],
          V_in: [0.5, 'V', 'what goes in'],
          R_1: [10_000, 'Ω', 'the resistor from − to ground'],
        },
      },
      decoys: [[9, 'V']],
      because:
        'The supplies only set how far the output can go. How far it does go is a matter of two resistors.',
    },
  },
  'make-it-bigger': {
    steps: [
      {
        id: 'divider',
        title: 'Hold the transistor halfway open',
        why: 'A wave goes up and down, so the transistor has to rest **in between**, neither closed nor fully open. Two resistors hold its base at a steady voltage for that.',
        take: [
          { type: 'npn', preset: '2N3904', as: 'transistor' },
          { type: 'resistor', params: { resistance: 47_000 }, as: 'from the supply to the base' },
          { type: 'resistor', params: { resistance: 10_000 }, as: 'from the base to ground' },
        ],
        act: 'Put the transistor in the middle of the bench, with room above and below it.',
      },
      {
        id: 'emitter',
        title: 'Set the resting current',
        why: 'The emitter sits 0.65 V below the base, so its voltage is fixed too. A resistor below it then sets a steady current, by plain Ohm’s law.',
        take: [
          { type: 'resistor', params: { resistance: 82 }, as: 'at the emitter' },
          { type: 'resistor', params: { resistance: 680 }, as: 'from there to ground' },
        ],
        act: 'Two in a row make about the right total. You will soon see why it takes two.',
      },
      {
        id: 'collector',
        title: 'Turn current into voltage',
        why: 'The transistor controls a current. The collector resistor **turns it into a voltage**: more current, more drop. At rest, the collector needs room above and below.',
        take: [{ type: 'resistor', params: { resistance: 4700 }, as: 'collector resistor' }],
        act: 'From the supply to the collector. Press **Run**. The supply feeds the transistor and the 0.16 mA of the two base resistors.',
        watch: {
          about: 'From the supply, at rest',
          signal: { kind: 'current', into: 'supply.minus' },
          expect: 0.00138,
        },
      },
      {
        id: 'coupling',
        title: 'Let the wave in and out',
        why: 'The base rests at 1.6 V and the collector at 3.4 V. The pickup and the next stage must not disturb that.',
        guess: {
          question: 'What do you put between them?',
          options: ['A wire', 'A resistor', 'A capacitor'],
          right: 2,
          because:
            'It keeps the steady voltages apart and lets the wave through, as with your music player.',
        },
        sum: false,
        take: [
          { type: 'capacitor', params: { capacitance: 1e-5 }, as: 'from the pickup to the base' },
          {
            type: 'capacitor',
            params: { capacitance: 1e-6 },
            as: 'from the collector to the next stage',
          },
        ],
        act: 'The wave gets through now, but only about six times larger.',
        watch: { about: 'At the next stage, from peak to peak', signal: output, as: 'swing' },
      },
      {
        id: 'gain',
        title: 'Hide a resistor from the wave',
        why: 'The gain is the collector resistor divided by **what the wave meets at the emitter**. A large capacitor across the 680 Ω lets the wave pass around it. What stays is 82 Ω, and 21 Ω inside the transistor.',
        take: [
          {
            type: 'electrolytic-capacitor',
            params: { capacitance: 1e-4 },
            as: 'across the 680 Ω',
          },
        ],
        act: 'Its plus goes toward the transistor. About a fifth less than you worked out arrives, because the pickup loses some of its wave in its own 600 Ω.',
        watch: { about: 'At the next stage, from peak to peak', signal: output, as: 'swing' },
      },
    ],
    meaning: {
      gain: {
        low: 'The gain is the collector resistor divided by what the wave meets at the emitter. If you get about 0.2 V, the wave still meets both emitter resistors, so the large capacitor across the 680 Ω is missing.',
      },
      clean: {
        high: 'The wave is bent. Look where the collector rests: it needs room above and below. It also helps to leave more resistance in the path of the wave at the emitter.',
      },
      centred: {
        low: 'A steady voltage reaches the next stage. The way there has to lead through a capacitor.',
        high: 'The resting voltage of the collector reaches the next stage. The way there has to lead through a capacitor.',
      },
      'clean/clean': {
        high: 'The 21 Ω inside the transistor change with every wave. Let the wave meet more of a real resistor, which does not. You have gain to spare.',
      },
    },
    again: {
      story:
        'Another stage has 10 kΩ at the collector. At the emitter are 100 Ω, then 820 Ω with a large capacitor across them. The transistor adds 25 Ω inside. The wave that goes in is 10 mV. How large does it get?',
      sum: {
        question: 'How large is the wave at the collector?',
        formula: 'V_out = V_in * R_C / (R_E1 + r_e)',
        gives: ['wave at the collector', 'V'],
        known: {
          V_in: [0.01, 'V', 'the wave that goes in'],
          R_C: [10_000, 'Ω', 'the collector resistor'],
          R_E1: [100, 'Ω', 'the emitter resistor that the wave still meets'],
          r_e: [25, 'Ω', 'the resistance inside the transistor'],
        },
      },
      decoys: [[820, 'Ω']],
      because:
        'The 820 Ω help to set the resting current, but the wave goes around them, through the capacitor.',
    },
  },
  'push-harder': {
    steps: [
      {
        id: 'source',
        title: 'See the preamp give in',
        why: 'The preamp makes a wave of 2 V from peak to peak, but it has 1 kΩ **inside**. The headphones have 100 Ω.',
        guess: {
          question: 'You connect them directly. How much arrives?',
          options: ['All of it', 'About half', 'About a tenth'],
          right: 2,
          because:
            'The 1 kΩ and the 100 Ω are a voltage divider again, and the larger share stays inside the preamp.',
        },
        act: 'Try it: one wire from the preamp to the headphones, and **Run**. Then take the wire away again.',
        watch: {
          about: 'At the headphones, from peak to peak',
          signal: output,
          as: 'swing',
          expect: 0.18,
        },
      },
      {
        id: 'follower',
        title: 'Let the supply do the work',
        why: 'Take the output from the **emitter**, and it copies the base, 0.65 V lower. The current comes from the supply. The preamp only feeds the base, so the load looks β times lighter to it.',
        take: [{ type: 'npn', preset: 'S8050', as: 'transistor' }],
        act: 'Preamp to the base, collector to +9 V.',
      },
      {
        id: 'resistor',
        title: 'Something has to pull',
        why: 'The transistor can only push. When the wave goes down, a resistor to −9 V has to **pull**, harder than the 10 mA that the headphones ask for. At the lowest point it has the least voltage left for that.',
        take: [{ type: 'resistor', params: { resistance: 470 }, as: 'emitter resistor' }],
        act: 'From the emitter to −9 V.',
      },
      {
        id: 'capacitor',
        title: 'Keep the steady part out',
        why: 'The emitter rests at −0.65 V, which is bad for headphones. A capacitor blocks it. Against only 100 Ω, it has to be large.',
        take: [{ type: 'capacitor', params: { capacitance: 1e-3 }, as: 'output capacitor' }],
        act: 'From the emitter to the headphones. Then press **Run**. In front of the 16 kΩ that you worked out, the preamp loses only a twentieth.',
        watch: {
          about: 'At the headphones, from peak to peak',
          signal: output,
          as: 'swing',
          expect: 1.88,
        },
      },
    ],
    meaning: {
      strong: {
        low: 'The wave gets smaller on its way. If the preamp drives the headphones itself, its own 1 kΩ keeps nine tenths. Only the base of a transistor or the input of an op-amp may hang on it.',
        high: 'Something amplifies here. A follower only copies: with an op-amp, join the output straight to the − input.',
      },
      clean: {
        high: 'The lower half of the wave is cut off. The resistor to −9 V cannot pull hard enough, so make it smaller.',
      },
      centred: {
        low: 'The −0.65 V of the emitter reach the headphones. Put a large capacitor in between.',
        high: 'A steady voltage reaches the headphones. Put a large capacitor in between.',
      },
      'frugal/current': {
        high: 'Your follower takes its steady current even in silence. An op-amp as a follower pushes and pulls, and only takes what the wave needs.',
      },
    },
    again: {
      story:
        'The supplies are now 12 V each, and the wave has a peak of 2 V. The headphones take 10 mA at the peak, so the resistor should still pull 15 mA at the lowest point. The emitter rests 0.65 V below zero. Which resistor?',
      sum: {
        question: 'Which resistor still pulls 15 mA at the lowest point?',
        formula: 'R = (V_minus - V_BE - V_peak) / I',
        gives: ['emitter resistor', 'Ω'],
        known: {
          V_minus: [12, 'V', 'the negative supply, without its sign'],
          V_BE: [0.65, 'V', 'how far the emitter rests below zero'],
          V_peak: [2, 'V', 'how much lower the wave takes it'],
          I: [0.015, 'A', 'the pull that you need'],
        },
      },
      decoys: [[0.01, 'A']],
      because:
        'Only the voltage that is left across the resistor at the worst moment counts. It has to pull more than the 10 mA of the headphones, or the lower half of the wave is cut off.',
    },
  },
  'build-headphone-amp': {
    steps: [
      {
        id: 'half',
        title: 'Make a new zero',
        why: 'A battery has nothing below ground, but a wave wants to go both ways. So let it rest **in the middle** of the battery.',
        take: [
          {
            type: 'resistor',
            params: { resistance: 10_000 },
            as: 'from the battery to the middle',
          },
          { type: 'resistor', params: { resistance: 10_000 }, as: 'from the middle to ground' },
          {
            type: 'electrolytic-capacitor',
            params: { capacitance: 1e-4 },
            as: 'keeps the middle still',
          },
        ],
        act: 'The capacitor goes from the middle to ground, plus at the middle.',
      },
      {
        id: 'input',
        title: 'Let the phone in',
        why: 'The + input rests at the middle, through 100 kΩ, so that the phone hardly has to work against it. A capacitor keeps the 4.5 V away from the phone.',
        take: [
          { type: 'opamp', preset: 'NE5532', as: 'op-amp' },
          { type: 'resistor', params: { resistance: 100_000 }, as: 'from the middle to +' },
          { type: 'capacitor', params: { capacitance: 1e-6 }, as: 'from the phone to +' },
        ],
        act: 'The op-amp runs from the battery: V+ to its plus, V− to ground.',
      },
      {
        id: 'gain',
        title: 'Set the volume',
        why: 'The phone gives 1 V from peak to peak, and the goal is 3.6 V. A gain of 4 leaves a little to spare.',
        guess: {
          question: 'R1 goes to ground through a capacitor. What for?',
          options: [
            'It makes the gain larger',
            'It keeps the steady 4.5 V from being amplified',
            'It protects the op-amp',
          ],
          right: 1,
          because:
            'Four times 4.5 V would be 18 V, more than the battery has. With the capacitor, the steady part has a gain of one.',
        },
        take: [
          { type: 'resistor', params: { resistance: 30_000 }, as: 'R2, from the output to −' },
          { type: 'resistor', params: { resistance: 10_000 }, as: 'R1, from − down' },
          { type: 'capacitor', params: { capacitance: 1e-5 }, as: 'from R1 to ground' },
        ],
        act: 'Leave the upper end of R2 open for the moment.',
      },
      {
        id: 'transistors',
        title: 'Add the strength',
        why: 'That is more than an op-amp can give. So an **NPN** pushes while the wave is high, and a **PNP** pulls while it is low. Between the two is a gap of 1.3 V in which both of them sleep.',
        guess: {
          question: 'R2 brings the output back to the − input. From where?',
          options: ['From the output of the op-amp', 'From the emitters of the transistors'],
          right: 1,
          because:
            'Only there does the op-amp see the gap, and it jumps across it so fast that you cannot hear it.',
        },
        take: [
          { type: 'npn', preset: 'S8050', as: 'NPN, collector to the battery' },
          { type: 'pnp', preset: 'S8550', as: 'PNP, collector to ground' },
        ],
        act: 'Both bases to the op-amp’s output. Join both emitters, and connect the open end of R2 there.',
      },
      {
        id: 'output',
        title: 'Guard the headphones',
        why: 'The emitters rest at 4.5 V, which must never reach the headphones. A capacitor blocks it. With only 32 Ω behind it, the bass needs a **large** one.',
        take: [
          {
            type: 'electrolytic-capacitor',
            params: { capacitance: 4.7e-4 },
            as: 'output capacitor',
          },
        ],
        act: 'Plus to the emitters, minus to the headphones. Then press **Run**.',
        watch: {
          about: 'At the headphones, from peak to peak',
          signal: voltage('headphone.plus', 'headphone.minus'),
          as: 'swing',
          expect: 4,
        },
      },
    ],
    meaning: {
      loud: {
        low: 'Too small for this gain. Without transistors, the op-amp runs out of current at about 30 mA. With them, check the gain: 1 + R2 ÷ R1 should be 4, and R1 has to reach ground through its capacitor.',
      },
      clean: {
        high: 'If the wave has a flat spot at zero, the feedback comes from the op-amp and not from the emitters. If its tops are flat, the + input does not rest at the middle of the battery.',
      },
      bass: {
        low: 'The output capacitor is too small for 32 Ω, so its corner lies above the 40 Hz.',
      },
      centred: {
        low: 'A steady voltage reaches the headphones. The only way there has to lead through the output capacitor.',
        high: 'The resting voltage reaches the headphones. The only way there has to lead through the output capacitor.',
      },
      'hifi/clean': {
        high: 'The op-amp takes too long to jump across the gap. Take one with more bandwidth.',
      },
      'battery/idle': {
        high: 'In silence, only the op-amp and the two resistors at the middle take current. Look up how much each op-amp needs.',
      },
    },
    again: {
      story:
        'You connect a speaker of 8 Ω where the headphones had 32 Ω. The corner may lie at 40 Hz. Which output capacitor?',
      sum: {
        question: 'Which capacitor puts the corner at 40 Hz?',
        formula: 'C = 1 / (2 * π * R * f_c)',
        gives: ['output capacitor', 'F'],
        known: {
          R: [8, 'Ω', 'what the capacitor feeds now'],
          f_c: [40, 'Hz', 'the corner that you want'],
        },
      },
      decoys: [[32, 'Ω']],
      because:
        'A quarter of the resistance needs four times the capacitor for the same corner. You can see it in old amplifiers: the largest cans sit at the speaker output.',
    },
  },
};
