import type { Guide } from '../../model/types.ts';
import { voltage } from '../bench.ts';

const woofer = voltage('woofer.plus', 'woofer.minus');

export const speakers: Record<string, Guide> = {
  'save-the-tweeter': {
    steps: [
      {
        id: 'tweeter',
        title: 'What would the bass do to it?',
        why: 'A **tweeter** is light and small. Bass heats its thin wire and pushes its dome far out, and you hear hardly any of it. At this volume, it survives. Four times the voltage would be sixteen times the power.',
      },
      {
        id: 'capacitor',
        title: 'Hold the bass back',
        why: 'A capacitor in line stops slow waves. The speaker itself is the resistor of this filter. Put the corner well above the bass and well below the treble.',
        take: [{ part: 'c', as: 'in line', at: { x: 9, y: -2 } }],
        act: 'Many cheap speakers do with just this one part.',
        yours: {
          wires: [['c.b', 'tweeter.plus']],
          ask: 'The capacitor has the amplifier on one side. Where does the other side go, so that it **stands in the way** of the bass?',
          because:
            'All that the tweeter gets has to come through the capacitor, and the bass does not.',
        },
      },
      {
        id: 'left',
        title: 'Predict what is left of the bass',
        why: 'The wire of the coil has only 6.4 Ω, so the real corner lies a little higher than planned, near 1.4 kHz.',
      },
    ],
    meaning: {
      bass: {
        high: 'Too much bass reaches the tweeter. A smaller capacitor in line moves the corner up.',
      },
      treble: {
        low: 'The treble gets lost as well. The capacitor is too small, so the corner lies too high.',
      },
      'second-order/bass': {
        high: 'One part leaves a tenth for each factor of ten. A coil across the tweeter leads away the rest and makes the filter twice as steep.',
      },
    },
    again: {
      story:
        'A car tweeter has 4 Ω and shall begin at 3 kHz. It has to survive bass at 60 Hz. Which capacitor goes in line?',
      sum: {
        question: 'Which capacitor puts the corner at 3 kHz?',
        formula: 'C = 1 / (2 * π * R * f_c)',
        gives: ['capacitance', 'F'],
        known: {
          R: [4, 'Ω', 'the tweeter'],
          f_c: [3000, 'Hz', 'where it should begin'],
        },
      },
      decoys: [[60, 'Hz']],
      because:
        'The bass lies fifty times below the corner, so only a fiftieth of it is left. That follows from the corner, and you do not choose it.',
    },
  },
  'what-a-speaker-asks': {
    steps: [
      {
        id: 'speaker',
        title: 'An 8 Ω speaker is not 8 Ω',
        why: 'The voice coil is wire **and** a coil. For high notes the coil part adds up, so the speaker takes less and less current. Filters in front of it do not work as planned then.',
      },
      {
        id: 'capacitor',
        title: 'A mirror image of the coil',
        why: 'A second branch beside the speaker takes just what the speaker refuses. Its resistor equals the wire, and its capacitor opens as fast as the coil closes. This is a **Zobel network**.',
        take: [
          { part: 'r', as: 'beside the speaker', at: { x: 15, y: 4 }, rotation: 90 },
          { part: 'c', as: 'in a row with the resistor', at: { x: 15, y: 9 }, rotation: 90 },
        ],
        act: 'Resistor and capacitor go in a row.',
        yours: {
          wires: [['r.a', 'woofer.plus']],
          ask: 'The new branch should take what the speaker refuses. Where does it start, so that it gets **the same voltage** as the speaker?',
          because:
            'Side by side, both get the full voltage, and the amplifier sees the sum of their currents.',
        },
      },
      {
        id: 'resistor',
        title: 'Predict the current at high notes',
        why: 'With the branch in place, the amplifier should see about 6.4 Ω at any note.',
      },
    ],
    meaning: {
      middle: {
        low: 'Too little current at 1 kHz. The speaker has to be connected straight to the amplifier.',
        high: 'The second branch already takes too much at 1 kHz. A smaller capacitor opens later.',
      },
      high: {
        low: 'At 10 kHz the speaker refuses, and nobody takes over. The branch is missing, or its resistor is too large.',
        high: 'The branch takes too much. Its resistor should be about as large as the wire of the voice coil.',
      },
      sound: {
        low: 'The speaker loses voltage. Nothing belongs in line with it here: the branch goes beside it.',
      },
      'resonance/resonance': {
        low: 'At 50 Hz the cone resonates and refuses. Add a coil, a capacitor and a resistor in a row, tuned to the same 50 Hz.',
        high: 'The added branch takes too much at 50 Hz. It needs about 7 Ω in total, counting the wire of its coil.',
      },
    },
    again: {
      story:
        'Another woofer has 6.5 Ω on its label. Its voice coil has 0.8 mH and 5.6 Ω of wire. Which capacitor goes into its Zobel network?',
      sum: {
        question: 'Which capacitor mirrors this voice coil?',
        formula: 'C = L / R ^ 2',
        gives: ['capacitance', 'F'],
        known: {
          L: [0.0008, 'H', 'the voice coil'],
          R: [5.6, 'Ω', 'its wire'],
        },
      },
      decoys: [[6.5, 'Ω']],
      because:
        'The label gives a value for the whole speaker. Here only the coil and its wire count, because they are what the branch mirrors.',
    },
  },
  'share-the-work': {
    steps: [
      {
        id: 'tweeter',
        title: 'The top goes to the tweeter',
        why: 'This is the filter from "Save the tweeter", with the corner at 2 kHz. A coil across the tweeter leads away the rest of the bass.',
        take: [
          { part: 'c', as: 'in line with the tweeter', at: { x: 9, y: -8 } },
          { part: 'lt', as: 'across the tweeter', at: { x: 17, y: -7 }, rotation: 90 },
        ],
        act: 'From the amplifier to the capacitor, and on to the tweeter with its coil.',
      },
      {
        id: 'woofer',
        title: 'The bottom goes to the woofer',
        why: 'A coil in line lets slow waves through and holds back fast ones. It is the mirror image of the capacitor.',
        take: [{ part: 'lw', as: 'in line with the woofer', at: { x: 9, y: 0 } }],
        act: 'The coil goes in line with the woofer.',
        yours: {
          wires: [['amplifier.out', 'lw.a']],
          ask: 'The coil leads to the woofer. Where does its way start, so that **the bass** is still there?',
          because:
            'Each way starts at the amplifier and takes its own part. Behind the capacitor, the bass would be gone.',
        },
      },
      {
        id: 'treble',
        title: 'Predict the treble in the woofer',
        why: 'Up there, the woofer is mostly a coil. Two coils in a row share the voltage like two resistors.',
      },
    ],
    meaning: {
      'woofer-bass': {
        low: 'The bass gets lost on the way to the woofer. Only a coil belongs in line there, and not a large one.',
      },
      'tweeter-bass': {
        high: 'Bass reaches the tweeter. A capacitor alone is not steep enough. A coil across the tweeter leads away the rest.',
      },
      'tweeter-treble': {
        low: 'The treble gets lost on the way to the tweeter. Its capacitor is too small, or a coil across it is too small and takes the treble too.',
      },
      'woofer-treble': {
        high: 'The woofer still gets treble. A larger coil in line holds back more.',
      },
      middle: {
        low: 'There is a hole between the two. If the woofer is the quiet one, its coil is too large. If it is the tweeter, its capacitor is too small.',
      },
      'steep/woofer': {
        high: 'One coil is not enough for this. A capacitor across the woofer leads away what comes through.',
      },
    },
    again: {
      story:
        'A small speaker box has a woofer of 4 Ω and a tweeter of 6 Ω. The woofer shall step back at 2.5 kHz. Which coil goes in line with it?',
      sum: {
        question: 'Which coil begins to hold back at 2.5 kHz?',
        formula: 'L = R / (2 * π * f_c)',
        gives: ['inductance', 'H'],
        known: {
          R: [4, 'Ω', 'the speaker behind the coil'],
          f_c: [2500, 'Hz', 'where it should step back'],
        },
      },
      decoys: [[6, 'Ω']],
      because:
        'Each filter only sees the speaker that it feeds. The two ways do not disturb each other.',
    },
  },
  'push-and-pull': {
    steps: [
      {
        id: 'speaker',
        title: 'How much does the speaker want?',
        why: 'A few ohms already mean a lot of current. The preamp has 47 Ω inside and could never deliver that.',
      },
      {
        id: 'transistors',
        title: 'One pushes, one pulls',
        why: 'Both transistors are followers. The NPN can only push, and the PNP can only pull, so each takes one half of the wave. On the way, each loses the voltage from its base to its emitter.',
        take: [
          { part: 'q1', as: 'pushes, at +12 V', at: { x: 19, y: -5 } },
          {
            part: 'q2',
            as: 'pulls, at −12 V',
            at: { x: 19, y: 4 },
            rotation: 180,
            mirrored: true,
          },
        ],
        act: 'Both bases go to the preamp.',
        watch: {
          about: 'At the speaker, from peak to peak',
          signal: woofer,
          as: 'swing',
          expect: 6.4,
          far: 'If one half of the wave is missing, look at the transistor that should deliver it.',
        },
        yours: {
          wires: [
            ['negative.minus', 'q2.collector'],
            ['q2.emitter', 'woofer.plus'],
          ],
          ask: 'The NPN pushes the speaker up from the plus supply. How does the PNP go, so that it **pulls down**?',
          because: 'It is the mirror image: emitter to the speaker, collector to the minus supply.',
        },
      },
      {
        id: 'gap',
        title: 'The gap in the middle',
        why: 'Near zero, both transistors sleep, and the speaker gets nothing. This is **crossover distortion**. Look for the flat steps on the scope.',
        guess: {
          question: 'When does this gap disturb the most?',
          options: ['In loud passages', 'In quiet passages', 'It is always the same'],
          right: 1,
          because:
            'The gap has a fixed size. The smaller the wave, the larger the part that is missing.',
        },
        sum: false,
      },
    ],
    meaning: {
      loud: {
        low: 'The speaker gets too little. The transistors have to be followers: collectors to the supplies, emitters to the speaker.',
      },
      clean: {
        high: 'More is missing than the gap in the middle. Probably only one of the transistors works, so half of the wave is gone.',
      },
      centred: {
        low: 'A steady voltage pulls the cone inward. Only the lower transistor works. Look at the upper one.',
        high: 'A steady voltage pushes the cone outward. Only the upper transistor works. Look at the lower one.',
      },
      'clean/clean': {
        high: 'The gap is still there. Two diodes in a row between the bases keep both transistors just awake. A resistor to each supply feeds them.',
      },
    },
    again: {
      story:
        'Another speaker has 4 Ω. The preamp peaks at 6 V, each transistor keeps 0.8 V, and the supplies have 15 V. How large does the current get at a peak?',
      sum: {
        question: 'How large does the current get at a peak?',
        formula: 'I = (V_in - V_BE) / R',
        gives: ['current at a peak', 'A'],
        known: {
          V_in: [6, 'V', 'peak of the preamp'],
          V_BE: [0.8, 'V', 'what the transistor keeps'],
          R: [4, 'Ω', 'the speaker'],
        },
      },
      decoys: [[15, 'V']],
      because:
        'A follower copies the preamp, so the supply does not decide how loud it gets. It only sets the limit, and the heat.',
    },
  },
  'build-powered-speaker': {
    steps: [
      {
        id: 'transistors',
        title: 'Muscles for the op-amp',
        why: 'The op-amp can give 30 mA, and the woofer asks for much more. The pair from "Push and pull" delivers it. The op-amp only has to feed the bases.',
        take: [
          { part: 'u', as: 'op-amp', at: { x: 15, y: -6 } },
          { part: 'q1', as: 'pushes, on a heat sink', at: { x: 24, y: -9 } },
          {
            part: 'q2',
            as: 'pulls, on a heat sink',
            at: { x: 24, y: 0 },
            rotation: 180,
            mirrored: true,
          },
        ],
        act: 'The phone goes to the + input, and the output of the op-amp to both bases.',
      },
      {
        id: 'gain',
        title: 'How much louder?',
        why: 'The phone gives 0.6 V from peak to peak, and the woofer should get well over 6 V. Two resistors in the feedback set the gain.',
        take: [
          {
            part: 'r2',
            as: 'brings the output back',
            name: 'R2',
            at: { x: 15, y: -12 },
            rotation: 180,
          },
          { part: 'r1', as: 'from − to ground', name: 'R1', at: { x: 11, y: 0 }, rotation: 90 },
        ],
        act: 'R1 ends at ground.',
        yours: {
          wires: [['q1.emitter', 'r2.a']],
          ask: 'R2 shows the op-amp what comes out. Where does it start, so that the op-amp makes up for **the gap** of the transistors?',
          because: 'At the emitters, the op-amp sees the gap and jumps across it.',
        },
      },
      {
        id: 'crossover',
        title: 'Share it out',
        why: 'Now the crossover from "Share the work". It starts at the emitters: capacitor and coil for the tweeter, a coil in line for the woofer.',
        take: [
          { part: 'c', as: 'in line with the tweeter', at: { x: 30, y: -10 } },
          { part: 'lt', as: 'across the tweeter', at: { x: 34, y: -7 }, rotation: 90 },
          { part: 'lw', as: 'in line with the woofer', at: { x: 31, y: 0 } },
        ],
        act: 'The other ends of both speakers are at ground already.',
      },
      {
        id: 'output',
        title: 'Predict what the woofer gets',
        why: 'For bass, the coil of the crossover is nearly a wire. So the whole output arrives.',
      },
    ],
    meaning: {
      woofer: {
        low: 'The bass is too quiet. Either the gain is below 10, or the coil in line with the woofer is too large.',
      },
      'tweeter-safe': {
        high: 'Bass reaches the tweeter. It needs a capacitor in line and a coil across it.',
      },
      tweeter: {
        low: 'The treble gets lost. Look at the capacitor in line with the tweeter, and at the gain.',
      },
      clean: {
        high: 'The gap of the transistors is audible. The feedback has to start at their emitters and not at the output of the op-amp.',
      },
      silent: {
        low: 'A steady voltage pulls at the woofer. The feedback is broken, or only one transistor works.',
        high: 'A steady voltage pushes the woofer. The feedback is broken, or only one transistor works.',
      },
      'hifi/crisp': {
        high: 'At 8 kHz the op-amp has little gain to spare. Make the gap itself smaller, with two diodes between the bases.',
      },
      'cool/crisp': {
        high: 'At 8 kHz the op-amp has little gain to spare. Make the gap itself smaller, with two diodes between the bases.',
      },
      'cool/idle': {
        high: 'The transistors are too wide awake. Small resistors at the emitters and less current through the diodes calm them down.',
      },
    },
    again: {
      story:
        'A radio gives 0.5 V from peak to peak. Your 8 Ω speaker shall get 10 V from peak to peak, and R1 is 2.2 kΩ. Which R2 do you need?',
      sum: {
        question: 'Which R2 makes 10 V of it?',
        formula: 'R_2 = (V_out / V_in - 1) * R_1',
        gives: ['from the emitters to the − input', 'Ω'],
        known: {
          V_out: [10, 'V', 'at the speaker'],
          V_in: [0.5, 'V', 'from the radio'],
          R_1: [2200, 'Ω', 'from the − input to ground'],
        },
      },
      decoys: [[8, 'Ω']],
      because:
        'The speaker decides about the current, and that is the job of the transistors. The voltage is decided by the two resistors alone.',
    },
  },
};
