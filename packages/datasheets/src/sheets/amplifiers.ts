import type { Characteristic, DataSheet, Pin, Source } from '../types.ts';
import { across, limit, measured, st, temperature, ti, type Values } from './shared.ts';

export const DIP = {
  drawing: { kind: 'DIP' },
  orientation:
    'With the notch at the top, leg 1 is at the upper left. Count down the left side and up the right one. A dot marks leg 1 on some.',
  fit: 'Goes across the channel of a breadboard, so that every leg has a row of its own.',
} as const;

const AMPLIFIER_PIN = {
  out: 'Output of amplifier',
  'in-': 'Inverting input of amplifier',
  'in+': 'Non-inverting input of amplifier',
};

/** Pins of an op-amp package, from terminals such as 'out_a'. */
const opampPins = (order: string[], negative: string): Pin[] =>
  order.map((terminal, index) => {
    const number = index + 1;
    if (terminal === 'v+') {
      return {
        number,
        name: 'V+',
        terminal,
        does: 'Positive supply. 100 nF from here to ground, close by.',
      };
    }
    if (terminal === 'v-') return { number, name: 'V−', terminal, does: negative };
    const [kind, letter] = terminal.split('_') as [keyof typeof AMPLIFIER_PIN, string];
    const name = kind === 'out' ? 'OUT' : kind === 'in-' ? 'IN−' : 'IN+';
    const which = letter.toUpperCase();
    return { number, name: `${name} ${which}`, terminal, does: `${AMPLIFIER_PIN[kind]} ${which}.` };
  });

const DUAL = ['out_a', 'in-_a', 'in+_a', 'v-', 'in+_b', 'in-_b', 'out_b', 'v+'];
const QUAD = [
  'out_a',
  'in-_a',
  'in+_a',
  'v+',
  'in+_b',
  'in-_b',
  'out_b',
  'out_c',
  'in-_c',
  'in+_c',
  'v-',
  'in+_d',
  'in-_d',
  'out_d',
];

const offset = (values: Values): Characteristic =>
  measured('Input offset voltage', 'V', values, {
    symbol: 'V_OS',
    meaning:
      'An error that seems to be in series with the input. A stage with a gain of 100 shows it a hundred times larger at its output: 3 mV become 0.3 V.',
  });

const SWING = {
  title: 'How far the output goes',
  text: 'On 5 V the output only reaches about 3.5 V, because the upper limit is 1.5 V below the supply. The lower one is close to 0 V, but only if the load pulls downwards. The same limit holds for the inputs: they work from ground up to 1.5 V below the supply.\n\nFor the full range on 5 V, take a “rail-to-rail” type such as the MCP6002.',
};

const CROSSOVER = {
  title: 'Why it sounds harsh',
  text: 'To save current, its output stage is switched off at small currents. Each time the current changes direction there is a small step. With loads below about 10 kΩ you hear it as rasping on quiet passages. A resistor of 4.7 kΩ from the output to ground keeps one half always on and removes it. Or use a 4558.',
};

const UNUSED = {
  title: 'Amplifiers you do not use',
  text: 'Do not leave them open: they oscillate or clip and disturb the others. Join the output with the inverting input, and connect the other input to a voltage in the middle of the supply.',
};

/** What the LM358 and the LM324 have in common: they contain the same amplifier. */
const singleSupply = (first: 'LM358' | 'LM324'): Characteristic[] => [
  offset([null, 3e-3, 7e-3]),
  measured('Input current', 'A', [null, 20e-9, 250e-9], {
    symbol: 'I_B',
    meaning:
      'It flows out of the inputs. Across 100 kΩ, 250 nA make 25 mV of error, so keep the resistors below that.',
  }),
  measured('Gain without feedback', '', [25e3, 100e3, null], {
    symbol: 'A_VD',
    check: { measure: 'param', param: 'gain' },
  }),
  ...(first === 'LM358'
    ? [
        measured('Gain-bandwidth product', 'Hz', [null, 0.7e6, null], {
          symbol: 'GBW',
          check: { measure: 'param', param: 'gain_bandwidth' } as const,
          meaning:
            'Gain times bandwidth. With a gain of 10 it works up to 70 kHz, and with 100 only up to 7 kHz, which is audible.',
        }),
        measured('Slew rate', 'V/µs', [null, 0.3, null], {
          symbol: 'SR',
          check: { measure: 'param', param: 'slew_rate', factor: 1e-6 } as const,
          meaning:
            'The steepest slope of the output. A sine wave of 5 V peak needs 0.63 V/µs at 20 kHz, so this one turns it into a triangle above 9.5 kHz.',
        }),
        measured('Noise', 'nV/√Hz', [null, 40, null], {
          symbol: 'e_n',
          at: '1 kHz',
          check: { measure: 'param', param: 'noise_voltage', factor: 1e9 } as const,
          meaning: 'About as much as a resistor of 100 kΩ. Too much for a microphone.',
        }),
      ]
    : []),
  measured('Highest output voltage, below the supply', 'V', [null, null, 1.5], {
    symbol: 'V+ − V_OH',
    at: 'Load 2 kΩ or more, 5 V supply',
    check: { measure: 'param', param: 'headroom_high' },
  }),
  measured('Lowest output voltage', 'V', [null, 5e-3, 20e-3], {
    symbol: 'V_OL',
    at: 'Load up to 10 kΩ to ground',
    check: { measure: 'param', param: 'headroom_low' },
  }),
  measured('Output current, delivered', 'A', [20e-3, 30e-3, null], {
    symbol: 'I_O',
    at: '15 V supply',
  }),
  measured('Output current, taken in', 'A', [10e-3, 20e-3, null], {
    symbol: 'I_O',
    at: '15 V supply',
  }),
  measured('Output current, taken in near ground', 'A', [12e-6, 30e-6, null], {
    symbol: 'I_O',
    at: 'V_O = 0.2 V',
    meaning: 'Only microamperes. The output reaches 0 V only if nothing pulls it up.',
  }),
  measured('Suppression of equal voltages at both inputs', 'dB', [65, 80, null], {
    symbol: 'CMRR',
  }),
  measured('Suppression of supply ripple', 'dB', [65, 100, null], { symbol: 'PSRR' }),
];

const lm358Limits = [
  limit('Supply voltage', 'V', 32, {
    symbol: 'V_S',
    probe: across('v+', 'v-'),
    meaning: 'From one end to the other: ±16 V is the same. It works from 3 V upwards.',
  }),
  limit('Voltage at the inputs', 'V', 32, {
    symbol: 'V_I',
    min: -0.3,
    meaning:
      'Against V−. More than 0.3 V below it, a diode inside conducts, and the output may jump to the wrong side.',
  }),
  limit('Junction temperature', '°C', 150, { symbol: 'T_J', probe: temperature }),
];

const FOLLOWER_TEST =
  'Build a follower on 9 V: output to IN−, a divider of two 10 kΩ resistors to IN+. The output must show 4.5 V. If it sits at one end of the supply instead, that amplifier is dead. Try the others on the chip, too.';

export const amplifiers: DataSheet[] = [
  {
    id: 'LM358',
    aliases: ['LM358N', 'LM358P', 'op-amp', 'operational amplifier'],
    kind: 'Two op-amps for a single supply',
    category: 'integrated',
    part: { type: 'opamp-dual', preset: 'LM358' },
    lead: 'Two amplifiers that work from a single supply of 3 V to 32 V, and with signals down to 0 V. For sensors, control and slow signals. Not made for music.',
    ...DIP,
    packageName: 'DIP-8',
    pins: opampPins(DUAL, 'Ground, or the negative supply.'),
    variants: [
      { what: 'Versions with a B (LM358B) are newer: 36 V, 3 mV of offset and twice as fast.' },
    ],
    ratings: lm358Limits,
    characteristics: [
      ...singleSupply('LM358'),
      measured('Supply current, each amplifier', 'A', [null, 0.35e-3, 0.6e-3], {
        symbol: 'I_Q',
        check: { measure: 'param', param: 'supply_current' },
      }),
      measured('Warming, chip to air', '°C/W', [null, null, 80.9], { symbol: 'R_θJA' }),
    ],
    lessons: [SWING, CROSSOVER, UNUSED],
    test: FOLLOWER_TEST,
    sources: [
      ti(
        'LM158, LM258, LM358 Industry-Standard Dual Operational Amplifiers',
        'SLOS068AB, October 2024',
        'lm358',
      ),
    ],
  },
  {
    id: 'LM324',
    aliases: ['LM324N', 'op-amp', 'operational amplifier'],
    kind: 'Four op-amps for a single supply',
    category: 'integrated',
    part: { type: 'opamp-quad', preset: 'LM324' },
    lead: 'Four of the amplifiers of an LM358 in one chip. Good for filters and circuits with many slow stages.',
    ...DIP,
    packageName: 'DIP-14',
    pins: opampPins(QUAD, 'Ground, or the negative supply.'),
    variants: [
      {
        what: 'The supply is in the middle: V+ on leg 4 and V− on leg 11. Most other 14-leg chips have it at the corners. The wrong way round it is destroyed at once.',
      },
    ],
    ratings: lm358Limits,
    characteristics: [
      ...singleSupply('LM324'),
      measured('Supply current, all four together', 'A', [null, 0.7e-3, 1.2e-3], {
        symbol: 'I_CC',
        at: '5 V supply, no load',
        check: { measure: 'param', param: 'supply_current', factor: 4 },
      }),
    ],
    lessons: [
      SWING,
      CROSSOVER,
      {
        title: 'A 0 V in the middle',
        text: 'For audio from a 9 V battery you need a middle to swing around. Two 10 kΩ resistors make 4.5 V, a 10 µF capacitor keeps it still, and one of the four amplifiers as a follower makes it strong enough for all the others.',
      },
      UNUSED,
    ],
    test: FOLLOWER_TEST,
    sources: [
      ti(
        'LM124, LM224, LM324 Quadruple Operational Amplifiers',
        'SLOS066AE, September 2025',
        'lm324',
      ),
    ],
  },
  {
    id: 'JRC4558',
    aliases: ['4558', 'RC4558', 'JRC4558D', 'NJM4558', 'op-amp', 'tube screamer'],
    kind: 'Two op-amps for audio',
    category: 'integrated',
    part: { type: 'opamp-dual', preset: 'JRC4558' },
    lead: 'The amplifier in countless guitar pedals, above all the Tube Screamer. Quiet, with a clean output, but it needs some distance from both supplies.',
    ...DIP,
    packageName: 'DIP-8',
    pins: opampPins(DUAL, 'Negative supply, or ground in a circuit with one battery.'),
    variants: [
      {
        what: 'JRC (now Nisshinbo) made the original. The values here are from Texas Instruments’ RC4558, because the maker’s own document was not available to check. The legs are the same.',
      },
    ],
    ratings: [
      limit('Supply voltage, end to end', 'V', 36, {
        symbol: 'V_CC+ − V_CC−',
        probe: across('v+', 'v-'),
        meaning:
          'That is ±18 V. The maker recommends ±5 V to ±15 V. In pedals it runs on 9 V, just below that range, and works.',
      }),
      limit('Voltage at the inputs', 'V', 15, {
        symbol: 'V_I',
        min: -15,
        at: 'Never beyond the supplies',
      }),
      limit('Voltage between the inputs', 'V', 30, { symbol: 'V_ID', min: -30 }),
      limit('Junction temperature', '°C', 150, { symbol: 'T_J', probe: temperature }),
    ],
    characteristics: [
      offset([null, 0.3e-3, 6e-3]),
      measured('Input current', 'A', [null, 80e-9, 500e-9], {
        symbol: 'I_IB',
        check: { measure: 'param', param: 'bias_current' },
        meaning:
          'Much more than that of a TL072. With a 1 MΩ resistor for a guitar input, 80 nA make 80 mV of DC, so couple the output with a capacitor.',
      }),
      measured('Gain without feedback', '', [20e3, 830e3, null], {
        symbol: 'A_VD',
        at: 'Load 2 kΩ',
        check: { measure: 'param', param: 'gain' },
      }),
      measured('Gain-bandwidth product', 'Hz', [null, 4e6, null], {
        symbol: 'GBW',
        check: { measure: 'param', param: 'gain_bandwidth' },
        meaning: 'Enough for a gain of 100 over the whole range of hearing.',
      }),
      measured('Slew rate', 'V/µs', [null, 1, null], {
        symbol: 'SR',
        source: 1,
        check: { measure: 'param', param: 'slew_rate', factor: 1e-6 },
        meaning:
          'From the sheet of the Japanese maker. The RC4558 of Texas Instruments reaches 2.2. A sine wave of 5 V peak at 20 kHz needs 0.63 V/µs, so either is enough for a pedal.',
      }),
      measured('Noise', 'nV/√Hz', [null, 7, null], {
        symbol: 'V_n',
        at: '1 kHz',
        check: { measure: 'param', param: 'noise_voltage', factor: 1e9 },
        meaning: 'Like a resistor of 3 kΩ. A guitar pickup itself makes more.',
      }),
      measured('Output voltage', 'V', [10, 13.8, null], {
        symbol: 'V_OM',
        at: '±15 V supply, load 2 kΩ',
        meaning:
          'It stays about 2 V away from both supplies. On a 9 V battery about 5 to 6 V from peak to peak are left.',
      }),
      measured('Input voltage range', 'V', [12, 14, null], {
        symbol: 'V_ICR',
        at: '±15 V supply, in both directions',
      }),
      measured('Supply current, both together', 'A', [null, 2.5e-3, 5.6e-3], {
        symbol: 'I_CC',
        check: { measure: 'param', param: 'supply_current', factor: 2 },
      }),
      measured('Warming, chip to air', '°C/W', [null, null, 106], { symbol: 'R_θJA' }),
    ],
    lessons: [
      {
        title: 'The heart of an overdrive',
        text: 'Two 1N4148 in opposite directions, in parallel with the resistor from output to IN−. While the signal is small, the resistor sets the gain. Once the voltage across it reaches 0.6 V, the diodes conduct and the gain falls to 1. The peaks are rounded instead of cut off, and that is the warm sound.',
      },
      {
        title: 'A 0 V in the middle',
        text: 'It cannot work with signals near ground. On one battery, bias IN+ to 4.5 V with two equal resistors, and let the signal in and out through capacitors.',
      },
      UNUSED,
    ],
    test: FOLLOWER_TEST,
    sources: [
      ti('RC4558 Dual General-Purpose Operational Amplifier', 'SLOS073H, October 2024', 'rc4558'),
      {
        maker: 'New Japan Radio',
        title: 'NJM4558/4559',
        edition: 'Ver.2013-11-05',
        url: 'https://akizukidenshi.com/goodsaffix/NJM4558.pdf',
      },
    ],
  },
  {
    id: 'LM393',
    aliases: ['LM393N', 'comparator'],
    kind: 'Two comparators',
    category: 'integrated',
    part: { type: 'comparator-dual', preset: 'LM393' },
    lead: 'Tells which of two voltages is higher. Looks like an op-amp, but its output can only pull down, so it needs a resistor to the supply.',
    ...DIP,
    packageName: 'DIP-8',
    pins: opampPins(DUAL, 'Ground.').map((pin) =>
      pin.name.startsWith('OUT')
        ? { ...pin, does: `Output of comparator ${pin.name.slice(-1)}. Only pulls down.` }
        : { ...pin, does: pin.does.replace('amplifier', 'comparator') },
    ),
    ratings: [
      limit('Supply voltage', 'V', 36, {
        symbol: 'V_CC',
        probe: across('v+', 'v-'),
        meaning: 'It works from 2 V. The maker recommends at most 30 V.',
      }),
      limit('Voltage at an output', 'V', 36, {
        symbol: 'V_O',
        probe: across('out_a', 'v-'),
        meaning:
          'It may be higher than the supply of the chip. So it can switch 12 V while it runs on 5 V.',
      }),
      limit('Current into an output', 'A', 0.02, { symbol: 'I_O', probe: { into: 'out_a' } }),
    ],
    characteristics: [
      offset([null, 2e-3, 5e-3]),
      measured('Input current', 'A', [null, 25e-9, 250e-9], { symbol: 'I_IB' }),
      measured('Output voltage when low', 'V', [null, 0.13, 0.4], {
        symbol: 'V_OL',
        at: 'I_OL = 4 mA',
        meaning: 'Good for an LED with its resistor, or the input of a logic chip.',
      }),
      measured('Current it can take in', 'A', [6e-3, null, null], {
        symbol: 'I_OL',
        at: 'V_OL = 1.5 V',
      }),
      measured('Time to react', 's', [null, 1.3e-6, null], {
        at: '5 mV beyond the threshold',
        check: { measure: 'param', param: 'response_time' },
        meaning: 'The clearer the difference, the faster it is.',
      }),
      measured('Time to react', 's', [null, 0.3e-6, null], { at: 'A logic signal' }),
      measured('Highest input voltage, below the supply', 'V', [null, null, 1.5], {
        symbol: 'V_CC − V_ICR',
        meaning:
          'On 5 V, compare voltages between 0 and 3.5 V. One of the inputs may be higher, but not both.',
      }),
      measured('Supply current, both together', 'A', [null, 0.45e-3, 1e-3], {
        symbol: 'I_CC',
        check: { measure: 'param', param: 'supply_current' },
      }),
    ],
    lessons: [
      {
        title: 'The resistor at the output',
        text: '10 kΩ from the output to the supply of whatever comes next: 5 V for a logic chip, even if the LM393 runs on 12 V. Several outputs may share one resistor: the line is low as soon as one of them pulls.',
      },
      {
        title: 'Chattering at the threshold',
        text: 'If the input passes the threshold slowly, noise carries it across many times, and the output rattles. 1 MΩ from the output to IN+, with 10 kΩ in front of IN+, shifts the threshold by 50 mV on 5 V as soon as it has switched. That is called hysteresis.',
      },
      {
        title: 'Not an op-amp',
        text: 'The opposite works a little: an LM358 can compare, slowly. But an LM393 with negative feedback oscillates.',
      },
    ],
    test: 'With 10 kΩ from the output to 5 V, connect IN− to 2.5 V. With IN+ at 5 V the output shows 5 V, and with IN+ at 0 V almost nothing.',
    sources: [
      ti('LM393B, LM2903B, LM193, LM293, LM393 Dual Comparators', 'SLCS005AH, April 2025', 'lm393'),
    ],
  },
  {
    id: 'LM386',
    aliases: ['LM386N-1', 'audio amplifier', 'speaker'],
    kind: 'Small power amplifier for a loudspeaker',
    category: 'audio',
    part: { type: 'lm386' },
    lead: 'A complete amplifier for a small loudspeaker on a 9 V battery, with only a handful of parts around it. About half a watt.',
    ...DIP,
    packageName: 'DIP-8',
    pins: [
      {
        number: 1,
        name: 'GAIN',
        terminal: 'gain1',
        does: '10 µF from here to leg 8 raises the gain from 20 to 200. Plus side here.',
      },
      { number: 2, name: 'IN−', terminal: 'in-', does: 'Usually to ground.' },
      {
        number: 3,
        name: 'IN+',
        terminal: 'in+',
        does: 'The signal, from the volume control. It may go below ground a little.',
      },
      {
        number: 4,
        name: 'GND',
        terminal: 'gnd',
        does: 'Ground. The loudspeaker’s current returns here, so use a short, thick wire.',
      },
      {
        number: 5,
        name: 'V_OUT',
        terminal: 'out',
        does: 'Output. Rests at half the supply, so the loudspeaker needs a capacitor in front.',
      },
      {
        number: 6,
        name: 'V_S',
        terminal: 'vs',
        does: 'Supply. 100 µF and 100 nF from here to ground.',
      },
      {
        number: 7,
        name: 'BYPASS',
        terminal: 'bypass',
        does: '10 µF to ground keeps the hum of the supply out. May stay open on a battery.',
      },
      { number: 8, name: 'GAIN', terminal: 'gain8', does: 'See leg 1.' },
    ],
    variants: [
      {
        what: 'N-1 gives 325 mW on 6 V, N-3 700 mW on 9 V, and N-4 1 W on 16 V. Only the N-4 may have more than 12 V: up to 18 V. Without a number, assume the N-1.',
      },
    ],
    ratings: [
      limit('Supply voltage', 'V', 15, {
        symbol: 'V_S',
        probe: across('vs', 'gnd'),
        meaning:
          'For N-1 and N-3. The maker recommends 4 to 12 V. A 12 V supply without a regulator can exceed this.',
      }),
      limit('Input voltage', 'V', 0.4, {
        symbol: 'V_I',
        min: -0.4,
        probe: across('in+', 'gnd'),
        meaning: 'Easy to exceed: a headphone output gives more. Put the volume control in front.',
      }),
      limit('Power', 'W', 1.25, { symbol: 'P_D', probe: { reading: 'power' } }),
      limit('Junction temperature', '°C', 150, { symbol: 'T_J', probe: temperature }),
    ],
    characteristics: [
      measured('Current without a signal', 'A', [null, 4e-3, 8e-3], {
        symbol: 'I_Q',
        at: 'V_S = 6 V',
      }),
      measured('Output power, N-1', 'W', [0.25, 0.325, null], {
        symbol: 'P_OUT',
        at: 'V_S = 6 V, 8 Ω, 10 % distortion',
        meaning:
          'Note the 10 %: that is with the peaks already cut off. Clean sound ends at about two thirds of it.',
      }),
      measured('Output power, N-3', 'W', [0.5, 0.7, null], {
        symbol: 'P_OUT',
        at: 'V_S = 9 V, 8 Ω, 10 % distortion',
      }),
      measured('Output power, N-4', 'W', [0.7, 1, null], {
        symbol: 'P_OUT',
        at: 'V_S = 16 V, 32 Ω, 10 % distortion',
      }),
      measured('Gain', 'dB', [null, 26, null], {
        symbol: 'A_V',
        at: 'Legs 1 and 8 open',
        meaning: 'Twenty times.',
      }),
      measured('Gain', 'dB', [null, 46, null], {
        symbol: 'A_V',
        at: '10 µF from leg 1 to leg 8',
        meaning: 'Two hundred times. With 1.2 kΩ in series with the capacitor it is about 50.',
      }),
      measured('Bandwidth', 'Hz', [null, 300e3, null], { symbol: 'BW', at: 'Gain 26 dB' }),
      measured('Distortion', '%', [null, 0.2, null], {
        symbol: 'THD',
        at: '6 V, 8 Ω, 125 mW, 1 kHz',
      }),
      measured('Suppression of supply ripple', 'dB', [null, 50, null], {
        symbol: 'PSRR',
        at: '10 µF at leg 7',
      }),
      measured('Input resistance', 'Ω', [null, 50e3, null], { symbol: 'R_IN' }),
      measured('Warming, chip to air', '°C/W', [null, null, 53.4], { symbol: 'R_θJA' }),
    ],
    lessons: [
      {
        title: 'The whole amplifier',
        text: 'Signal through a 10 kΩ volume control to leg 3, leg 2 and leg 4 to ground, and from leg 5 through 220 µF to the loudspeaker. The capacitor and 8 Ω pass everything above 1 / (6.28 × 8 Ω × 220 µF) = 90 Hz, lower than a small loudspeaker can go.\n\n10 Ω and 47 nF in series from leg 5 to ground keep it from oscillating. If it makes noise like a motorboat, the supply needs a larger capacitor.',
      },
      {
        title: 'How loud can it be?',
        text: 'On 9 V the output swings about 6 V from peak to peak. That is 2.1 V effective, and 2.1² / 8 Ω = 0.56 W. More voltage does not help with 8 Ω, because the output current is at its limit.',
      },
    ],
    test: 'With 9 V and nothing at the input, leg 5 must show about 4.5 V, and the chip takes 4 to 8 mA. A finger on leg 3 makes the loudspeaker hum.',
    sources: [ti('LM386 Low Voltage Audio Power Amplifier', 'SNAS545D, August 2023', 'lm386')],
  },
  tda2030(),
];

function tda2030(): DataSheet {
  const source: Source = st(
    'TDA2030 14 W Hi-Fi Audio Amplifier',
    'Doc ID 1458 Rev. 3, June 2011',
    'tda2030',
  );
  return {
    id: 'TDA2030',
    aliases: ['TDA2030A', 'power amplifier'],
    kind: 'Power amplifier, 14 W',
    category: 'audio',
    part: { type: 'opamp', preset: 'TDA2030' },
    lead: 'An op-amp with muscles: up to 3.5 A for a real loudspeaker. Protects itself against short circuits and overheating.',
    drawing: { kind: 'TO-220' },
    packageName: 'Pentawatt, five legs',
    fit: 'The five legs stand in two rows, 1.7 mm apart. They do not fit into a breadboard. Use a small board or solder on wires.',
    pins: [
      { number: 1, name: 'IN+', terminal: 'in+', does: 'Non-inverting input: the signal.' },
      { number: 2, name: 'IN−', terminal: 'in-', does: 'Inverting input: the feedback.' },
      {
        number: 3,
        name: '−V_S',
        terminal: 'v-',
        does: 'Negative supply, or ground. Also the metal tab.',
      },
      { number: 4, name: 'OUT', terminal: 'out', does: 'To the loudspeaker.' },
      { number: 5, name: '+V_S', terminal: 'v+', does: 'Positive supply.' },
    ],
    orientation:
      'With the printed side towards you and the legs down, count from left to right. The odd ones are bent forward.',
    variants: [
      {
        what: 'The TDA2030A takes up to ±22 V and gives a little more power. ST no longer makes either. The ones sold today are copies or old stock, and fall short of these values sometimes.',
      },
    ],
    ratings: [
      limit('Supply voltage, end to end', 'V', 36, {
        symbol: 'V_S',
        probe: across('v+', 'v-'),
        meaning: '±18 V. A 12 V transformer gives ±17 V without load: already close.',
      }),
      limit('Voltage between the inputs', 'V', 15, { symbol: 'V_i', min: -15 }),
      limit('Output current, peak', 'A', 3.5, {
        symbol: 'I_o',
        probe: { into: 'out' },
        meaning: 'It limits this by itself.',
      }),
      limit('Power, with the case at 90 °C', 'W', 20, {
        symbol: 'P_tot',
        probe: { reading: 'power' },
      }),
      limit('Junction temperature', '°C', 150, { symbol: 'T_J', probe: temperature }),
    ],
    characteristics: [
      measured('Output power', 'W', [12, 14, null], {
        symbol: 'P_o',
        at: '±14 V, 4 Ω, 0.5 % distortion',
        meaning: 'Honest numbers, before the peaks are cut off.',
      }),
      measured('Output power', 'W', [8, 9, null], {
        symbol: 'P_o',
        at: '±14 V, 8 Ω, 0.5 % distortion',
      }),
      measured('Distortion', '%', [null, 0.2, 0.5], {
        symbol: 'd',
        at: '0.1 to 12 W, 4 Ω, 40 Hz to 15 kHz',
      }),
      measured('Current without a signal', 'A', [null, 40e-3, 60e-3], {
        symbol: 'I_d',
        check: { measure: 'param', param: 'supply_current' },
        meaning: 'At ±14 V that is 1.1 W of heat before the music begins.',
      }),
      measured('Input current', 'A', [null, 0.2e-6, 2e-6], {
        symbol: 'I_b',
        check: { measure: 'param', param: 'bias_current' },
      }),
      offset([null, 2e-3, 20e-3]),
      measured('Gain without feedback', 'dB', [null, 90, null], { symbol: 'G_v' }),
      measured('Input resistance', 'Ω', [0.5e6, 5e6, null], {
        symbol: 'R_i',
        check: { measure: 'param', param: 'input_resistance' },
      }),
      measured('Hiss at the input', 'V', [null, 3e-6, 10e-6], {
        symbol: 'e_N',
        at: '22 Hz to 22 kHz',
      }),
      measured('Suppression of supply ripple', 'dB', [40, 50, null], {
        symbol: 'SVR',
        at: '100 Hz',
      }),
      measured('Warming, chip to case', '°C/W', [null, null, 3], { symbol: 'R_θJC' }),
    ],
    lessons: [
      {
        title: 'The gain has a lower limit',
        text: 'Set it with two resistors as for any op-amp, but not below 24 dB, about 16 times. Below that it oscillates. The usual circuit has 22 kΩ from output to IN− and 680 Ω from there to ground: 33 times.\n\nAdd 1 Ω and 220 nF in series from the output to ground, and a 1N4001 from the output to each supply.',
      },
      {
        title: 'The heat sink',
        text: 'At ±14 V into 4 Ω it makes up to 28² / (2 × 9.87 × 4) = 10 W of heat, and most of it at half volume. For 50 °C air and 130 °C in the chip: 80 / 10 − 3 − 0.5 = 4.5 °C/W or better, a heat sink of about 10 × 8 × 3 cm.\n\nThe tab is the negative supply. With a split supply, insulate it from the case.',
      },
    ],
    test: 'With no signal and a split supply, the output must be within some 50 mV of 0 V. Check this before you connect a loudspeaker: DC burns its coil.',
    sources: [source],
  };
}
