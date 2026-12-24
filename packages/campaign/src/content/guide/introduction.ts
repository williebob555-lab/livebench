import type { Guide } from '../../model/types.ts';
import { ledLoop, voltage } from '../bench.ts';

export const introduction: Record<string, Guide> = {
  'close-the-loop': {
    steps: [
      {
        id: 'battery',
        title: 'Give the current a way back',
        why: 'A battery pushes charge out of its plus, but only if the charge can return to its minus. One unbroken path from plus to minus is a **circuit**.',
        guess: {
          question: 'You connect only the plus to the lamp. What happens?',
          options: ['The lamp glows weakly', 'Nothing at all', 'The battery runs down'],
          right: 1,
          because: 'Without a way back, nothing moves anywhere, not even a little.',
        },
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
        why: 'The lamp is made for 9 V and 0.9 W. **Power is voltage times current**, so these two already decide how much current flows.',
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
        guess: {
          question: 'With the switch open, where are the battery’s 9 V?',
          options: ['Gone', 'Across the lamp', 'Across the open switch'],
          right: 2,
          because:
            'Without current, the lamp uses up nothing, so the full voltage waits at the gap. That is why an open switch in a wall can still hurt you.',
        },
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
    steps: [
      {
        id: 'share',
        title: 'Who gets how much?',
        why: 'An LED on its own would burn, so a resistor goes in line. Start with a careful **2.2 kΩ**. Battery, resistor and LED form one loop, and the two parts have to share the 9 V.',
        take: [{ part: 'r', as: 'for the LED', at: { x: 8, y: -6 }, params: { resistance: 2200 } }],
        act: 'Resistor and LED have to share one path.',
        watch: {
          about: 'Across the LED',
          signal: ledLoop.keeper.signal,
          expect: 1.7,
          loop: ledLoop,
          far: 'Is the resistor in the loop, and does the LED point down, toward the battery’s minus?',
        },
        yours: {
          wires: [['r.b', 'led.anode']],
          ask: 'One end of the resistor hangs on the battery’s plus. Where does the other end go, so that the LED gets **the same current**?',
          because:
            'There is one path now, so whatever goes through the resistor goes through the LED too.',
        },
      },
      {
        id: 'fixed',
        title: 'Who takes the rest?',
        why: 'Now less than half the resistance, 1 kΩ. More than twice the current will flow. The question is who gives way.',
        guess: {
          question: 'What will the LED keep with 1 kΩ?',
          options: ['More than twice as much', 'Almost the same', 'Less than half'],
          right: 1,
          because:
            '**The LED takes its share first**, nearly the same at any current. The resistor gets what is left. So you always know the voltage across the resistor before you choose it.',
        },
        change: { part: 'r', params: { resistance: 1000 } },
        act: 'Swap the value, and compare the two shares with those from before.',
        watch: {
          about: 'Across the LED',
          signal: ledLoop.keeper.signal,
          expect: 1.75,
          loop: ledLoop,
        },
      },
      {
        id: 'led',
        title: 'What is left for the resistor?',
        why: 'Your LED keeps 1.7 to 1.8 V. For a red one, people calculate with **a round 2 V**. That is close enough, because the resistor has most of the 9 V anyway.',
      },
      {
        id: 'resistor',
        title: 'Let the resistor set the current',
        why: 'The current through a resistor is **its own voltage** divided by its resistance. Its own voltage is what the LED leaves over, not the whole 9 V.',
        change: { part: 'r', params: { resistance: 680 } },
        act: 'Give your resistor this value.',
      },
      {
        id: 'check',
        title: 'Predict it, then look',
        why: 'You wanted 700 Ω and took 680 Ω, because that is a value you can buy. Less resistance holds back less, so expect **a little more** than 10 mA.',
        watch: {
          about: 'Through the LED',
          signal: { kind: 'current', into: 'led.anode' },
          expect: 7 / 680,
          goal: 'current',
          far: 'Is the resistor in the loop, and does the LED point down, toward the battery’s minus?',
        },
      },
    ],
    meaning: {
      current: {
        low: 'The resistance is too large. If hardly anything flows, the loop is open somewhere, or the LED is the wrong way round.',
        high: 'The resistance is too small. The resistor has 7 V across it, so divide them by the current that you want.',
      },
      'exact/current': {
        low: 'Close. The LED keeps about 1.8 V, not exactly 2 V. Read it on the bench, and work out the resistance again with that.',
        high: 'Close. The LED keeps about 1.8 V, not exactly 2 V. Read it on the bench, and work out the resistance again with that. Two resistors in a row add up.',
      },
    },
    again: {
      story:
        'Your next supply gives 12 V. The LED is blue and keeps 3 V, where the red one kept 2 V. You want 15 mA. Which resistor?',
      sum: {
        question: 'Which resistor gives 15 mA?',
        formula: 'R = (V_bat - V_LED) / I',
        gives: ['resistance', 'Ω'],
        known: {
          V_bat: [12, 'V', 'what the supply gives'],
          V_LED: [3, 'V', 'what this LED keeps for itself'],
          I: [0.015, 'A', 'the current that you want'],
        },
      },
      decoys: [[2, 'V']],
      because: 'Voltage left over, divided by the current you want. This works for any LED.',
    },
  },
  'split-the-voltage': {
    steps: [
      {
        id: 'divider',
        title: 'Two resistors share the voltage',
        why: 'The same current flows through both, so each takes **the share of the voltage that matches its share of the resistance**. The device needs 3 of the 9 V. That leaves twice as much for R1 as for R2.',
        take: [
          {
            part: 'r1',
            as: 'the upper resistor',
            at: { x: 7, y: -6 },
            name: 'R1',
            params: { resistance: 2000 },
          },
          { part: 'r2', as: 'the lower resistor', at: { x: 12, y: 0 }, rotation: 90, name: 'R2' },
        ],
        act: 'R1 starts at the battery’s plus, and R2 ends at ground.',
        watch: {
          about: 'At the device',
          signal: voltage('load.a', 'load.b'),
          expect: 3,
          goal: 'voltage',
          near: 'Too little, and not by chance. The next step finds out why.',
          far: 'Both resistors have to meet at the top of the device, the 1 kΩ at the bottom.',
        },
        yours: {
          wires: [['r1.b', 'load.a']],
          ask: 'R2 lies beside the device. Where does the free end of R1 go, so that the device gets **its share** of the 9 V?',
          because:
            'Above this point R1 takes its share, and below it R2 takes the rest. The device sits right there.',
        },
      },
      {
        id: 'loading',
        title: 'Why is it less than 3 V?',
        why: 'Your formula was right for two resistors. But there are three parts on the bench.',
        guess: {
          question: 'Where does the missing voltage go?',
          options: [
            'The battery is too weak',
            'The device takes current too, beside R2',
            'Resistors are never exact',
          ],
          right: 1,
          because:
            'The device is a second way down, beside R2. **Two ways together resist less than one**, so the lower half is smaller than you thought. This is called loading.',
        },
      },
      {
        id: 'upper',
        title: 'Count the device in',
        why: 'The divider formula still holds. Put in what is really there: the lower half is R2 and the device together.',
        change: { part: 'r1', params: { resistance: 1800 } },
        act: 'Give the upper resistor this value, and look again.',
        watch: {
          about: 'At the device',
          signal: voltage('load.a', 'load.b'),
          expect: 3,
          goal: 'voltage',
        },
      },
    ],
    meaning: {
      voltage: {
        low: 'The upper resistor takes too large a share. Make it smaller, or the lower one larger. Do not forget the device: it lies beside the lower one and makes that half smaller.',
        high: 'The upper resistor takes too small a share. Make it larger. If you read almost 9 V, the lower resistor is not connected.',
      },
      rest: {
        low: 'The upper resistor takes too large a share. Make it smaller, or the lower one larger.',
        high: 'At rest the device takes less, and the voltage rises. It rises less with smaller resistors, because the device then matters less beside them.',
      },
      'thrifty/current': {
        high: 'The whole chain has too little resistance. For 1.5 mA from 9 V it needs more than 6 kΩ, with the device counted in.',
      },
    },
    again: {
      story:
        'Now the battery has 12 V, and another device needs 4 V. Your lower resistor is 4.3 kΩ. Together with the device, it makes 3 kΩ. Which upper resistor?',
      sum: {
        question: 'Which upper resistor gives 4 V?',
        formula: 'R_1 = R_p * (V_in / V_out - 1)',
        gives: ['upper resistor', 'Ω'],
        known: {
          R_p: [3000, 'Ω', 'the lower half as it really is, device included'],
          V_in: [12, 'V', 'the battery'],
          V_out: [4, 'V', 'what the device needs'],
        },
      },
      decoys: [[4300, 'Ω']],
      because:
        'The 4.3 kΩ alone never meet the current. With the device beside them, the lower half is 3 kΩ, and that is what the upper resistor works against.',
    },
  },
  'let-the-music-through': {
    steps: [
      {
        id: 'capacitor',
        title: 'Keep what stands still',
        why: 'No charge ever crosses a capacitor. But when the voltage on one side **changes**, it pushes and pulls charge on the other.',
        guess: {
          question: 'Music rides on a steady 4.5 V. What comes out behind a capacitor?',
          options: ['Only the music', 'Only the 4.5 V', 'Both, but smaller'],
          right: 0,
          because:
            'The steady part charges the capacitor once and stays there. Only the change gets through.',
        },
        sum: false,
      },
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
      {
        id: 'left',
        title: 'Predict the bass',
        why: 'At the corner itself, 71 % of a note is left. Your 50 Hz note lies above it, so more should arrive. The goal asks for 70 %.',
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
