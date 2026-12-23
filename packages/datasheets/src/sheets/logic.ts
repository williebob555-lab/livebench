import { catalog, type PartDefinition } from '@livebench/catalog';
import type { Characteristic, DataSheet, Lesson, Pin } from '../types.ts';
import { DIP } from './amplifiers.ts';
import { across, limit, measured, temperature, ti } from './shared.ts';

interface Chip {
  /** Without the '74HC'. */
  code: string;
  kind: string;
  /** Number and date of the maker's document. */
  document: string;
  /** Typical and largest delay in nanoseconds at 4.5 V and 25 °C. */
  delays: [name: string, typ: number, max: number][];
  /** Guaranteed and typical clock frequency in megahertz at 4.5 V. */
  clock?: [min: number, typ: number];
  /** What has to be ready before the clock, in nanoseconds at 4.5 V. */
  setup?: [name: string, min: number][];
  /** Outputs made for the long wires of a bus carry 6 mA instead of 4 mA. */
  isBus?: boolean;
  /** Supply current at rest in microamperes. */
  rest: number;
  hasThreeStates?: boolean;
  isSchmitt?: boolean;
  isOpenDrain?: boolean;
  lessons: Lesson[];
  /** How to try it with a few wires. */
  test: string;
}

const RULES: Lesson = {
  title: 'Rules for every 74HC chip',
  text: '100 nF from V_CC to ground, right at the chip. Every input you do not use goes to V_CC or ground: an open one drifts through the middle, where the chip oscillates and gets warm. Unused outputs stay open.\n\nIt works from 2 to 6 V. An older 74LS chip or a 3.3 V device does not reach the 3.5 V that it wants as a high level at 5 V. Use a 74HCT chip there.',
};

const OPEN_LINE: Lesson = {
  title: 'Sharing a line',
  text: 'Several outputs may be on one wire, as long as only one at a time is switched on. If two are on and disagree, they short the supply through each other. While none is on, the line hangs in the air, so give it a 10 kΩ resistor to the supply or ground.',
};

const pinsOf = (definition: PartDefinition): Pin[] => {
  const place = definition.packageFor?.({});
  const legs = place?.legs ?? [];
  return legs.map((leg, index) => {
    const id = Object.entries(place?.terminals ?? {}).find(
      ([, at]) => at.x === leg.x && at.y === leg.y,
    )?.[0];
    const terminal = definition.terminals.find((one) => one.id === id);
    const number = index + 1;
    if (!terminal) return { number, name: 'NC', does: 'Not connected inside.' };
    const name =
      terminal.id === 'vcc' ? 'V_CC' : terminal.id === 'gnd' ? 'GND' : terminal.id.toUpperCase();
    return {
      number,
      name,
      terminal: terminal.id,
      does:
        terminal.id === 'vcc'
          ? 'Supply, 2 to 6 V. 100 nF from here to ground.'
          : terminal.id === 'gnd'
            ? 'Ground.'
            : // The catalog names the pins in lower case, and the drawing in upper case.
              (terminal.help ?? '').replace(/\b(\d?q[a-h]?\d?)\b/g, (pin) => pin.toUpperCase()),
    };
  });
};

const nano = (value: number) => Number((value * 1e-9).toPrecision(3));

/** Values that hold for the whole family. From the document of the 74HC00 and each chip's own. */
function characteristics(chip: Chip): Characteristic[] {
  const load = chip.isBus ? 6e-3 : 4e-3;
  const mA = `${load * 1e3} mA`;
  return [
    ...(chip.isSchmitt
      ? [
          measured('Switching level, rising', 'V', [1.55, 2.5, 3.13], {
            symbol: 'V_T+',
            at: 'V_CC = 4.5 V',
            meaning: 'The input has to rise above this before the output reacts.',
          }),
          measured('Switching level, falling', 'V', [0.9, 1.6, 2.45], {
            symbol: 'V_T-',
            at: 'V_CC = 4.5 V',
            meaning: 'And fall below this before it reacts again.',
          }),
          measured('Distance between the two', 'V', [0.4, 0.9, 2.1], {
            symbol: 'ΔV_T',
            at: 'V_CC = 4.5 V',
            meaning:
              'Noise smaller than this does nothing. The levels differ much from chip to chip, so do not build a precise oscillator with it.',
          }),
        ]
      : [
          measured('Input voltage that counts as high', 'V', [3.15, null, null], {
            symbol: 'V_IH',
            at: 'V_CC = 4.5 V',
            meaning: 'Always 70 % of the supply: 3.5 V at 5 V.',
          }),
          measured('Input voltage that counts as low', 'V', [null, null, 1.35], {
            symbol: 'V_IL',
            at: 'V_CC = 4.5 V',
            meaning: '30 % of the supply: 1.5 V at 5 V. Anything in between is nothing.',
          }),
        ]),
    ...(chip.isOpenDrain
      ? []
      : [
          measured('Output voltage when high', 'V', [3.98, 4.3, null], {
            symbol: 'V_OH',
            at: `V_CC = 4.5 V, ${mA}`,
            meaning: 'Without a load it reaches the supply.',
          }),
        ]),
    measured('Output voltage when low', 'V', [null, 0.17, 0.26], {
      symbol: 'V_OL',
      at: `V_CC = 4.5 V, ${mA}`,
    }),
    ...chip.delays.map(([name, typ, max], index) =>
      measured(name, 's', [null, nano(typ), nano(max)], {
        symbol: 't_pd',
        at: 'V_CC = 4.5 V, 50 pF',
        ...(index === 0 && {
          meaning:
            'The time from the input to the output. At 2 V it takes about five times longer, and with long wires more.',
        }),
      }),
    ),
    ...(chip.clock
      ? [
          measured('Clock frequency', 'Hz', [chip.clock[0] * 1e6, chip.clock[1] * 1e6, null], {
            symbol: 'f_max',
            at: 'V_CC = 4.5 V',
            meaning: 'Plan with the lower number.',
          }),
        ]
      : []),
    ...(chip.setup ?? []).map(([name, min], index) =>
      measured(name, 's', [nano(min), null, null], {
        symbol: 't_su',
        at: 'V_CC = 4.5 V',
        ...(index === 0 && {
          meaning:
            'The input has to be steady for this long before the clock edge. If it changes right then, the output may hesitate or take the wrong value.',
        }),
      }),
    ),
    ...(chip.hasThreeStates
      ? [
          measured('Leakage of an output that has let go', 'A', [null, null, 0.5e-6], {
            symbol: 'I_OZ',
            at: 'V_CC = 6 V',
          }),
        ]
      : []),
    measured('Input current', 'A', [null, null, 100e-9], {
      symbol: 'I_I',
      at: 'V_CC = 6 V',
      meaning: 'Practically none. That is why an open input picks up everything around it.',
    }),
    measured('Input capacitance', 'F', [null, 3e-12, 10e-12], { symbol: 'C_i' }),
    measured('Supply current at rest', 'A', [null, null, chip.rest * 1e-6], {
      symbol: 'I_CC',
      at: 'V_CC = 6 V, no load',
      meaning: 'It needs current only while it switches, more with every megahertz.',
    }),
  ];
}

function logicSheet(chip: Chip): DataSheet {
  const id = `74HC${chip.code}`;
  const definition = catalog.get(id);
  if (!definition) throw new Error(`The catalog has no ${id}`);
  const pins = pinsOf(definition);
  const part = id === '74HC30' ? 'cd74hc30' : `sn${id.toLowerCase()}`;
  const [each, all] = chip.isBus ? [0.035, 0.07] : [0.025, 0.05];
  return {
    id,
    aliases: [`SN74HC${chip.code}`, `74${chip.code}`, chip.code, 'logic'],
    kind: chip.kind,
    category: 'logic',
    part: { type: id },
    lead: definition.explanation.summary,
    ...DIP,
    packageName: `DIP-${pins.length}`,
    pins,
    ratings: [
      limit('Supply voltage', 'V', 7, {
        symbol: 'V_CC',
        min: -0.5,
        probe: across('vcc', 'gnd'),
        meaning:
          'Use it with 2 to 6 V. A 9 V battery kills it. So does the wrong polarity, at once.',
      }),
      limit('Current of one output', 'A', each, {
        symbol: 'I_O',
        meaning: `In either direction. The levels below only hold up to ${chip.isBus ? 6 : 4} mA. An LED with 1 kΩ is fine.`,
      }),
      limit('Current through V_CC or GND', 'A', all, {
        meaning: 'All outputs together. Eight LEDs with 10 mA each are too much.',
      }),
      limit('Current through the input diodes', 'A', 0.02, {
        symbol: 'I_IK',
        meaning:
          'Flows when an input is above the supply or below ground, for example when the chip has no supply but its inputs do.',
      }),
      limit('Junction temperature', '°C', 150, { symbol: 'T_J', probe: temperature }),
    ],
    characteristics: characteristics(chip),
    ...(definition.truth && { truth: definition.truth }),
    lessons: [
      { title: 'How it works', text: definition.explanation.howItWorks },
      ...chip.lessons,
      ...(chip.hasThreeStates ? [OPEN_LINE] : []),
      RULES,
    ],
    test: `${chip.test}\n\nThe LCR-T4 cannot test chips.`,
    sources: [ti(`${part.toUpperCase()}`, chip.document, part)],
  };
}

const GATE_TEST =
  'Supply it with 5 V, tie all inputs to ground, and connect an LED with 1 kΩ from one output to ground. Move the inputs of that gate to 5 V one by one and compare with the truth table. Then do the next gate.';

const REGISTER_TEST =
  'Clock it by hand with a button that has been cleaned of its bouncing by a 74HC14. A bare button gives several clocks each time.';

const CHIPS: Chip[] = [
  {
    code: '00',
    kind: 'Four NAND gates',
    document: 'SCLS181H, August 2021',
    delays: [['Delay', 9, 18]],
    rest: 2,
    lessons: [
      {
        title: 'All other gates from this one',
        text: 'Join both inputs, and it is an inverter. Put that behind a NAND, and you have an AND. Two inverters in front of a NAND make an OR. Four NANDs make an exclusive OR, which is one whole chip.',
      },
      {
        title: 'A button that does not bounce',
        text: 'Two gates, the output of each to one input of the other, are a latch. Connect the free inputs to the outer contacts of a changeover switch, each with 10 kΩ to 5 V, and its middle to ground. The first touch flips the latch, and the bouncing after it changes nothing.',
      },
    ],
    test: GATE_TEST,
  },
  {
    code: '02',
    kind: 'Four NOR gates',
    document: 'SCLS076G, December 2020',
    delays: [['Delay', 9, 18]],
    rest: 2,
    lessons: [
      {
        title: 'Mind the legs',
        text: 'Here a gate begins with its output: leg 1 is an output, and 2 and 3 are inputs. In a 74HC00 it is the other way round. Swapping the two chips connects outputs with outputs.',
      },
      {
        title: 'A latch for high pulses',
        text: 'Two gates crossed over make a latch that is set and reset by a short high level. Both inputs high at the same time make both outputs low, and what comes after that is chance.',
      },
    ],
    test: GATE_TEST,
  },
  {
    code: '04',
    kind: 'Six inverters',
    document: 'SCLS078H, April 2021',
    delays: [['Delay', 9, 19]],
    rest: 2,
    lessons: [
      {
        title: 'Not for slow signals',
        text: 'When its input rises slowly, the output chatters for as long as it is in the middle. The maker allows at most 0.5 µs for an edge at 4.5 V. Behind a capacitor, a button or a sensor, use a 74HC14.',
      },
      {
        title: 'As an audio amplifier',
        text: 'With 1 MΩ from output to input, the inverter rests in the middle and amplifies small signals. Cheap fuzz pedals do that. But then it takes several milliamperes all the time. The unbuffered 74HCU04 is made for it and is more stable.',
      },
    ],
    test: GATE_TEST,
  },
  {
    code: '05',
    kind: 'Six inverters with open outputs',
    document: 'SCLS080F, April 2021',
    delays: [
      ['Delay, letting go', 13, 23],
      ['Delay, pulling down', 9, 17],
    ],
    rest: 2,
    isOpenDrain: true,
    lessons: [
      {
        title: 'The resistor',
        text: '1 kΩ to 10 kΩ from each output to the supply. A small one is fast, a large one saves current: with 50 pF of wiring, 10 kΩ need about 0.5 µs to pull the line up, and 1 kΩ only 50 ns.',
      },
      {
        title: 'Wired together',
        text: 'Join several outputs with one resistor: the line is high only if all of them let go, which is a NOR of all the inputs without another gate. Buses such as I²C work like this. Ordinary outputs must never be joined.',
      },
      {
        title: 'No higher voltage',
        text: 'Unlike a ULN2003, its outputs must stay below its own supply. A diode inside conducts otherwise.',
      },
    ],
    test: 'Supply it with 5 V and tie all inputs to ground. Put an LED with 1 kΩ from 5 V to an output, not to ground. It lights when the input is high.',
  },
  {
    code: '08',
    kind: 'Four AND gates',
    document: 'SCLS081J, February 2025',
    delays: [['Delay', 10, 20]],
    rest: 2,
    lessons: [
      {
        title: 'A valve for a signal',
        text: 'A 1 kHz clock at A and a switch at B: the tone only passes while the switch is high. If the switch opens in the middle of a pulse, a short stump comes out, which a counter may or may not count. Let a flip-flop hold the switch signal in step with the clock.',
      },
    ],
    test: GATE_TEST,
  },
  {
    code: '10',
    kind: 'Three NAND gates with three inputs',
    document: 'SCLS083E, April 2021',
    delays: [['Delay', 10, 19]],
    rest: 2,
    lessons: [
      {
        title: 'Recognizing a number',
        text: 'A counter that should go from 0 to 6 has to return at 7, which is 111 in binary. Connect its three outputs to the three inputs: the output goes low exactly at 7, and can clear a 74HC163.',
      },
      {
        title: 'Mind the legs',
        text: 'The third input of gate 1 is leg 13 and its output leg 12, on the other side from the first two.',
      },
    ],
    test: GATE_TEST,
  },
  {
    code: '14',
    kind: 'Six inverters with hysteresis',
    document: 'SCLS085L, February 2025',
    delays: [['Delay', 12, 25]],
    rest: 2,
    isSchmitt: true,
    lessons: [
      {
        title: 'An oscillator from one gate',
        text: 'A resistor from output to input and a capacitor from input to ground. The capacitor is charged and emptied between the two levels, and the frequency is roughly 1.2 / (R × C) at 5 V: about 1.2 kHz with 10 kΩ and 100 nF. Another chip may differ by 30 %, so make the resistor adjustable.',
      },
      {
        title: 'Cleaning a button',
        text: 'Button to ground, 10 kΩ to 5 V, and from there 10 kΩ to the input with 1 µF to ground. The capacitor swallows the bouncing, and the gate turns the slow rise into one clean edge.',
      },
    ],
    test: 'Build the oscillator above with 100 kΩ and 10 µF, and an LED with 1 kΩ at the output. It has to blink about once a second. All six can be tested that way.',
  },
  {
    code: '21',
    kind: 'Two AND gates with four inputs',
    document: 'SCLS087F, June 2021',
    delays: [['Delay', 14, 22]],
    rest: 2,
    lessons: [
      {
        title: 'All of four conditions',
        text: 'Its output is high only when four things are true, for example when all four outputs of a counter are high: that is 15. Inputs that you do not need go to 5 V, not to ground, or the output stays low for ever.',
      },
    ],
    test: GATE_TEST,
  },
  {
    code: '30',
    kind: 'One NAND gate with eight inputs',
    document: 'SCHS121E, April 2021',
    delays: [['Delay', 9, 18]],
    rest: 2,
    lessons: [
      {
        title: 'Watching a whole byte',
        text: 'Its output goes low only at 1111 1111, the number 255. With inverters in front of some inputs it recognizes any other number. Alarm systems use it the other way round: eight closed contacts keep it low, and any that opens makes it high.',
      },
    ],
    test: GATE_TEST,
  },
  {
    code: '32',
    kind: 'Four OR gates',
    document: 'SCLS200F, April 2021',
    delays: [['Delay', 10, 20]],
    rest: 2,
    lessons: [
      {
        title: 'Collecting signals',
        text: 'Several causes for one result: any of two buttons rings the bell. Two gates in a row take three inputs. With signals that are low when active, an AND does this job: its output goes low when at least one input does.',
      },
    ],
    test: GATE_TEST,
  },
  {
    code: '132',
    kind: 'Four NAND gates with hysteresis',
    document: 'SCLS034H, January 2021',
    delays: [['Delay up to 85 °C', 18, 31]],
    rest: 2,
    isSchmitt: true,
    lessons: [
      {
        title: 'An oscillator with a switch',
        text: 'Resistor from the output to input A, capacitor from A to ground, as with the 74HC14. Input B starts and stops it: low means silence, with the output resting high. Two of them, the slow one switching the fast one, make a siren.',
      },
      {
        title: 'Instead of a 74HC00',
        text: 'It has the same legs and does the same, so it can take its place anywhere. It is only a little slower, and it forgives slow inputs.',
      },
    ],
    test: GATE_TEST,
  },
  {
    code: '74',
    kind: 'Two D flip-flops with preset and clear',
    document: 'SCLS094F, June 2021',
    delays: [
      ['Delay from the clock', 20, 35],
      ['Delay from preset or clear', 20, 46],
    ],
    clock: [31, 50],
    setup: [['Data before the clock', 20]],
    rest: 4,
    lessons: [
      {
        title: 'Dividing by two',
        text: 'Connect /Q with D. At every rise of the clock it turns over, so the output has half the frequency, and it is on for exactly half the time whatever the clock looks like. This is how a 555 becomes a clean square wave.',
      },
      {
        title: 'A button that switches on and off',
        text: 'The same circuit with a cleaned button as its clock: one press on, the next press off. 10 kΩ from /CLR to 5 V and 100 nF from there to ground make sure that it starts switched off.',
      },
      {
        title: 'Preset and clear',
        text: 'Tie both to 5 V if you do not use them. Left open, they flip it at random.',
      },
    ],
    test: REGISTER_TEST,
  },
  {
    code: '174',
    kind: 'Six D flip-flops',
    document: 'SCLS119E, February 2022',
    delays: [['Delay from the clock', 17, 32]],
    clock: [31, 44],
    setup: [['Data before the clock', 20]],
    rest: 8,
    lessons: [
      {
        title: 'In step',
        text: 'Signals that pass through different numbers of gates arrive at different times, and their combination flickers in between. Six flip-flops with one clock take them all over at the same instant, after everything has settled.',
      },
    ],
    test: REGISTER_TEST,
  },
  {
    code: '273',
    kind: 'Eight D flip-flops with clear',
    document: 'SCLS136F, April 2022',
    delays: [['Delay from the clock', 15, 32]],
    clock: [27, 50],
    setup: [['Data before the clock', 20]],
    rest: 8,
    lessons: [
      {
        title: 'Holding a byte',
        text: 'Eight LEDs that keep showing what was on a bus at one moment: data to the inputs, one clock, and the outputs stay although the bus moves on. The clear input makes them dark at the start, which a 74HC374 cannot do.',
      },
    ],
    test: REGISTER_TEST,
  },
  {
    code: '373',
    kind: 'Eight latches with outputs that let go',
    document: 'SCLS140G, February 2025',
    delays: [
      ['Delay from the data', 15, 30],
      ['Delay from LE', 18, 35],
    ],
    setup: [['Data before LE falls', 10]],
    isBus: true,
    rest: 8,
    hasThreeStates: true,
    lessons: [
      {
        title: 'Latch or flip-flop?',
        text: 'A latch is transparent for as long as LE is high: every change of the input goes straight through. A flip-flop such as the 74HC374 only looks at the moment of the edge. In a counter or a shift register a latch would race through several steps at once.',
      },
    ],
    test: 'With /OE low and LE high, an LED at an output follows its input. Set LE low, and it must keep its last state while the input changes.',
  },
  {
    code: '374',
    kind: 'Eight D flip-flops with outputs that let go',
    document: 'SCLS141G, April 2022',
    delays: [['Delay from the clock', 17, 36]],
    clock: [30, 60],
    setup: [['Data before the clock', 20]],
    isBus: true,
    rest: 8,
    hasThreeStates: true,
    lessons: [
      {
        title: 'After switching on',
        text: 'It starts with random bits and has no clear input. Keep /OE high until the first clock, and nobody sees them.',
      },
    ],
    test: REGISTER_TEST,
  },
  {
    code: '573',
    kind: 'Eight latches, inputs opposite outputs',
    document: 'SCLS147G, April 2022',
    delays: [
      ['Delay from the data', 26, 35],
      ['Delay from LE', 27, 35],
    ],
    setup: [['Data before LE falls', 10]],
    isBus: true,
    rest: 8,
    hasThreeStates: true,
    lessons: [
      {
        title: 'Why it exists',
        text: 'It does the same as the 74HC373, but all inputs are on the left and all outputs on the right. Eight wires then run straight through, which on a breadboard is worth a lot.',
      },
    ],
    test: 'With /OE low and LE high, an LED at an output follows its input. Set LE low, and it must keep its last state while the input changes.',
  },
  {
    code: '574',
    kind: 'Eight D flip-flops, inputs opposite outputs',
    document: 'SCLS148H, May 2022',
    delays: [['Delay from the clock', 28, 36]],
    clock: [30, 36],
    setup: [['Data before the clock', 20]],
    isBus: true,
    rest: 8,
    hasThreeStates: true,
    lessons: [
      {
        title: 'A simple digital-to-analog converter',
        text: 'Eight outputs into a ladder of 10 kΩ and 20 kΩ resistors make a voltage out of a byte. Because all outputs change at the same clock edge, the voltage steps cleanly. Two 10 kΩ in series make a 20 kΩ that matches.',
      },
    ],
    test: REGISTER_TEST,
  },
  {
    code: '163',
    kind: 'Counter from 0 to 15, in step with the clock',
    document: 'SCLS298D, October 2003',
    delays: [
      ['Delay from the clock to a count output', 25, 41],
      ['Delay from the clock to RCO', 24, 43],
    ],
    clock: [31, 40],
    setup: [
      ['Data A to D before the clock', 30],
      ['/LOAD before the clock', 27],
      ['ENP and ENT before the clock', 34],
      ['/CLR before the clock', 32],
    ],
    rest: 8,
    lessons: [
      {
        title: 'Counting to any number',
        text: 'It clears only with the clock, not at once. So to count from 0 to 9, let a NAND see QA and QD (1 + 8 = 9) and connect it to /CLR. 9 is shown for a whole period, and then comes 0. With a counter that clears at once you would have to decode 10, and get a short spike.',
      },
      {
        title: 'More than four bits',
        text: 'Give all chips the same clock, and connect RCO of the first with ENT of the next. All outputs then change together.',
      },
    ],
    test: `${REGISTER_TEST} /CLR, /LOAD, ENP and ENT go to 5 V. Four LEDs at QA to QD must count in binary.`,
  },
  {
    code: '393',
    kind: 'Two counters from 0 to 15',
    document: 'SCLS143E, December 2024',
    delays: [
      ['Delay from the clock to QA', 15, 24],
      ['Delay from the clock to QD', 32, 58],
    ],
    clock: [31, 50],
    rest: 8,
    lessons: [
      {
        title: 'It ripples',
        text: 'Each stage is the clock of the next, so the outputs change one after the other. From 7 to 8 you see 6, 4 and 0 for some nanoseconds. LEDs do not mind, but gates that watch for a number see ghosts. Use a 74HC163 for that.',
      },
      {
        title: 'Dividing a frequency',
        text: 'QA has half the frequency, QB a quarter, QC an eighth and QD a sixteenth. QD of the first counter to the clock of the second makes it 1/256. From one tone you get eight octaves, the basis of old electronic organs.',
      },
    ],
    test: `${REGISTER_TEST} CLR goes to ground, not to 5 V. It counts when you let the clock fall.`,
  },
  {
    code: '164',
    kind: 'Shift register, one in, eight out',
    document: 'SCLS115G, September 2015',
    delays: [
      ['Delay from the clock', 23, 35],
      ['Delay from clear', 28, 41],
    ],
    clock: [31, 54],
    setup: [['Data before the clock', 20]],
    rest: 8,
    lessons: [
      {
        title: 'A running light',
        text: 'Clear it, let in a single high, and then only lows: the light moves from QA to QH with each clock. An inverter from QH back to the input makes a pattern that fills up and empties again, without any start.',
      },
      {
        title: 'Everything is visible',
        text: 'While you shift in a new pattern, the outputs flicker through all steps. If that disturbs, take a 74HC595, which has a second register for the outputs.',
      },
    ],
    test: `${REGISTER_TEST} A, B and /CLR go to 5 V: eight clocks light up eight LEDs one after the other.`,
  },
  {
    code: '165',
    kind: 'Shift register, eight in, one out',
    document: 'SCLS116H, December 2015',
    delays: [
      ['Delay from the clock', 15, 30],
      ['Delay from SH/LD', 20, 30],
    ],
    clock: [31, 50],
    setup: [['SER before the clock', 20]],
    rest: 8,
    lessons: [
      {
        title: 'Eight buttons on three wires',
        text: 'Pull SH/LD low for a moment, and it takes a picture of all eight inputs. H is at the output QH right away, before the first clock. Seven clocks bring the rest, G first. QH of one chip to SER of the next makes 16.',
      },
    ],
    test: 'Tie some inputs high and others low, 74HC14-cleaned button to CLK, INH to ground. Pulse SH/LD low, and read the pattern at QH while you clock.',
  },
  {
    code: '595',
    kind: 'Shift register with an output register',
    document: 'SCLS041J, October 2021',
    delays: [
      ['Delay from RCLK to the outputs', 17, 30],
      ['Delay from SRCLK to QH’', 17, 32],
    ],
    clock: [31, 38],
    setup: [['SER before SRCLK', 20]],
    isBus: true,
    rest: 8,
    hasThreeStates: true,
    lessons: [
      {
        title: 'Eight LEDs on three wires',
        text: 'Put a bit at SER, pulse SRCLK, eight times in all. Then one pulse at RCLK shows everything at once. The first bit ends up at QH. QH’ to SER of the next chip gives 16 outputs on the same three wires, and so on.',
      },
      {
        title: 'Too many LEDs',
        text: 'All outputs together may carry 70 mA. Eight LEDs therefore get at most 8 mA each: 470 Ω at 5 V for red ones gives 6.6 mA. For more, put a ULN2003 behind it.',
      },
      {
        title: 'Brightness',
        text: 'A fast square wave at /OE dims all eight together, in proportion to the time it is low.',
      },
    ],
    test: `${REGISTER_TEST} /OE to ground, /SRCLR to 5 V. Forgetting one of these two is the usual reason for a dark chip.`,
  },
  {
    code: '138',
    kind: 'Decoder, 3 to 8',
    document: 'SCLS107G, October 2021',
    delays: [['Delay', 18, 36]],
    rest: 8,
    lessons: [
      {
        title: 'Choosing one of eight',
        text: 'Computers use it to wake one of eight memory chips, whose select inputs are active low as well. To light one of eight LEDs, connect them from 5 V through one common 470 Ω resistor to the outputs, because the chosen output is the low one.',
      },
      {
        title: 'Ghosts between numbers',
        text: 'If the three inputs do not change at exactly the same time, a wrong output goes low for some nanoseconds. Hold one of the enables off until they have settled.',
      },
    ],
    test: 'G1 to 5 V, /G2A and /G2B to ground. Set A, B and C to a number and measure: only the output with that number is low.',
  },
  {
    code: '139',
    kind: 'Two decoders, 2 to 4',
    document: 'SCLS108E, February 2022',
    delays: [['Delay', 14, 35]],
    rest: 8,
    lessons: [
      {
        title: 'Sending a signal one of four ways',
        text: 'Feed the signal into /G instead of tying it to ground. It comes out at the output that A and B choose, while the other three stay high. The chip is then a distributor.',
      },
    ],
    test: '/G to ground. Set A and B to a number and measure: only the output with that number is low. Then do the same with the other half.',
  },
  {
    code: '157',
    kind: 'Four switches between two signals',
    document: 'SCLS113F, February 2025',
    delays: [
      ['Delay from the data', 13, 25],
      ['Delay from S', 18, 25],
    ],
    isBus: true,
    rest: 8,
    lessons: [
      {
        title: 'Only for digital signals',
        text: 'It passes on highs and lows, not voltages: an audio signal comes out as a square wave. For analog signals take a CD4066 or CD4053.',
      },
      {
        title: 'Four digits from two sources',
        text: 'One display for two counters: the first counter to the A inputs, the second to the B inputs, and S chooses which one is shown.',
      },
    ],
    test: '/G to ground, all A inputs to 5 V and all B inputs to ground. With S low all outputs are high, and with S high all are low.',
  },
  {
    code: '125',
    kind: 'Four buffers, enabled by a low level',
    document: 'SCLS104F, April 2021',
    delays: [
      ['Delay', 14, 24],
      ['Time to switch on', 16, 24],
      ['Time to let go', 17, 24],
    ],
    isBus: true,
    rest: 8,
    hasThreeStates: true,
    lessons: [
      {
        title: 'The third state',
        text: 'Neither high nor low, but gone. With the oscilloscope you see the line drift, and touching it with a 10 kΩ resistor to 5 V or ground decides what it is. That is also how you can prove that an output has let go.',
      },
    ],
    test: '/OE low: the output follows A. /OE high: with 10 kΩ to 5 V the output reads high, and with 10 kΩ to ground low.',
  },
  {
    code: '126',
    kind: 'Four buffers, enabled by a high level',
    document: 'SCLS103F, April 2021',
    delays: [
      ['Delay', 14, 24],
      ['Time to switch on', 16, 24],
      ['Time to let go', 17, 24],
    ],
    isBus: true,
    rest: 8,
    hasThreeStates: true,
    lessons: [
      {
        title: 'With a 74HC125',
        text: 'The same signal to the enable of a 74HC125 and a 74HC126 makes a switch between two sources: when one is on, the other lets go.',
      },
    ],
    test: 'OE high: the output follows A. OE low: with 10 kΩ to 5 V the output reads high, and with 10 kΩ to ground low.',
  },
  {
    code: '244',
    kind: 'Eight buffers in two groups',
    document: 'SCLS130I, February 2026',
    delays: [
      ['Delay', 13, 23],
      ['Time to switch on', 15, 30],
    ],
    isBus: true,
    rest: 8,
    hasThreeStates: true,
    lessons: [
      {
        title: 'Strength',
        text: 'It drives long wires, many inputs, or LEDs, for a chip that is too weak for that. All eight together may carry 70 mA.',
      },
      {
        title: 'Mind the legs',
        text: 'The groups run against each other: inputs of group 1 and outputs of group 2 alternate on the left, and the opposite on the right.',
      },
    ],
    test: 'Both /OE to ground: every output follows its input. Check each pair with an LED and 1 kΩ.',
  },
  {
    code: '245',
    kind: 'Eight buffers in either direction',
    document: 'SCLS131F, August 2022',
    delays: [
      ['Delay', 15, 21],
      ['Time to switch on', 23, 46],
    ],
    isBus: true,
    rest: 8,
    hasThreeStates: true,
    lessons: [
      {
        title: 'Changing direction',
        text: 'Set /OE high first, then change DIR, then set /OE low again. Otherwise, for a moment, its outputs work against whatever still drives the same wires.',
      },
    ],
    test: '/OE to ground and DIR to 5 V: B follows A. Take the wires off A, set DIR to ground, and A follows B.',
  },
];

export const logic: DataSheet[] = CHIPS.map(logicSheet);
