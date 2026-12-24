import type { Guide } from '../../model/types.ts';
import { voltage } from '../bench.ts';

export const introduction: Record<string, Guide> = {
  'close-the-loop': {
    steps: [
      {
        id: 'battery',
        title: 'Give the current a way back',
        why: 'A battery pushes charge out of its plus, but only if the charge can return to its minus. One unbroken path from plus to minus is a **circuit**.',
        act: 'Lay three wires: battery plus to the switch, switch to the lamp, and lamp back to the battery’s minus. Drag from one terminal to the next.',
        byHand: true,
        watch: {
          about: 'Across the lamp',
          signal: voltage('lamp.a', 'lamp.b'),
          expect: 9,
          near: 'The rest is lost inside the battery, which has a little resistance of its own.',
          far: 'The lamp has to sit in one loop with the battery and the closed switch.',
        },
      },
      {
        id: 'lamp',
        title: 'Two numbers give you the third',
        why: 'The lamp is made for 9 V and 0.9 W. **Power is voltage times current.** If you know two of them, you know the third.',
        byHand: true,
        watch: {
          about: 'Through the lamp',
          signal: { kind: 'current', into: 'lamp.a' },
          expect: 0.1,
        },
      },
      {
        id: 'switch',
        title: 'Open the loop',
        why: 'An open switch is a gap in the path. The current stops everywhere at once, because there is only one loop.',
        act: 'Click the switch to open it, and compare.',
        byHand: true,
        watch: {
          about: 'Across the switch',
          signal: voltage('switch.a', 'switch.b'),
          expect: 9,
          far: 'The switch is still closed, or it does not sit in the loop.',
        },
      },
    ],
    meaning: {
      lit: {
        low: 'The lamp gets too little current, or none. Follow the path from the battery’s plus back to its minus. It has to be complete while the switch is closed.',
      },
      dark: {
        high: 'Current still finds a way while the switch is open, so there is a path around it. The switch has to sit in the only path.',
      },
    },
    again: {
      story:
        'A flashlight has a lamp for 3 V and 1.5 W. You replace the 9 V battery with two small cells that fit it. How much current does this lamp take?',
      sum: {
        question: 'How much current does this lamp take?',
        formula: 'I = P / V',
        gives: ['current through the lamp', 'A'],
        known: {
          P: [1.5, 'W', 'the power of this lamp'],
          V: [3, 'V', 'the voltage across this lamp'],
        },
      },
      decoys: [[9, 'V']],
      because:
        'Five times the current of the first lamp, for less than twice the power. At a low voltage, power takes a lot of current.',
    },
  },
  'set-the-current': {
    steps: [],
    meaning: {
      current: {
        low: 'The resistance is too large. If hardly anything flows, the loop is open somewhere, or the LED is the wrong way round.',
        high: 'The resistance is too small for the voltage that is left after the LED.',
      },
      'exact/current': {
        low: 'Close. The LED keeps about 1.8 V, not exactly 2 V. Read it on the bench, and work out the resistance again with that.',
        high: 'Close. The LED keeps about 1.8 V, not exactly 2 V. Read it on the bench, and work out the resistance again with that. Two resistors in a row add up.',
      },
    },
  },
  'split-the-voltage': {
    steps: [],
    meaning: {
      voltage: {
        low: 'The upper resistor takes too much of the voltage. The device sits beside the lower one, so count both together.',
        high: 'The upper resistor takes too little of the voltage. At almost 9 V, the lower one is not connected.',
      },
      rest: {
        low: 'The upper resistor takes too much of the voltage.',
        high: 'On standby the device takes less, so the voltage rises. With smaller resistors it rises less.',
      },
      'thrifty/current': {
        high: 'The two resistors let too much through. Both can be larger, with the same share.',
      },
    },
  },
  'let-the-music-through': {
    steps: [
      {
        id: 'corner',
        title: 'How large must it be?',
        why: 'The slower the wave, the harder it gets for the capacitor. With the 10 kΩ behind it, music fades below the **corner frequency**. You need 50 Hz, so put the corner a little lower.',
        take: [{ part: 'c', as: 'in the way of the music', at: { x: 9, y: -6 } }],
        act: 'Everything the amplifier hears has to come through it.',
        watch: {
          about: 'Steady voltage at the amplifier',
          signal: voltage('input.a', 'input.b'),
          expect: 0,
          goal: 'steady',
          far: 'The only way from the player to the amplifier has to lead through the capacitor.',
        },
        yours: {
          wires: [['c.b', 'input.a']],
          ask: 'The player pushes on one side of the capacitor. Where does the other side go, so that the music **goes on** and the steady voltage stays behind?',
          because:
            'It stands in the way of the music. Between the signal and ground, it would lead the music away instead.',
        },
      },
    ],
    meaning: {
      steady: {
        low: 'A steady voltage still reaches the amplifier. The only way there has to lead through the capacitor.',
        high: 'The 4.5 V still reach the amplifier. The only way there has to lead through the capacitor.',
      },
      middle: {
        low: 'Hardly any music arrives. The capacitor is not in the path, or far too small even for 1 kHz.',
      },
      bass: {
        low: 'The capacitor is too small. Its corner lies above the 50 Hz, where notes already fade. A larger one moves it down.',
      },
      quick: {
        low: 'The capacitor is still charging. A smaller one is done sooner.',
        high: 'The capacitor is still charging through the 10 kΩ, and the speaker would thump. A smaller one is done sooner. The bass wants a large one, so choose in between.',
      },
      'deep/deep': {
        low: 'The corner is still too close to 20 Hz. For 90 %, it has to lie below half of that.',
      },
    },
    again: {
      story:
        'You feed headphones of 32 Ω in place of the amplifier input of 10 kΩ. The corner should be at 50 Hz. Which capacitor?',
      sum: {
        question: 'Which capacitor puts the corner at 50 Hz?',
        formula: 'C = 1 / (2 * π * R * f_c)',
        gives: ['capacitance', 'F'],
        known: {
          R: [32, 'Ω', 'what the capacitor feeds now'],
          f_c: [50, 'Hz', 'the corner that you want'],
        },
      },
      decoys: [[10_000, 'Ω']],
      because:
        'About 300 times less resistance takes a capacitor 300 times larger. That is why the ones at the output of an amplifier are big cans.',
    },
  },
};
