import type { Skill, Solution } from '../model/types.ts';
import { ground, resistor, signalSource, supply, voltage } from './bench.ts';

const output = voltage('load.a', 'load.b');
const headphone = voltage('headphone.plus', 'headphone.minus');

/** One stage with a base divider. Only `emitter` ohms are left in the path of the signal. */
const commonEmitter = (collector: number, emitter: number): Solution => ({
  parts: {
    q: { type: 'npn', preset: '2N3904' },
    in: { type: 'capacitor', params: { capacitance: 1e-5 } },
    out: { type: 'capacitor', params: { capacitance: 1e-6 } },
    top: { type: 'resistor', params: { resistance: 47_000 } },
    bottom: { type: 'resistor', params: { resistance: 10_000 } },
    rc: { type: 'resistor', params: { resistance: collector } },
    re1: { type: 'resistor', params: { resistance: emitter } },
    re2: { type: 'resistor', params: { resistance: 680 } },
    bypass: { type: 'electrolytic-capacitor', params: { capacitance: 1e-4 } },
  },
  wires: [
    ['pickup.out', 'in.a'],
    ['in.b', 'q.base'],
    ['supply.plus', 'top.a'],
    ['top.b', 'q.base'],
    ['bottom.a', 'q.base'],
    ['bottom.b', 'ground.gnd'],
    ['supply.plus', 'rc.a'],
    ['rc.b', 'q.collector'],
    ['q.emitter', 're1.a'],
    ['re1.b', 're2.a'],
    ['re2.b', 'ground.gnd'],
    ['bypass.plus', 're2.a'],
    ['bypass.minus', 'ground.gnd'],
    ['q.collector', 'out.a'],
    ['out.b', 'load.a'],
  ],
});

export const amplifiers: Skill[] = [
  {
    id: 'small-moves-big',
    path: 'amplifiers',
    title: 'Small moves big',
    summary: 'In a transistor, a small current controls a large one.',
    after: ['let-the-music-through'],
    at: { x: 1, y: -7 },
    picture: [{ type: 'npn', preset: '2N3904' }],
    parts: ['npn', 'voltage-source'],
    challenge: {
      brief:
        'A control signal of 3.3 V can only give a few milliamps. The lamp needs 100 mA at 12 V. **Let the small signal switch the lamp.**',
      lesson:
        'A **transistor** has three legs. A small current into the **base** lets a much larger one flow from **collector** to **emitter**, often a hundred times larger. The ratio is called **β**, or current gain.\n\nThe base behaves like a diode to the emitter: it takes about 0.7 V and then as much current as it can get. So it needs a resistor, just like your LED did.\n\nFor switching, give the base several times more than β asks for. The transistor then **saturates**: almost no voltage is left across it, and it stays cool. Something in between is what an amplifier uses, and there the transistor gets warm.',
      hints: [
        'Lamp between 12 V and the collector, emitter to ground, control signal to the base.',
        'The base takes 0.7 V. For 3 mA, the resistor needs (3.3 V − 0.7 V) ÷ 3 mA.',
        'The lamp takes far more than 100 mA for a moment while it is cold. An S8050 can handle that.',
        'For the bonus, let one transistor feed the base of another.',
      ],
      debrief: {
        shown:
          'A few milliamps controlled a hundred. A microcontroller drives motors, relays and lamps in exactly this way.',
        tries: [
          'Make the base resistor 10 kΩ. The transistor stays half open, the lamp is dim, and the transistor gets warm.',
          'Read the voltage from collector to emitter while the lamp is on. It is close to zero, which is why so little is lost.',
        ],
        real: 'An S8050 and a 2N3904 look alike, but their legs can be in a different order. Check the data sheet or your component tester first. For a motor or a relay, add a diode across it, because its coil kicks back when you switch it off.',
      },
      given: [
        {
          id: 'supply',
          type: 'voltage-source',
          role: 'Supply',
          at: { x: 24, y: 0 },
          rotation: 90,
          params: { voltage: 12 },
        },
        {
          id: 'control',
          type: 'voltage-source',
          role: 'Control signal',
          at: { x: 0, y: 4 },
          rotation: 90,
          params: { voltage: 3.3 },
        },
        {
          id: 'lamp',
          type: 'lamp',
          role: 'Lamp',
          at: { x: 14, y: -4 },
          rotation: 90,
          params: { voltage: 12, power: 1.2 },
        },
        { id: 'ground', type: 'ground', role: 'Ground', at: { x: 14, y: 8 } },
      ],
      wired: [
        ['supply.minus', 'ground.gnd'],
        ['control.minus', 'ground.gnd'],
        ['supply.plus', 'lamp.a'],
      ],
      tests: [
        {
          id: 'on',
          set: [{ part: 'control', param: 'voltage', value: 3.3 }],
          begin: 'power_on',
          settle: 1,
          window: 0.1,
        },
        {
          id: 'weak',
          set: [{ part: 'control', param: 'voltage', value: 3.3 }],
          vary: { param: 'bf', factor: 1 / 3 },
          begin: 'power_on',
          settle: 1,
          window: 0.1,
        },
        {
          id: 'off',
          set: [{ part: 'control', param: 'voltage', value: 0 }],
          begin: 'power_on',
          settle: 1,
          window: 0.1,
        },
      ],
      goals: [
        {
          id: 'lit',
          text: 'With the control signal on (3.3 V), the lamp is bright (at least 70 %).',
          test: 'on',
          measure: {
            quantity: 'mean',
            signal: { kind: 'state', part: 'lamp', state: 'brightness' },
          },
          min: 0.7,
          unit: '%',
        },
        {
          id: 'dark',
          text: 'With the control signal off (0 V), the lamp is dark.',
          test: 'off',
          measure: {
            quantity: 'max',
            signal: { kind: 'state', part: 'lamp', state: 'brightness' },
          },
          max: 0.01,
          unit: '%',
        },
        {
          id: 'control',
          text: 'The control signal gives at most 5 mA.',
          test: 'on',
          measure: { quantity: 'mean', signal: { kind: 'current', into: 'control.minus' } },
          max: 0.005,
          unit: 'A',
        },
        {
          id: 'weak',
          text: 'The test swaps in a transistor with a third of the current gain. The lamp is still bright (at least 70 %).',
          test: 'weak',
          measure: {
            quantity: 'mean',
            signal: { kind: 'state', part: 'lamp', state: 'brightness' },
          },
          min: 0.7,
          unit: '%',
        },
      ],
      bonuses: [
        {
          id: 'feather',
          text: 'The control signal gives at most 0.2 mA.',
          reward: 10,
          goals: [
            {
              id: 'control',
              test: 'on',
              measure: { quantity: 'mean', signal: { kind: 'current', into: 'control.minus' } },
              max: 0.0002,
              unit: 'A',
            },
          ],
        },
      ],
      reward: 25,
      solutions: {
        goals: {
          parts: {
            q: { type: 'npn', preset: 'S8050' },
            r: { type: 'resistor', params: { resistance: 820 } },
          },
          wires: [
            ['control.plus', 'r.a'],
            ['r.b', 'q.base'],
            ['q.emitter', 'ground.gnd'],
            ['q.collector', 'lamp.b'],
          ],
        },
        bonuses: {
          parts: {
            q1: { type: 'npn', preset: '2N3904' },
            q2: { type: 'npn', preset: 'S8050' },
            r: { type: 'resistor', params: { resistance: 12_000 } },
          },
          wires: [
            ['control.plus', 'r.a'],
            ['r.b', 'q1.base'],
            ['q1.emitter', 'q2.base'],
            ['q1.collector', 'lamp.b'],
            ['q2.emitter', 'ground.gnd'],
            ['q2.collector', 'lamp.b'],
          ],
        },
      },
    },
  },
  {
    id: 'gain-you-can-trust',
    path: 'amplifiers',
    title: 'Gain you can trust',
    summary: 'An op-amp with feedback amplifies by exactly what two resistors say.',
    after: ['let-the-music-through'],
    at: { x: 10.2, y: -7 },
    picture: { chip: 'RC4558' },
    parts: ['opamp', 'voltage-source'],
    challenge: {
      brief:
        'This microphone gives waves of 0.2 V from peak to peak. The recorder wants 2 V. **Amplify by exactly ten.** Not nine and not eleven.',
      lesson:
        'An **op-amp** compares its two inputs and amplifies the difference 100 000 times or more. Alone that is useless, because the output only slams from one supply to the other.\n\nThe trick is **feedback**. Send part of the output back to the − input, and the op-amp moves its output until both inputs are equal. If two resistors feed back a tenth of the output, the output has to be ten times the input. The op-amp does the work, but the resistors set the gain: **1 + R2 ÷ R1**.\n\nThe spare gain is what keeps it exact. It shrinks as the frequency rises, so a cheap op-amp runs out of it at the top of the audio range.',
      hints: [
        'Microphone to the + input. The op-amp also needs both supplies: +9 V on top and −9 V below.',
        'One resistor from the output to the − input, a second from the − input to ground.',
        'The gain is 1 + R2 ÷ R1. For ten, R2 has to be nine times R1.',
        'For the bonus, 18 kΩ and 2 kΩ are exactly nine to one. Two in a row work as well: 82 kΩ and 8.2 kΩ make 90.2 kΩ, over 10 kΩ.',
      ],
      debrief: {
        shown:
          'Two resistors set the gain, and the op-amp made it come true. Preamps, mixers and equalizers are built on this one idea.',
        tries: [
          'Raise the microphone to 1 V. The output runs into the supplies, and the tops are cut flat.',
          'Take away the resistor to ground. The gain falls to exactly one.',
        ],
        real: "A JRC4558 holds two op-amps. Connect the unused one's output to its − input, and its + input to ground, so that it stays quiet. Put 0.1 µF from each supply pin to ground.\n\nWithout a second supply, you can make a middle voltage from two resistors. The headphone amp and the overdrive pedal show how.",
      },
      listen: [{ signal: 'load.a', loudest: 1.5 }],
      given: [
        signalSource(
          'microphone',
          'Microphone',
          { x: 0, y: 0 },
          {
            frequency: 1000,
            amplitude: 0.1,
            output_resistance: 600,
          },
        ),
        supply('positive', '+9 V supply', { x: 8, y: 0 }, { voltage: 9 }),
        supply('negative', '−9 V supply', { x: 8, y: 8 }, { voltage: 9 }),
        resistor('load', 'Recorder input', { x: 28, y: 0 }, { resistance: 47_000 }),
        ground({ x: 0, y: 4 }),
      ],
      wired: [
        ['microphone.ref', 'ground.gnd'],
        ['positive.minus', 'microphone.ref'],
        ['negative.plus', 'positive.minus'],
        ['load.b', 'positive.minus'],
      ],
      tests: [
        {
          id: 'middle',
          set: [{ part: 'microphone', param: 'frequency', value: 1000 }],
          settle: 0.02,
          window: 0.01,
        },
        {
          id: 'high',
          set: [{ part: 'microphone', param: 'frequency', value: 20_000 }],
          settle: 0.02,
          window: 0.0005,
        },
      ],
      goals: [
        {
          id: 'gain',
          text: 'The recorder input gets about 2 V from peak to peak (1.9 to 2.1 V).',
          test: 'middle',
          measure: { quantity: 'peak_to_peak', signal: output },
          min: 1.9,
          max: 2.1,
          unit: 'V',
        },
        {
          id: 'clean',
          text: 'The distortion at the recorder input is at most 0.1 %.',
          test: 'middle',
          measure: { quantity: 'distortion', signal: output, frequency: 1000 },
          max: 0.001,
          unit: '%',
        },
      ],
      bonuses: [
        {
          id: 'exact',
          text: 'The recorder input gets almost exactly 2 V (1.98 to 2.02 V), at 1 kHz and at 20 kHz.',
          reward: 10,
          goals: [
            {
              id: 'middle',
              test: 'middle',
              measure: { quantity: 'peak_to_peak', signal: output },
              min: 1.98,
              max: 2.02,
              unit: 'V',
            },
            {
              id: 'high',
              test: 'high',
              measure: { quantity: 'peak_to_peak', signal: output },
              min: 1.98,
              max: 2.02,
              unit: 'V',
            },
          ],
        },
      ],
      reward: 25,
      solutions: {
        goals: {
          parts: {
            u: { type: 'opamp', preset: 'RC4558' },
            r1: { type: 'resistor', params: { resistance: 10_000 } },
            r2: { type: 'resistor', params: { resistance: 91_000 } },
          },
          wires: [
            ['microphone.out', 'u.in+'],
            ['positive.plus', 'u.v+'],
            ['negative.minus', 'u.v-'],
            ['u.out', 'load.a'],
            ['u.out', 'r2.a'],
            ['r2.b', 'u.in-'],
            ['r1.a', 'u.in-'],
            ['r1.b', 'ground.gnd'],
          ],
        },
        bonuses: {
          parts: {
            u: { type: 'opamp', preset: 'RC4558' },
            r1: { type: 'resistor', params: { resistance: 10_000 } },
            r2: { type: 'resistor', params: { resistance: 82_000 } },
            r3: { type: 'resistor', params: { resistance: 8200 } },
          },
          wires: [
            ['microphone.out', 'u.in+'],
            ['positive.plus', 'u.v+'],
            ['negative.minus', 'u.v-'],
            ['u.out', 'load.a'],
            ['u.out', 'r2.a'],
            ['r2.b', 'r3.a'],
            ['r3.b', 'u.in-'],
            ['r1.a', 'u.in-'],
            ['r1.b', 'ground.gnd'],
          ],
        },
      },
    },
  },
  {
    id: 'make-it-bigger',
    path: 'amplifiers',
    title: 'Make it bigger',
    summary: 'Hold a transistor halfway open, and it copies a small wave as a large one.',
    after: ['small-moves-big'],
    at: { x: 0.5, y: -13 },
    picture: [{ type: 'guitar-pickup' }],
    parts: ['npn', 'pnp', 'electrolytic-capacitor'],
    challenge: {
      brief:
        'A guitar pickup swings by 20 mV to each side, too small for the next stage. **Make them at least 25 times bigger with a single transistor**, and keep the shape of the wave.',
      lesson:
        'As a switch, the transistor is either on or off. An amplifier needs it **halfway open**, so it can go both ways. Setting that resting point is called **biasing**. Aim for a collector that rests near the middle of the supply.\n\nTwo resistors hold the base at a steady voltage. The emitter follows 0.65 V below it, and the emitter resistor turns that into a steady current. Now the resistors decide, and not the transistor, whose β varies wildly.\n\nThe wave comes in through a coupling capacitor. It wiggles the current, and the collector resistor turns the wiggle into a large voltage, upside down. The gain is about **collector resistor ÷ emitter resistor**. To get more, let a large capacitor bypass part of the emitter resistor. The part that remains keeps the wave clean.',
      hints: [
        'Base divider, collector resistor to +9 V, emitter resistor to ground, and capacitors at the input and output.',
        'Aim for 1 mA: 47 kΩ and 10 kΩ at the base, about 5 kΩ at the collector, about 820 Ω in total at the emitter.',
        'That alone has a gain of about 6. Split the emitter resistor and put a large capacitor across the bigger part.',
        'With 82 Ω left in the path of the signal, the gain is about 40.',
      ],
      debrief: {
        shown:
          'One transistor, held halfway open, made a whisper into a signal. The first transistor radios were little more than a few of these in a row.',
        tries: [
          'Take the bypass capacitor away. The gain drops to about 6, and the wave gets cleaner.',
          'Raise the pickup to 200 mV and watch the wave hit the top and the bottom.',
          'Swap the 2N3904 for another NPN. The gain hardly moves, because the resistors decide.',
        ],
        real: 'Before you connect a signal, measure the collector. It should rest at 3 to 5 V. If it sits near 9 V or near zero, check the resistors at the base.',
      },
      listen: [{ signal: 'load.a', loudest: 1 }],
      given: [
        signalSource(
          'pickup',
          'Pickup',
          { x: 0, y: 0 },
          {
            frequency: 1000,
            amplitude: 0.02,
            output_resistance: 600,
          },
        ),
        supply('supply', '9 V supply', { x: 8, y: 0 }, { voltage: 9 }),
        resistor('load', 'Next stage', { x: 28, y: 0 }, { resistance: 100_000 }),
        ground({ x: 0, y: 4 }),
      ],
      wired: [
        ['pickup.ref', 'ground.gnd'],
        ['supply.minus', 'pickup.ref'],
        ['load.b', 'supply.minus'],
      ],
      tests: [
        { id: 'on', settle: 0.1, window: 0.01 },
        { id: 'other', vary: { param: 'bf', factor: 2 }, settle: 0.1, window: 0.01 },
      ],
      goals: [
        {
          id: 'gain',
          text: 'The next stage gets at least 1 V from peak to peak.',
          test: 'on',
          measure: { quantity: 'peak_to_peak', signal: output },
          min: 1,
          unit: 'V',
        },
        {
          id: 'clean',
          text: 'The distortion at the next stage is at most 2 %.',
          test: 'on',
          measure: { quantity: 'distortion', signal: output, frequency: 1000 },
          max: 0.02,
          unit: '%',
        },
        {
          id: 'centred',
          text: 'The signal at the next stage is centered on 0 V, within 0.2 V.',
          test: 'on',
          measure: { quantity: 'mean', signal: output },
          min: -0.2,
          max: 0.2,
          unit: 'V',
        },
        {
          id: 'other',
          text: 'The test swaps in a 2N3904 with twice the current gain. The next stage still gets at least 1 V.',
          test: 'other',
          measure: { quantity: 'peak_to_peak', signal: output },
          min: 1,
          unit: 'V',
        },
        {
          id: 'bent',
          text: 'With that other 2N3904, the distortion is still at most 2 %.',
          test: 'other',
          measure: { quantity: 'distortion', signal: output, frequency: 1000 },
          max: 0.02,
          unit: '%',
        },
      ],
      bonuses: [
        {
          id: 'clean',
          text: 'The distortion at the next stage is at most 0.5 %.',
          reward: 10,
          goals: [
            {
              id: 'clean',
              test: 'on',
              measure: { quantity: 'distortion', signal: output, frequency: 1000 },
              max: 0.005,
              unit: '%',
            },
          ],
        },
      ],
      reward: 30,
      solutions: {
        goals: commonEmitter(4700, 82),
        bonuses: commonEmitter(5600, 150),
      },
    },
  },
  {
    id: 'push-harder',
    path: 'amplifiers',
    title: 'Push harder',
    summary: 'A follower adds no voltage, only the strength to drive a real load.',
    after: ['small-moves-big', 'gain-you-can-trust'],
    at: { x: 10.5, y: -13 },
    picture: [{ type: 'npn', preset: 'TIP41C' }],
    parts: ['npn', 'opamp', 'voltage-source', 'electrolytic-capacitor'],
    challenge: {
      brief:
        'This preamp makes a good 1 V wave, but it is weak: connect the headphones directly and almost nothing is left. **Give it the strength to drive 100 Ω**, without making the wave any bigger.',
      lesson:
        'Every source has an **output resistance**. The preamp has 1 kΩ, and with 100 Ω of headphones it forms a voltage divider that leaves a tenth.\n\nA **follower** copies a voltage and supplies the current itself. With a transistor, take the output from the emitter: it follows the base, 0.65 V lower, and the preamp only has to feed the base. With an op-amp, connect the output straight to the − input.\n\nThe transistor follower can only push. Pulling is left to the resistor below it, so a steady current has to flow all the time, larger than the largest peak. This is **class A**: simple and clean, but hungry.',
      hints: [
        'Either build works: a transistor with its output at the emitter, or an op-amp with its output tied to the − input.',
        'Transistor: collector to +9 V, and a resistor from the emitter to −9 V that carries more than 10 mA.',
        'The emitter rests at −0.7 V, so block that with a large capacitor before the headphones.',
        'For the bonus, use the version that draws no more current than the wave needs.',
      ],
      debrief: {
        shown:
          'The wave did not grow, but now it can do work. Between a weak source and a heavy load there is nearly always a follower.',
        tries: [
          'Connect the headphones to the preamp directly and compare.',
          'With the transistor version, make the emitter resistor larger. The lower half of the wave is cut off once the resistor can no longer pull enough.',
        ],
        real: 'In the transistor version, more than 8 V stand across the resistor all the time. With 470 Ω that is 0.15 W, not far from what a small resistor can take.',
      },
      listen: [{ signal: 'load.a', loudest: 1 }],
      given: [
        signalSource(
          'preamp',
          'Preamp',
          { x: 0, y: 0 },
          {
            frequency: 1000,
            amplitude: 1,
            output_resistance: 1000,
          },
        ),
        supply('positive', '+9 V supply', { x: 8, y: 0 }, { voltage: 9 }),
        supply('negative', '−9 V supply', { x: 8, y: 8 }, { voltage: 9 }),
        resistor('load', 'Headphones', { x: 28, y: 0 }, { resistance: 100 }),
        ground({ x: 0, y: 4 }),
      ],
      wired: [
        ['preamp.ref', 'ground.gnd'],
        ['positive.minus', 'preamp.ref'],
        ['negative.plus', 'positive.minus'],
        ['load.b', 'positive.minus'],
      ],
      tests: [{ id: 'on', settle: 0.5, window: 0.01 }],
      goals: [
        {
          id: 'strong',
          text: 'The headphones get about 2 V from peak to peak (1.8 to 2.2 V).',
          test: 'on',
          measure: { quantity: 'peak_to_peak', signal: output },
          min: 1.8,
          max: 2.2,
          unit: 'V',
        },
        {
          id: 'clean',
          text: 'The distortion at the headphones is at most 2 %.',
          test: 'on',
          measure: { quantity: 'distortion', signal: output, frequency: 1000 },
          max: 0.02,
          unit: '%',
        },
        {
          id: 'centred',
          text: 'The signal at the headphones is centered on 0 V, within 50 mV.',
          test: 'on',
          measure: { quantity: 'mean', signal: output },
          min: -0.05,
          max: 0.05,
          unit: 'V',
        },
      ],
      bonuses: [
        {
          id: 'frugal',
          text: 'The +9 V supply gives at most 6 mA on average.',
          reward: 5,
          goals: [
            {
              id: 'current',
              test: 'on',
              measure: { quantity: 'mean', signal: { kind: 'current', into: 'positive.minus' } },
              max: 0.006,
              unit: 'A',
            },
          ],
        },
      ],
      reward: 25,
      solutions: {
        goals: {
          parts: {
            q: { type: 'npn', preset: 'S8050' },
            r: { type: 'resistor', params: { resistance: 470 } },
            c: { type: 'electrolytic-capacitor', params: { capacitance: 0.001 } },
          },
          wires: [
            ['preamp.out', 'q.base'],
            ['positive.plus', 'q.collector'],
            ['q.emitter', 'r.a'],
            ['r.b', 'negative.minus'],
            ['q.emitter', 'c.minus'],
            ['c.plus', 'load.a'],
          ],
        },
        bonuses: {
          parts: { u: { type: 'opamp', preset: 'RC4558' } },
          wires: [
            ['preamp.out', 'u.in+'],
            ['u.out', 'u.in-'],
            ['positive.plus', 'u.v+'],
            ['negative.minus', 'u.v-'],
            ['u.out', 'load.a'],
          ],
        },
      },
    },
  },
  {
    id: 'build-headphone-amp',
    path: 'amplifiers',
    title: 'Build: headphone amp',
    summary: 'Clean, quiet and strong enough for 32 Ω. Plug your own music into it.',
    after: ['make-it-bigger', 'push-harder'],
    at: { x: 3, y: -18.5 },
    picture: 'headphone-amp',
    parts: ['npn', 'pnp', 'opamp', 'diode', 'loudspeaker', 'electrolytic-capacitor'],
    challenge: {
      brief:
        'Everything on this path, in one box. A phone gives 0.5 V peaks, and these 32 Ω headphones want nearly four times that, with 60 mA behind it. **Build an amplifier that runs from a single 9 V battery.**',
      lesson:
        'An op-amp gives you exact gain, but only about 30 mA. Two transistors behind it add the strength: an **NPN** pushes and a **PNP** pulls. Neither does anything until its base is 0.65 V away, so the wave gets a flat spot at zero, called **crossover distortion**. Take the feedback from *after* the transistors, and the op-amp hurries through the gap and hides it.\n\nWith one battery there is no negative side. Make a **virtual ground** at half the battery voltage with two equal resistors and a capacitor, and let the whole signal ride on it. Capacitors at the input and the output keep that 4.5 V away from the phone and the headphones.\n\nThe output capacitor and the headphones form a high-pass filter. At 32 Ω it takes hundreds of microfarads to keep the bass.',
      hints: [
        'Start with the op-amp alone: + input held at half the battery voltage, gain of about 4, everything coupled through capacitors.',
        'The resistor that sets the gain ends in a capacitor to ground, so the steady 4.5 V is not amplified.',
        'Then add an NPN to the battery and a PNP to ground. Both bases go to the op-amp, both emitters to the output. Move the feedback resistor to the emitters.',
        'For 40 Hz into 32 Ω, the output capacitor needs 220 µF or more. For the bonus, compare how fast the op-amps are.',
      ],
      debrief: {
        shown:
          'Gain, strength, a middle voltage and feedback around it all: that is a complete amplifier, and the ones you can buy have the same parts inside.',
        tries: [
          "Take the feedback from the op-amp's output again. You can hear and see the gap at zero come back.",
          'Halve the output capacitor and listen to the bass.',
          'Put a recording from the parts list in place of the phone and listen to your own music.',
        ],
        real: 'It passes without the capacitor at the middle voltage, because this battery is perfect. A real one sags with every loud note, and that capacitor keeps it out of the sound.\n\nBefore you plug in headphones, measure their output with the multimeter: after a few seconds it should show no steady voltage. Start with the volume down, and not with the headphones on your ears.',
      },
      listen: [{ signal: 'headphone.plus', loudest: 2.5 }],
      given: [
        signalSource(
          'phone',
          'Phone',
          { x: 0, y: 0 },
          {
            frequency: 1000,
            amplitude: 0.5,
            output_resistance: 50,
          },
        ),
        {
          id: 'battery',
          type: 'battery',
          role: 'Battery',
          at: { x: 8, y: 0 },
          rotation: 90,
          preset: '9 V block',
        },
        {
          id: 'headphone',
          type: 'loudspeaker',
          role: 'Headphones',
          at: { x: 34, y: 1 },
          preset: 'headphone 32 ohm',
        },
        ground({ x: 0, y: 4 }),
      ],
      wired: [
        ['phone.ref', 'ground.gnd'],
        ['battery.minus', 'phone.ref'],
        ['headphone.minus', 'battery.minus'],
      ],
      tests: [
        {
          id: 'loud',
          set: [{ part: 'phone', param: 'frequency', value: 1000 }],
          settle: 0.3,
          window: 0.01,
        },
        {
          id: 'bass',
          set: [
            { part: 'phone', param: 'frequency', value: 40 },
            // Loud bass would move the small cones further than they can go.
            { part: 'phone', param: 'amplitude', value: 0.1 },
          ],
          settle: 0.3,
          window: 0.1,
        },
        {
          id: 'silence',
          set: [{ part: 'phone', param: 'amplitude', value: 0 }],
          settle: 0.3,
          window: 0.01,
        },
      ],
      goals: [
        {
          id: 'loud',
          text: 'At 1 kHz, the headphones get at least 3.6 V from peak to peak.',
          test: 'loud',
          measure: { quantity: 'peak_to_peak', signal: headphone },
          min: 3.6,
          unit: 'V',
        },
        {
          id: 'clean',
          text: 'At 1 kHz, the distortion at the headphones is at most 2 %.',
          test: 'loud',
          measure: { quantity: 'distortion', signal: headphone, frequency: 1000 },
          max: 0.02,
          unit: '%',
        },
        {
          id: 'bass',
          text: 'A quiet 40 Hz note gives the headphones at least 0.6 V from peak to peak.',
          test: 'bass',
          measure: { quantity: 'peak_to_peak', signal: headphone },
          min: 0.6,
          unit: 'V',
        },
        {
          id: 'centred',
          text: 'In silence, the steady voltage across the headphones is at most 20 mV.',
          test: 'silence',
          measure: { quantity: 'mean', signal: headphone },
          min: -0.02,
          max: 0.02,
          unit: 'V',
        },
      ],
      bonuses: [
        {
          id: 'hifi',
          text: 'At 1 kHz, the distortion at the headphones is at most 0.15 %.',
          reward: 10,
          goals: [
            {
              id: 'clean',
              test: 'loud',
              measure: { quantity: 'distortion', signal: headphone, frequency: 1000 },
              max: 0.0015,
              unit: '%',
            },
          ],
        },
        {
          id: 'battery',
          text: 'In silence, the battery gives at most 5 mA.',
          reward: 10,
          goals: [
            {
              id: 'idle',
              test: 'silence',
              measure: { quantity: 'mean', signal: { kind: 'current', into: 'battery.minus' } },
              max: 0.005,
              unit: 'A',
            },
          ],
        },
      ],
      reward: 50,
      solutions: {
        goals: {
          parts: {
            u: { type: 'opamp', preset: 'NE5532' },
            q1: { type: 'npn', preset: 'S8050' },
            q2: { type: 'pnp', preset: 'S8550' },
            top: { type: 'resistor', params: { resistance: 10_000 } },
            bottom: { type: 'resistor', params: { resistance: 10_000 } },
            half: { type: 'electrolytic-capacitor', params: { capacitance: 1e-4 } },
            bias: { type: 'resistor', params: { resistance: 100_000 } },
            in: { type: 'capacitor', params: { capacitance: 1e-6 } },
            r1: { type: 'resistor', params: { resistance: 10_000 } },
            r2: { type: 'resistor', params: { resistance: 30_000 } },
            c1: { type: 'capacitor', params: { capacitance: 1e-5 } },
            out: { type: 'electrolytic-capacitor', params: { capacitance: 4.7e-4 } },
          },
          wires: [
            ['battery.plus', 'top.a'],
            ['top.b', 'bottom.a'],
            ['bottom.b', 'ground.gnd'],
            ['half.plus', 'top.b'],
            ['half.minus', 'ground.gnd'],
            ['bias.a', 'top.b'],
            ['bias.b', 'u.in+'],
            ['phone.out', 'in.a'],
            ['in.b', 'u.in+'],
            ['battery.plus', 'u.v+'],
            ['u.v-', 'ground.gnd'],
            ['u.out', 'q1.base'],
            ['u.out', 'q2.base'],
            ['battery.plus', 'q1.collector'],
            ['q2.collector', 'ground.gnd'],
            ['q1.emitter', 'q2.emitter'],
            ['q1.emitter', 'r2.a'],
            ['r2.b', 'u.in-'],
            ['r1.a', 'u.in-'],
            ['r1.b', 'c1.a'],
            ['c1.b', 'ground.gnd'],
            ['q1.emitter', 'out.plus'],
            ['out.minus', 'headphone.plus'],
          ],
        },
      },
    },
  },
];
