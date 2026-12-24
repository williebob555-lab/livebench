import type { Guide } from '../../model/types.ts';

export const introduction: Record<string, Guide> = {
  'close-the-loop': {
    steps: [],
    meaning: {
      lit: {
        low: 'The lamp gets no current, or too little. Somewhere, the path from the battery’s plus back to its minus is open.',
      },
      dark: {
        high: 'Current still finds a way while the switch is open, so there is a path around it. The switch has to sit in the only path.',
      },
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
    steps: [],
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
        high: 'The capacitor is still charging, and the speaker would thump. A smaller one is done sooner.',
      },
      'deep/deep': {
        low: 'The corner is still too close to 20 Hz. For 90 %, it has to lie below half of that.',
      },
    },
  },
};
