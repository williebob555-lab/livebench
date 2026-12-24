import type { Skill } from '../model/types.ts';
import { ledLoop } from './bench.ts';

/** Four short steps in a row. After the last one, every path is open. */
export const introduction: Skill[] = [
  {
    id: 'close-the-loop',
    path: null,
    title: 'Close the loop',
    summary: 'Current only flows when it has a way back.',
    after: [],
    at: { x: 1, y: 19 },
    picture: [{ type: 'lamp', light: '#ffd27a' }],
    parts: ['battery', 'lamp', 'switch', 'ground'],
    challenge: {
      brief:
        'There is a battery and a lamp on the bench. **Make the lamp light, and let the switch turn it on and off.**',
      lesson:
        'A battery pushes electric charge around a closed path, called a **circuit**. If the path is broken anywhere, nothing moves, and that is all a switch does: it breaks the path.\n\nIt does not matter whether the switch sits before or after the lamp. The current is the same everywhere along a single loop, because charge does not pile up anywhere. Slow time down and watch it: it starts moving everywhere at once.\n\nThe **ground** symbol marks the point we call 0 V. Every other voltage is measured from there.',
      hints: [
        'Follow the path with your finger, starting at the battery\u2019s plus. Can you get back to its minus without lifting it?',
        'You need three wires: battery to switch, switch to lamp, and lamp back to the battery.',
      ],
      tip: 'Drag from one terminal to another to lay a wire. **Run** starts the circuit, and a click on the switch flips it. If something goes wrong, undo it or turn back time. Nothing here is damaged for good.',
      debrief: {
        shown:
          'One complete path, one current. Every circuit from here on, from a flashlight to an amplifier, is made of loops like this one.',
        tries: [
          'Move the switch to the other side of the lamp. It works just as well.',
          'Take away the wire back to the battery and point at the terminals. The voltage is still there, but nothing flows.',
          'Slow time down and flip the switch. The filament needs a moment to heat up.',
        ],
        real: 'A 9 V battery, a small lamp for 9 or 12 V and two jumper wires will do. Never join plus and minus of a battery directly: without the lamp, hardly anything holds the current back, and the battery gets hot.',
      },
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
          text: 'With the switch closed, the lamp is bright (at least 60 %).',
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
          text: 'With the switch open, the lamp is dark.',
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
    at: { x: -1, y: 14.6 },
    picture: [{ type: 'resistor', params: { resistance: 680 } }],
    parts: ['resistor', 'led'],
    gift: 'meter-basic',
    challenge: {
      brief:
        'An LED takes as much current as it can get, and burns out. **Light it from the 9 V battery with about 10 mA.**\n\nIf you like, connect it directly first and watch. You can always rewind.',
      lesson:
        'Voltage pushes, resistance holds back, and current is the result: **I = V ÷ R**. This is Ohm\u2019s law, and you will use it for everything that follows.\n\nAn LED does not follow it. Below about 2 V hardly anything flows, and just above it the current shoots up. So the LED does not take what the resistor leaves over. It is the other way round: **the LED takes its 2 V first, and the resistor gets the rest**: 9 V − 2 V = 7 V. For 10 mA it needs 7 V ÷ 0.01 A = 700 Ω.\n\nResistors come in standard values. 680 Ω is the closest one, and it is close enough.',
      hints: [
        'The resistor and the LED share one loop, so the same current flows through both.',
        'The LED keeps about 2 V for itself. The resistor gets the remaining 7 V.',
        '7 V ÷ 10 mA = 700 Ω. Pick a standard value near it, and mind which way round the LED goes.',
      ],
      tip: 'Drag parts from the list on the left. Select one, and the inspector shows its value for you to change, and what it is doing right now. Point at anything on the bench to read its voltage or current.',
      debrief: {
        shown:
          'You chose the current by choosing a resistance. The same sum, voltage left over divided by the current you want, sets the brightness of every indicator light on your equipment.',
        tries: [
          'Swap the resistor for 330 Ω. The current doubles, but the light hardly looks twice as bright.',
          'Turn the LED around on this bench. Nothing burns, and nothing lights.',
          'Take a blue LED from the parts list and move the wires over to it. It keeps about 3 V for itself, so less is left for the resistor and the current drops.',
        ],
        real: 'The longer leg of an LED is its plus side. Get it right the first time: most LEDs are rated for only 5 V the wrong way round, and 9 V can damage them. Modern LEDs are bright at 2 to 5 mA already, so 1.5 kΩ or 2.2 kΩ on 9 V also works well.',
      },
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
          text: 'The current through the LED is about 10 mA (9 to 11 mA).',
          loop: ledLoop,
          test: 'on',
          measure: { quantity: 'mean', signal: { kind: 'current', into: 'led.anode' } },
          min: 0.009,
          max: 0.011,
          unit: 'A',
        },
      ],
      bonuses: [
        {
          id: 'exact',
          text: 'The current through the LED is almost exactly 10 mA (9.8 to 10.2 mA).',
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
    at: { x: 1.5, y: 10.2 },
    picture: [{ type: 'potentiometer' }],
    parts: ['potentiometer'],
    challenge: {
      brief:
        'The device on the right needs 3 V, and all you have is 9 V. **Bring the 9 V down to 3 V for it.**\n\nTwo resistors do that. You will put them in and work out how large they have to be.',
      lesson:
        'Two resistors between 9 V and ground carry the same current, so each takes a share of the voltage that matches its share of the resistance. This is a **voltage divider**: V = 9 V × R2 ÷ (R1 + R2).\n\nThat formula is only right while nothing is connected. The device is a third resistor beside R2, which pulls the voltage down. This is called **loading**, and it is behind many puzzles in audio, such as why a guitar sounds dull through the wrong input.\n\nA **potentiometer** is a divider with a movable middle. Every volume knob is one.',
      hints: [
        'Two resistors in a row, from 9 V to ground. The device connects to the middle.',
        'Without the device, 2 kΩ over 1 kΩ gives 3 V. With it, the voltage sinks a little, so make the upper resistor slightly smaller.',
      ],
      tip: 'Select a resistor, and you can type an exact value in the inspector.',
      debrief: {
        shown:
          'Two resistors set a voltage, and whatever you connect there changes it. The rule of thumb: let the divider carry at least ten times the current that the load takes.',
        tries: [
          'Make both resistors a hundred times larger. Without the device you still get 3 V. With it, almost nothing is left.',
          'Replace both with a potentiometer, which is yours now. Drag its handle while the circuit runs.',
        ],
        real: 'Measure with your multimeter before and after you connect the load. A divider suits signals and settings. To power something, use a regulator, which you meet on the power path.',
      },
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
          fixed: ['resistance'],
        },
        { id: 'ground', type: 'ground', role: 'Ground', at: { x: 0, y: 4 } },
      ],
      wired: [
        ['battery.minus', 'ground.gnd'],
        ['load.b', 'battery.minus'],
      ],
      later: ['potentiometer'],
      tests: [
        { id: 'on', settle: 0.01, window: 0.01 },
        {
          id: 'rest',
          set: [{ part: 'load', param: 'resistance', value: 15_000 }],
          settle: 0.01,
          window: 0.01,
        },
      ],
      goals: [
        {
          id: 'voltage',
          text: 'When the device is on, it gets about 3 V (2.85 to 3.15 V).',
          test: 'on',
          measure: {
            quantity: 'mean',
            signal: { kind: 'voltage', plus: 'load.a', minus: 'load.b' },
          },
          min: 2.85,
          max: 3.15,
          unit: 'V',
        },
        {
          id: 'rest',
          text: 'On standby, the device takes a third less current. It still gets about 3 V (2.85 to 3.15 V).',
          test: 'rest',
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
          text: 'The battery gives less than 1.5 mA.',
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
            r1: { type: 'resistor', params: { resistance: 4300 } },
            r2: { type: 'resistor', params: { resistance: 2700 } },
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
    at: { x: 0.8, y: 6.6 },
    picture: [{ type: 'capacitor', params: { capacitance: 1e-6 } }],
    parts: ['capacitor', 'signal-source'],
    gift: 'scope-pocket',
    challenge: {
      brief:
        'A music player gives a signal that swings around 4.5 V. The amplifier behind it wants a swing around 0 V, because it would make the steady part bigger too, and push its speaker to one side. **Remove the steady part and keep the music, bass included.** And do it quickly, or the speaker thumps when the player is switched on.',
      lesson:
        'A capacitor holds a voltage and only passes current while that voltage changes. The steady 4.5 V ends up across the capacitor, and the music rides through on top. Almost every audio device does this at its input and output, and calls it a **coupling capacitor**.\n\nIt is not equally open to all frequencies. The slower the change, the harder it gets. Together with the resistance behind it, the capacitor has a **corner frequency**, f = 1 ÷ (2π × R × C), below which the signal fades. Larger capacitor, deeper bass.\n\nYour first oscilloscope comes with this one. Put one probe on each side of the capacitor.',
      hints: [
        'One capacitor between the player and the amplifier input is all it takes. The question is how large.',
        'To keep 50 Hz, the corner should lie well below it: C = 1 ÷ (2π × 10 kΩ × f).',
        'With 10 kΩ, 1 µF puts the corner at 16 Hz.',
      ],
      tip: 'The oscilloscope is in the parts list, under instruments. Drag its probe tips onto the places you want to see. To change the note, select the music player and set its frequency.',
      debrief: {
        shown:
          'One capacitor kept the steady voltage out and let the sound through. You will find one at the input and output of nearly every audio device.',
        tries: [
          'Shrink the capacitor to 10 nF and compare 100 Hz with 5 kHz. Only the high notes are left, as in a tiny radio.',
          'Put a probe on each side of the capacitor. It is the same wave, 4.5 V apart.',
        ],
        real: 'A film or ceramic capacitor can go in either way round. With an electrolytic one, the plus side belongs where the steady voltage is higher, which is at the player here.',
      },
      listen: [{ signal: 'input.a', loudest: 1 }],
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
          id: 'start',
          set: [{ part: 'player', param: 'frequency', value: 1000 }],
          begin: 'power_on',
          settle: 0.15,
          window: 0.01,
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
          text: 'The amplifier input gets less than 20 mV of steady voltage.',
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
          text: 'At 1 kHz, the amplifier input gets at least 95 % of the player’s signal.',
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
          text: 'At 50 Hz, the amplifier input gets at least 70 % of the player’s signal.',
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
        {
          id: 'quick',
          text: 'The steady voltage falls below 50 mV within 0.15 s of switching on.',
          test: 'start',
          measure: {
            quantity: 'mean',
            signal: { kind: 'voltage', plus: 'input.a', minus: 'input.b' },
          },
          min: -0.05,
          max: 0.05,
          unit: 'V',
        },
      ],
      bonuses: [
        {
          id: 'deep',
          text: 'At 20 Hz, the lowest note we can hear, the amplifier input gets at least 90 % of the player’s signal.',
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
