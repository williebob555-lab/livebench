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
        take: [{ part: 'q', as: 'transistor', at: { x: 13, y: 3 } }],
        act: 'The emitter goes to ground. The base comes next.',
        yours: {
          wires: [['q.collector', 'lamp.b']],
          ask: 'The current comes down through the lamp and should go on to ground. Which leg of the transistor has to **take it in**?',
          because: 'The large current flows from collector to emitter, once the base lets it.',
        },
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
        take: [{ part: 'r', as: 'base resistor', at: { x: 6, y: 3 } }],
        act: 'It goes between the control signal and the base.',
        watch: {
          about: 'From the control signal',
          signal: { kind: 'current', into: 'control.minus' },
          expect: 2.6 / 820,
          far: 'The control signal should only meet the resistor, and the emitter should go to ground.',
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
      weak: {
        low: 'It works with your transistor, but not with a weaker one of the same type. Give the base three times what β asks for, so a smaller base resistor.',
      },
      'feather/control': {
        high: 'One transistor cannot do it: 100 mA from 0.2 mA is a gain of 500. Let a first one feed the base of a second.',
      },
    },
    broken: {
      npn: 'Does its base have a resistor? Look there first, because nothing else limits the current into it.',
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
        take: [{ part: 'u', as: 'op-amp', at: { x: 18, y: -8 } }],
        act: 'Microphone to the + input, output to the recorder. It also needs +9 V at V+ and −9 V at V−.',
      },
      {
        id: 'feedback',
        title: 'Two resistors set the gain',
        why: 'Two resistors divide the output on its way to ground, R2 above and R1 below. A tenth of it arrives in their middle, and the op-amp gets to see that. This is **feedback**.',
        take: [
          {
            part: 'r2',
            as: 'brings the output back',
            at: { x: 18, y: -14 },
            rotation: 180,
            name: 'R2',
          },
          { part: 'r1', as: 'ends at ground', at: { x: 12, y: -4 }, rotation: 90, name: 'R1' },
        ],
        act: 'R2 starts at the output, and R1 ends at ground.',
        yours: {
          wires: [
            ['r2.b', 'u.in-'],
            ['r1.a', 'u.in-'],
          ],
          ask: 'The free ends of R1 and R2 meet at one of the two inputs. At which one does the op-amp **hold back** when the output is too high?',
          because:
            'At the − input, too much output pulls it back down. At the + input, it would push itself up to the limit.',
        },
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
          goal: 'gain',
          far: 'Compare first which input goes where: the microphone to +, and the two resistors to −.',
        },
      },
    ],
    meaning: {
      gain: {
        low: 'Too much of the output comes back, so the op-amp is content with less. The resistor from the output to the − input is too small against the one to ground. With exactly 0.2 V the gain is one, and the one to ground is missing.',
        high: 'Too little of the output comes back. The resistor from the output to the − input is too large against the one to ground. Near 18 V nothing comes back at all, and the output slams from one supply to the other.',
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
          { part: 'q', as: 'transistor', at: { x: 18, y: -14 } },
          {
            part: 'top',
            as: 'from the supply to the base',
            at: { x: 14, y: -20 },
            rotation: 90,
            name: 'R1',
          },
          {
            part: 'bottom',
            as: 'from the base to ground',
            at: { x: 14, y: -6 },
            rotation: 90,
            name: 'R2',
          },
        ],
        act: 'The two resistors meet at the base. The emitter and the collector come next.',
        watch: {
          about: 'At the base',
          signal: voltage('q.base', 'ground.gnd'),
          expect: 1.58,
          far: 'The larger resistor goes to the supply, the smaller one to ground.',
        },
      },
      {
        id: 'emitter',
        title: 'Set the resting current',
        why: 'The emitter sits 0.65 V below the base, so its voltage is fixed too. A resistor below it then sets a steady current, by plain Ohm’s law.',
        take: [
          { part: 're1', as: 'at the emitter', at: { x: 19, y: -8 }, rotation: 90, name: 'RE1' },
          {
            part: 're2',
            as: 'from there to ground',
            at: { x: 19, y: -2 },
            rotation: 90,
            name: 'RE2',
          },
        ],
        act: 'Two in a row make about the right total. You will soon see why it takes two.',
      },
      {
        id: 'collector',
        title: 'Turn current into voltage',
        why: 'The transistor controls a current. The collector resistor **turns it into a voltage**: more current, more drop. At rest, the collector needs room above and below.',
        take: [
          { part: 'rc', as: 'collector resistor', at: { x: 19, y: -20 }, rotation: 90, name: 'RC' },
        ],
        act: 'It goes from the supply to the collector.',
        watch: {
          about: 'At the collector, at rest',
          signal: voltage('q.collector', 'ground.gnd'),
          expect: 3.4,
          near: 'A little higher than planned, because the base takes some current from its divider. There is room above and below, and that is what counts.',
          far: 'Look at the emitter first: the 82 Ω and the 680 Ω in a row, down to ground.',
        },
      },
      {
        id: 'coupling',
        title: 'Let the wave in and out',
        why: 'The base rests at about 1.6 V and the collector near 3.8 V. The pickup and the next stage must not disturb that.',
        guess: {
          question: 'What do you put between them?',
          options: ['A wire', 'A resistor', 'A capacitor'],
          right: 2,
          because:
            'It keeps the steady voltages apart and lets the wave through, as with your music player.',
        },
        sum: false,
        take: [
          { part: 'in', as: 'from the pickup to the base', at: { x: 4, y: -14 } },
          { part: 'out', as: 'from the collector to the next stage', at: { x: 24, y: -16 } },
        ],
        act: 'The wave should get through now, but only about five times larger.',
        watch: {
          about: 'At the next stage, from peak to peak',
          signal: output,
          as: 'swing',
          expect: 0.2,
          far: 'Follow the wave: pickup, capacitor, base, then collector, capacitor, next stage.',
        },
      },
      {
        id: 'gain',
        title: 'Hide a resistor from the wave',
        why: 'The gain is the collector resistor divided by **what the wave meets at the emitter**. A large capacitor across the 680 Ω lets the wave pass around it. What stays is 82 Ω, and 21 Ω inside the transistor.',
        take: [
          { part: 'bypass', as: 'a way around for the wave', at: { x: 23, y: -2 }, rotation: 90 },
        ],
        act: 'About a fifth less than you worked out arrives, because the pickup loses some of its wave in its own 600 Ω.',
        watch: {
          about: 'At the next stage, from peak to peak',
          signal: output,
          as: 'swing',
          expect: 1.5,
          goal: 'gain',
          far: 'The large capacitor has to lie across the 680 Ω alone, not across the 82 Ω as well.',
        },
        yours: {
          wires: [['bypass.plus', 're2.a']],
          ask: 'The wave should go around the 680 Ω, but still through the 82 Ω. Where does the plus of the capacitor go?',
          because:
            'The wave takes the way through the capacitor. The steady current cannot, so the transistor rests as before.',
        },
      },
    ],
    meaning: {
      gain: {
        low: 'The gain is the collector resistor divided by what the wave meets at the emitter. A large capacitor can lead the wave around most of the resistance there, while the steady current still has to go through it.',
      },
      clean: {
        high: 'The wave is bent. Look where the collector rests: it needs room above and below. It also helps to leave more resistance in the path of the wave at the emitter.',
      },
      centred: {
        low: 'A steady voltage reaches the next stage. The way there has to lead through a capacitor.',
        high: 'The resting voltage of the collector reaches the next stage. The way there has to lead through a capacitor.',
      },
      other: {
        low: 'Too little arrives with another transistor of the same type, whose β is different. Let two resistors hold the base, and a resistor at the emitter set the current. Then β hardly matters.',
      },
      bent: {
        high: 'Another transistor of the same type, with a different β, rests at the wrong place. Let two resistors hold the base, and a resistor at the emitter set the current.',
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
      },
      {
        id: 'follower',
        title: 'Let the supply do the work',
        why: 'Take the output from the **emitter**, and it copies the base, 0.65 V lower. The current comes from the supply. The preamp only feeds the base, so the load looks β times lighter to it.',
        take: [{ part: 'q', as: 'transistor', at: { x: 18, y: -6 } }],
        act: 'Preamp to the base, collector to +9 V.',
      },
      {
        id: 'resistor',
        title: 'Something has to pull',
        why: 'The transistor can only push. When the wave goes down, a resistor to −9 V has to **pull**, harder than the 10 mA that the headphones ask for. At the lowest point it has the least voltage left for that.',
        take: [
          { part: 'r', as: 'emitter resistor', at: { x: 19, y: 6 }, rotation: 90, name: 'RE' },
        ],
        act: 'From the emitter to −9 V.',
      },
      {
        id: 'capacitor',
        title: 'Keep the steady part out',
        why: 'The emitter rests at −0.65 V, which is bad for headphones. A capacitor blocks it. Against only 100 Ω, it has to be large, so take an electrolytic. Its **plus** goes to the headphones, because 0 V is more than −0.65 V.',
        take: [{ part: 'c', as: 'output capacitor', at: { x: 24, y: -4 }, rotation: 180 }],
        act: 'In front of the 16 kΩ that you worked out, the preamp loses only a twentieth.',
        watch: {
          about: 'At the headphones, from peak to peak',
          signal: output,
          as: 'swing',
          expect: 1.88,
          goal: 'strong',
          far: 'The preamp goes only to the base, and the capacitor only to the emitter and the headphones.',
        },
        yours: {
          wires: [['q.emitter', 'c.minus']],
          ask: 'The capacitor leads to the headphones. From which leg of the transistor should it take the wave, so that it comes with **strength**?',
          because: 'The emitter copies the base, and the supply brings the current for it.',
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
        'A keyboard gives 3 V and has 600 Ω inside. The next device takes its signal through 200 Ω. A transistor would keep 0.65 V, but you connect them directly, without a follower. How much arrives?',
      sum: {
        question: 'How much arrives at the 200 Ω?',
        formula: 'V_load = V * R_L / (R_S + R_L)',
        gives: ['at the next device', 'V'],
        known: {
          V: [3, 'V', 'what the keyboard makes'],
          R_L: [200, 'Ω', 'what the next device is'],
          R_S: [600, 'Ω', 'inside the keyboard'],
        },
      },
      decoys: [[0.65, 'V']],
      because:
        'Three quarters stay inside the keyboard. A follower in between asks for hardly any current, so almost nothing stays behind.',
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
            part: 'top',
            as: 'from the battery to the middle',
            at: { x: 12, y: -17 },
            rotation: 90,
            name: 'Rtop',
          },
          {
            part: 'bottom',
            as: 'from the middle to ground',
            at: { x: 12, y: -7 },
            rotation: 90,
            name: 'Rbottom',
          },
          { part: 'half', as: 'keeps the middle still', at: { x: 15, y: -7 }, rotation: 90 },
        ],
        act: 'The capacitor goes from the middle to ground, plus at the middle.',
        watch: {
          about: 'In the middle',
          signal: voltage('top.b', 'ground.gnd'),
          expect: 4.5,
          far: 'The two equal resistors go in a row from the battery to ground.',
        },
      },
      {
        id: 'input',
        title: 'Let the phone in',
        why: 'The + input rests at the middle, through 100 kΩ, so that the phone hardly has to work against it. A capacitor keeps the 4.5 V away from the phone.',
        take: [
          { part: 'u', as: 'op-amp', at: { x: 23, y: -14 } },
          {
            part: 'bias',
            as: 'from the middle to the + input',
            at: { x: 16, y: -13 },
            name: 'Rbias',
          },
          { part: 'in', as: 'from the phone to the + input', at: { x: 4, y: -13 } },
        ],
        act: 'The op-amp runs from the battery: V+ to its plus, V− to ground.',
        watch: {
          about: 'At the + input, at rest',
          signal: voltage('u.in+', 'ground.gnd'),
          expect: 4.5,
          far: 'The 100 kΩ go to the middle, and the phone only to its capacitor.',
        },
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
          {
            part: 'r2',
            as: 'one end to the − input, the other stays open',
            at: { x: 23, y: -23 },
            rotation: 180,
            name: 'R2',
          },
          {
            part: 'r1',
            as: 'from the − input down',
            at: { x: 18, y: -7 },
            rotation: 90,
            name: 'R1',
          },
          { part: 'c1', as: 'from there to ground', at: { x: 18, y: -1 }, rotation: 90 },
        ],
        act: 'The open end of R2 waits for the next step.',
      },
      {
        id: 'transistors',
        title: 'Add the strength',
        why: 'An op-amp gives about 30 mA, and these headphones want twice that. So an **NPN** pushes while the wave is high, and a **PNP** pulls while it is low. Between the two is a gap of 1.3 V in which both of them sleep.',
        guess: {
          question: 'R2 brings the output back to the − input. From where?',
          options: ['From the output of the op-amp', 'From the emitters of the transistors'],
          right: 1,
          because:
            'Only there does the op-amp see the gap, and it jumps across it so fast that you cannot hear it.',
        },
        take: [
          { part: 'q1', as: 'NPN, collector to the battery', at: { x: 30, y: -17 } },
          {
            part: 'q2',
            as: 'PNP, collector to ground',
            at: { x: 30, y: -11 },
            rotation: 180,
            mirrored: true,
          },
        ],
        act: 'Both bases to the op-amp’s output. Join both emitters.',
        watch: {
          about: 'At the emitters, at rest',
          signal: voltage('q1.emitter', 'ground.gnd'),
          expect: 4.5,
          far: 'Both emitters have to meet, with the NPN above and the PNP below, and R2 goes from there to the − input.',
        },
        yours: {
          wires: [['q1.emitter', 'r2.a']],
          ask: 'R2 shows the op-amp what comes out. Where does its free end go, so that the op-amp also sees **what the transistors lose**?',
          because: 'Behind the transistors, the op-amp notices what is missing and adds it.',
        },
      },
      {
        id: 'output',
        title: 'Guard the headphones',
        why: 'The emitters rest at 4.5 V, which must never reach the headphones. A capacitor blocks it. With only 32 Ω behind it, the bass needs a **large** one.',
        take: [{ part: 'out', as: 'output capacitor', at: { x: 35, y: -7 }, rotation: 90 }],
        act: 'Plus to the emitters, minus to the headphones.',
        watch: {
          about: 'At the headphones, from peak to peak',
          signal: voltage('headphone.plus', 'headphone.minus'),
          as: 'swing',
          expect: 4,
          goal: 'loud',
        },
      },
    ],
    meaning: {
      loud: {
        low: 'Too small for this gain. Without transistors, the op-amp runs out of current at about 30 mA. With them, check the gain: the resistor back to the − input should be three times the one from there down, and that one has to reach ground through its capacitor.',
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
