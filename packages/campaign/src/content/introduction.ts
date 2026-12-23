import type { Skill } from '../model/types.ts';

/** Four short steps in a row. After the last one, every path is open. */
export const introduction: Skill[] = [
  {
    id: 'close-the-loop',
    path: null,
    title: 'Close the loop',
    summary: 'Current only flows when it has a way back.',
    after: [],
    at: { x: 0, y: 14.5 },
    glyph: 'M12 4a7 7 0 1 1-6.1 3.6M5 4v4h4M9 12h2l1-3 2 6 1-3h1',
    parts: ['battery', 'lamp', 'switch', 'ground'],
    challenge: {
      brief:
        'There is a battery and a lamp on the bench. **Make the lamp light, and let the switch turn it on and off.**\n\nDrag from one terminal to another to lay a wire.',
      lesson:
        'A battery pushes electric charge around a closed path, called a **circuit**. If the path is broken anywhere, nothing moves, and that is all a switch does: it breaks the path.\n\nIt does not matter whether the switch sits before or after the lamp. The current is the same everywhere along a single loop, because charge does not pile up anywhere. Slow time down and watch it: it starts moving everywhere at once.\n\nThe **ground** symbol marks the point we call 0 V. Every other voltage is measured from there.',
      hints: [
        'Follow the path with your finger, starting at the battery\u2019s plus. Can you get back to its minus without lifting it?',
        'You need three wires: battery to switch, switch to lamp, and lamp back to the battery.',
      ],
      given: [
        {
          id: 'battery',
          type: 'battery',
          role: 'Battery',
          at: { x: 0, y: 0 },
          rotation: 90,
          preset: '9 V block',
        },
        {
          id: 'switch',
          type: 'switch',
          role: 'Switch',
          at: { x: 8, y: -6 },
          params: { closed: true },
        },
        {
          id: 'lamp',
          type: 'lamp',
          role: 'Lamp',
          at: { x: 16, y: 0 },
          rotation: 90,
          params: { voltage: 9, power: 0.9 },
        },
        { id: 'ground', type: 'ground', role: 'Ground', at: { x: 0, y: 4 } },
      ],
      wired: [['battery.minus', 'ground.gnd']],
      tests: [
        {
          id: 'on',
          set: [{ part: 'switch', param: 'closed', value: 1 }],
          begin: 'power_on',
          settle: 0.5,
          window: 0.1,
        },
        {
          id: 'off',
          set: [{ part: 'switch', param: 'closed', value: 0 }],
          begin: 'power_on',
          settle: 0.5,
          window: 0.1,
        },
      ],
      goals: [
        {
          id: 'lit',
          text: 'The lamp is bright when the switch is closed',
          test: 'on',
          measure: {
            quantity: 'mean',
            signal: { kind: 'state', part: 'lamp', state: 'brightness' },
          },
          min: 0.6,
          unit: '%',
        },
        {
          id: 'dark',
          text: 'The lamp is dark when the switch is open',
          test: 'off',
          measure: {
            quantity: 'max',
            signal: { kind: 'state', part: 'lamp', state: 'brightness' },
          },
          max: 0.01,
          unit: '%',
        },
      ],
      bonuses: [],
      reward: 15,
      solutions: {
        goals: {
          parts: {},
          wires: [
            ['battery.plus', 'switch.a'],
            ['switch.b', 'lamp.a'],
            ['lamp.b', 'battery.minus'],
          ],
        },
      },
    },
  },
  {
    id: 'set-the-current',
    path: null,
    title: 'Set the current',
    summary: 'A resistor decides how much current a voltage can push.',
    after: ['close-the-loop'],
    at: { x: 0, y: 11 },
    glyph: 'M2 12h4l1.5-4 3 8 3-8 3 8 1.5-4h4',
    parts: ['resistor', 'led'],
    gift: 'meter-basic',
    challenge: {
      brief:
        'An LED takes as much current as it can get, and burns out. **Light it from the 9 V battery with about 10 mA.**\n\nGo ahead and connect it directly first. You can always rewind.',
      lesson:
        'Voltage pushes, resistance holds back, and current is the result: **I = V ÷ R**. This is Ohm\u2019s law, and you will use it for everything that follows.\n\nAn LED does not follow it. Below about 2 V hardly anything flows, and just above it the current shoots up. So let the LED have its 2 V and make a resistor deal with the rest: 9 V − 2 V = 7 V. For 10 mA it needs 7 V ÷ 0.01 A = 700 Ω.\n\nResistors come in standard values. 680 Ω is the closest one, and it is close enough.',
      hints: [
        'The resistor and the LED share one loop, so the same current flows through both.',
        'The LED keeps about 2 V for itself. The resistor gets the remaining 7 V.',
        '7 V ÷ 10 mA = 700 Ω. Pick a standard value near it, and mind which way round the LED goes.',
      ],
      given: [
        {
          id: 'battery',
          type: 'battery',
          role: 'Battery',
          at: { x: 0, y: 0 },
          rotation: 90,
          preset: '9 V block',
        },
        { id: 'led', type: 'led', role: 'LED', at: { x: 16, y: 0 }, rotation: 90, preset: 'red' },
        { id: 'ground', type: 'ground', role: 'Ground', at: { x: 0, y: 4 } },
      ],
      wired: [
        ['battery.minus', 'ground.gnd'],
        ['led.cathode', 'battery.minus'],
      ],
      tests: [{ id: 'on', begin: 'power_on', settle: 1, window: 0.1 }],
      goals: [
        {
          id: 'current',
          text: 'Between 8 and 12 mA flows through the LED',
          test: 'on',
          measure: { quantity: 'mean', signal: { kind: 'current', into: 'led.anode' } },
          min: 0.008,
          max: 0.012,
          unit: 'A',
        },
      ],
      bonuses: [
        {
          id: 'exact',
          text: 'Get within 2 % of 10 mA',
          reward: 5,
          goals: [
            {
              id: 'current',
              test: 'on',
              measure: { quantity: 'mean', signal: { kind: 'current', into: 'led.anode' } },
              min: 0.0098,
              max: 0.0102,
              unit: 'A',
            },
          ],
        },
      ],
      reward: 15,
      solutions: {
        goals: {
          parts: { r: { type: 'resistor', params: { resistance: 680 } } },
          wires: [
            ['battery.plus', 'r.a'],
            ['r.b', 'led.anode'],
          ],
        },
        bonuses: {
          parts: {
            r: { type: 'resistor', params: { resistance: 680 } },
            r2: { type: 'resistor', params: { resistance: 33 } },
          },
          wires: [
            ['battery.plus', 'r.a'],
            ['r.b', 'r2.a'],
            ['r2.b', 'led.anode'],
          ],
        },
      },
    },
  },
  {
    id: 'split-the-voltage',
    path: null,
    title: 'Split the voltage',
    summary: 'Two resistors in a row share a voltage. So does every volume knob.',
    after: ['set-the-current'],
    at: { x: 0, y: 7.5 },
    glyph: 'M12 2v3M9 5h6v6H9zM12 11v2M9 13h6v6H9zM12 19v3M12 12h9',
    parts: ['potentiometer'],
    challenge: {
      brief:
        'The device on the right needs 3 V, and all you have is 9 V. **Give it 3 V, within 5 %.**\n\nThe device takes some current itself. Watch what that does to your voltage.',
      lesson:
        'Two resistors between 9 V and ground carry the same current, so each takes a share of the voltage that matches its share of the resistance. This is a **voltage divider**: V = 9 V × R2 ÷ (R1 + R2).\n\nThat formula is only right while nothing is connected. The device is a third resistor beside R2, which pulls the voltage down. This is called **loading**, and it is behind many puzzles in audio, such as why a guitar sounds dull through the wrong input.\n\nA **potentiometer** is a divider with a movable middle. Every volume knob is one.',
      hints: [
        'Two resistors in a row, from 9 V to ground. The device connects to the middle.',
        'Without the device, 2 kΩ over 1 kΩ gives 3 V. With it, the voltage sinks a little, so make the upper resistor slightly smaller.',
      ],
      given: [
        {
          id: 'battery',
          type: 'battery',
          role: 'Battery',
          at: { x: 0, y: 0 },
          rotation: 90,
          preset: '9 V block',
        },
        {
          id: 'load',
          type: 'resistor',
          role: 'Device',
          at: { x: 18, y: 0 },
          rotation: 90,
          params: { resistance: 10_000 },
        },
        { id: 'ground', type: 'ground', role: 'Ground', at: { x: 0, y: 4 } },
      ],
      wired: [
        ['battery.minus', 'ground.gnd'],
        ['load.b', 'battery.minus'],
      ],
      tests: [{ id: 'on', settle: 0.01, window: 0.01 }],
      goals: [
        {
          id: 'voltage',
          text: 'The device gets between 2.85 and 3.15 V',
          test: 'on',
          measure: {
            quantity: 'mean',
            signal: { kind: 'voltage', plus: 'load.a', minus: 'load.b' },
          },
          min: 2.85,
          max: 3.15,
          unit: 'V',
        },
      ],
      bonuses: [
        {
          id: 'thrifty',
          text: 'Take less than 1.5 mA from the battery',
          reward: 5,
          goals: [
            {
              id: 'current',
              test: 'on',
              measure: { quantity: 'mean', signal: { kind: 'current', into: 'battery.minus' } },
              max: 0.0015,
              unit: 'A',
            },
          ],
        },
      ],
      reward: 15,
      solutions: {
        goals: {
          parts: {
            r1: { type: 'resistor', params: { resistance: 1800 } },
            r2: { type: 'resistor', params: { resistance: 1000 } },
          },
          wires: [
            ['battery.plus', 'r1.a'],
            ['r1.b', 'load.a'],
            ['r2.a', 'load.a'],
            ['r2.b', 'ground.gnd'],
          ],
        },
        bonuses: {
          parts: {
            r1: { type: 'resistor', params: { resistance: 6200 } },
            r2: { type: 'resistor', params: { resistance: 4300 } },
          },
          wires: [
            ['battery.plus', 'r1.a'],
            ['r1.b', 'load.a'],
            ['r2.a', 'load.a'],
            ['r2.b', 'ground.gnd'],
          ],
        },
      },
    },
  },
  {
    id: 'let-the-music-through',
    path: null,
    title: 'Let the music through',
    summary:
      'Sound is a voltage that keeps changing. A capacitor passes the change and blocks the rest.',
    after: ['split-the-voltage'],
    at: { x: 0, y: 4 },
    glyph: 'M2 12c1.5-5 3-5 4 0M10 6v12M14 6v12M18 12c1 5 2.5 5 4 0M6 12h4M14 12h4',
    parts: ['capacitor', 'signal-source'],
    gift: 'scope-pocket',
    challenge: {
      brief:
        'A music player gives a signal that swings around 4.5 V. Headphones want it to swing around 0 V, because a steady voltage only pushes the diaphragm to one side and heats the coil. **Remove the steady part and keep the music, bass included.**',
      lesson:
        'A capacitor holds a voltage and only passes current while that voltage changes. The steady 4.5 V ends up across the capacitor, and the music rides through on top. Almost every audio device does this at its input and output, and calls it a **coupling capacitor**.\n\nIt is not equally open to all frequencies. The slower the change, the harder it gets. Together with the resistance behind it, the capacitor has a **corner frequency**, f = 1 ÷ (2π × R × C), below which the signal fades. Larger capacitor, deeper bass.\n\nYour first oscilloscope comes with this one. Put one probe on each side of the capacitor.',
      hints: [
        'One capacitor between the player and the amplifier input is all it takes. The question is how large.',
        'To keep 50 Hz, the corner should lie well below it: C = 1 ÷ (2π × 10 kΩ × f).',
        'With 10 kΩ, 1 µF puts the corner at 16 Hz.',
      ],
      given: [
        {
          id: 'player',
          type: 'signal-source',
          role: 'Music player',
          at: { x: 0, y: 0 },
          rotation: 90,
          params: { frequency: 1000, amplitude: 0.5, offset: 4.5, output_resistance: 50 },
        },
        {
          id: 'input',
          type: 'resistor',
          role: 'Amplifier input',
          at: { x: 18, y: 0 },
          rotation: 90,
          params: { resistance: 10_000 },
        },
        { id: 'ground', type: 'ground', role: 'Ground', at: { x: 0, y: 4 } },
      ],
      wired: [
        ['player.ref', 'ground.gnd'],
        ['input.b', 'player.ref'],
      ],
      tests: [
        {
          id: 'middle',
          set: [{ part: 'player', param: 'frequency', value: 1000 }],
          settle: 0.05,
          window: 0.02,
        },
        {
          id: 'bass',
          set: [{ part: 'player', param: 'frequency', value: 50 }],
          settle: 0.4,
          window: 0.1,
        },
        {
          id: 'deep',
          set: [{ part: 'player', param: 'frequency', value: 20 }],
          settle: 0.5,
          window: 0.2,
        },
      ],
      goals: [
        {
          id: 'steady',
          text: 'Less than 20 mV of steady voltage is left',
          test: 'middle',
          measure: {
            quantity: 'mean',
            signal: { kind: 'voltage', plus: 'input.a', minus: 'input.b' },
          },
          min: -0.02,
          max: 0.02,
          unit: 'V',
        },
        {
          id: 'middle',
          text: 'At 1 kHz, at least 95 % of the music arrives',
          test: 'middle',
          measure: {
            quantity: 'gain',
            input: { kind: 'voltage', plus: 'player.out', minus: 'player.ref' },
            output: { kind: 'voltage', plus: 'input.a', minus: 'input.b' },
            frequency: 1000,
          },
          min: 0.95,
          unit: '%',
        },
        {
          id: 'bass',
          text: 'At 50 Hz, at least 70 % arrives',
          test: 'bass',
          measure: {
            quantity: 'gain',
            input: { kind: 'voltage', plus: 'player.out', minus: 'player.ref' },
            output: { kind: 'voltage', plus: 'input.a', minus: 'input.b' },
            frequency: 50,
          },
          min: 0.7,
          unit: '%',
        },
      ],
      bonuses: [
        {
          id: 'deep',
          text: 'Keep 90 % even at 20 Hz, the lowest note we can hear',
          reward: 5,
          goals: [
            {
              id: 'deep',
              test: 'deep',
              measure: {
                quantity: 'gain',
                input: { kind: 'voltage', plus: 'player.out', minus: 'player.ref' },
                output: { kind: 'voltage', plus: 'input.a', minus: 'input.b' },
                frequency: 20,
              },
              min: 0.9,
              unit: '%',
            },
          ],
        },
      ],
      reward: 20,
      solutions: {
        goals: {
          parts: { c: { type: 'capacitor', params: { capacitance: 4.7e-7 } } },
          wires: [
            ['player.out', 'c.a'],
            ['c.b', 'input.a'],
          ],
        },
        bonuses: {
          parts: { c: { type: 'capacitor', params: { capacitance: 2.2e-6 } } },
          wires: [
            ['player.out', 'c.a'],
            ['c.b', 'input.a'],
          ],
        },
      },
    },
  },
];
