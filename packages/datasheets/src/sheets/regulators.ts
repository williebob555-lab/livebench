import type { DataSheet, Pin } from '../types.ts';
import { across, limit, measured, st, temperature, ti } from './shared.ts';

const PINS: Record<'in' | 'common' | 'out', Omit<Pin, 'number'>> = {
  in: {
    name: 'Input',
    terminal: 'in',
    does: 'The unregulated supply, at least 2 V above the output.',
  },
  common: {
    name: 'Ground',
    terminal: 'common',
    does: 'What the output voltage is measured against.',
  },
  out: { name: 'Output', terminal: 'out', does: 'The regulated voltage.' },
};

const pinsOf = (order: (keyof typeof PINS)[]): Pin[] =>
  order.map((key, index) => ({ number: index + 1, ...PINS[key] }));

const CAPACITORS = {
  title: 'The two capacitors',
  text: '0.33 µF from input to ground and 0.1 µF from output to ground, both right at the legs. Without them it may oscillate, and then the output is not DC any more although a multimeter shows nearly the right value. With a large capacitor at the output, put a 1N4007 from output to input, band to the input: it saves the regulator when the input is shorted.',
};

interface Large {
  id: string;
  volts: number;
  /** Input voltage in the maker's tests. */
  testedAt: number;
  tight: [number, number];
  wide: [number, number, string];
  line: [number, string];
  load: number;
  ripple: number;
  shorted: number;
  drift: number;
}

const large = (r: Large): DataSheet => ({
  id: r.id,
  aliases: [`L${r.id}`, `LM${r.id}`, `L${r.id}CV`, `${r.volts} V`],
  kind: `Voltage regulator, ${r.volts} V, 1.5 A`,
  category: 'integrated',
  part: { type: 'regulator', preset: r.id },
  lead: `Makes a steady ${r.volts} V out of anything between ${r.volts + 2.5} V and 35 V. The rest becomes heat. Protects itself against overload, short circuits and overheating.`,
  drawing: { kind: 'TO-220' },
  packageName: 'TO-220',
  fit: 'Legs 2.54 mm apart. They fit into a breadboard, but stretch its contacts a little.',
  pins: pinsOf(['in', 'common', 'out']).map((pin) =>
    pin.terminal === 'common' ? { ...pin, does: `${pin.does} Also the metal tab.` } : pin,
  ),
  orientation: 'With the printed side towards you and the legs down, count from left to right.',
  variants: [
    {
      what: 'The negative 79xx regulators look the same but have their legs in another order: ground, input, output. Their tab is the input.',
    },
  ],
  ratings: [
    limit('Input voltage', 'V', 35, {
      symbol: 'V_I',
      probe: across('in', 'common'),
      meaning: 'A transformer of 24 V AC already gives 34 V without load.',
    }),
    limit('Junction temperature', '°C', 125, {
      symbol: 'T_J',
      min: 0,
      probe: temperature,
      meaning:
        'Above it, it lowers its output until it has cooled down. A regulator that keeps switching off is too hot, not broken.',
    }),
  ],
  characteristics: [
    measured('Output voltage', 'V', [r.tight[0], r.volts, r.tight[1]], {
      symbol: 'V_O',
      at: `V_I = ${r.testedAt} V, I_O = 0.5 A`,
      check: { measure: 'regulated', vin: r.testedAt, load: 0.5 },
      meaning: '4 % either way. Good enough for logic, not for a reference.',
    }),
    measured('Output voltage', 'V', [r.wide[0], r.volts, r.wide[1]], {
      symbol: 'V_O',
      at: `I_O = 5 mA to 1 A, V_I = ${r.wide[2]}`,
      check: { measure: 'regulated', vin: r.testedAt, load: 1 },
    }),
    measured('Change with the input voltage', 'V', [null, null, r.line[0]], {
      symbol: 'ΔV_O',
      at: `V_I = ${r.line[1]}, 25 °C`,
    }),
    measured('Change with the load', 'V', [null, null, r.load], {
      symbol: 'ΔV_O',
      at: 'I_O = 5 mA to 1.5 A',
    }),
    measured('Voltage it needs for itself', 'V', [null, 2, null], {
      symbol: 'V_d',
      at: 'I_O = 1 A',
      check: { measure: 'param', param: 'dropout' },
      meaning: `Below ${r.volts + 2} V at the input the output sags. Remember the ripple: its lowest point counts, not the average.`,
    }),
    measured('Its own current', 'A', [null, null, 8e-3], {
      symbol: 'I_d',
      check: { measure: 'param', param: 'bias_current' },
      meaning:
        'Flows all the time through the ground leg. A 9 V battery would last about four days on that alone.',
    }),
    measured('Suppression of ripple', 'dB', [r.ripple, null, null], {
      symbol: 'SVR',
      at: '120 Hz',
      meaning: `Of 1 V of ripple at the input, at most ${Number((1000 / 10 ** (r.ripple / 20)).toPrecision(2))} mV get through.`,
    }),
    measured('Drift with temperature', 'V/°C', [null, r.drift, null], { symbol: 'ΔV_O/ΔT' }),
    measured('Peak current', 'A', [null, 2.2, null], { symbol: 'I_scp' }),
    measured('Current into a short circuit', 'A', [null, r.shorted, null], {
      symbol: 'I_sc',
      at: 'V_I = 35 V',
      meaning: 'It gives less when much voltage is across it, to save itself.',
    }),
    measured('Warming, chip to air', '°C/W', [null, null, 50], { symbol: 'R_θJA' }),
    measured('Warming, chip to case', '°C/W', [null, null, 5], { symbol: 'R_θJC' }),
  ],
  lessons: [
    {
      title: 'The heat decides',
      text: `The power is (input − output) × current. From ${r.volts + 7} V at 0.3 A: 7 V × 0.3 A = 2.1 W. Without a heat sink that is 2.1 × 50 = 105 °C above the air, and it switches off. With a heat sink of 10 °C/W it is 2.1 × (5 + 0.5 + 10) = 33 °C.\n\nSo 1.5 A is only true with a low input voltage and a large heat sink. The tab is ground, so it needs no insulation.`,
    },
    CAPACITORS,
  ],
  test: `Give it ${r.volts + 5} V from the Korad, with the current limit at 100 mA, and measure the output. No load is needed to see ${r.volts} V, but the maker only promises it from 5 mA on.`,
  sources: [st('L78 Positive Voltage Regulator ICs', 'DS0422 Rev. 38, February 2025', 'l78')],
});

interface Small {
  id: string;
  volts: number;
  /** Input voltage in the maker's tests. */
  testedAt: number;
  range: [number, number];
  line: number;
  load: number;
  ripple: [number, number];
}

const small = (r: Small): DataSheet => ({
  id: r.id,
  aliases: [`L${r.id}`, `LM${r.id}`, `${r.volts} V`],
  kind: `Voltage regulator, ${r.volts} V, 100 mA`,
  category: 'integrated',
  part: { type: 'regulator', preset: r.id },
  lead: `The little brother of the ${r.id.replace('L', '')}: the same ${r.volts} V for circuits that need less than 100 mA.`,
  drawing: { kind: 'TO-92' },
  packageName: 'TO-92',
  fit: 'Legs 1.27 mm apart. Spread the outer two to 2.54 mm for a breadboard.',
  pins: pinsOf(['out', 'common', 'in']),
  orientation:
    'With the flat side towards you and the legs down, count from left to right. The order is the reverse of the large one!',
  variants: [
    {
      what: `Two grades: with an A (such as ${r.id}A) the output is within 4 %, without it within 8 %.`,
    },
  ],
  ratings: [
    limit('Input voltage', 'V', 30, { symbol: 'V_I', probe: across('in', 'common') }),
    limit('Output current', 'A', 0.1, { symbol: 'I_O', probe: { into: 'out' } }),
    limit('Junction temperature', '°C', 125, { symbol: 'T_J', min: 0, probe: temperature }),
  ],
  characteristics: [
    measured('Output voltage', 'V', [r.range[0], r.volts, r.range[1]], {
      symbol: 'V_O',
      at: `V_I = ${r.testedAt} V, I_O = 40 mA`,
      check: { measure: 'regulated', vin: r.testedAt, load: 0.04 },
    }),
    measured('Change with the input voltage', 'V', [null, null, r.line], { symbol: 'ΔV_O' }),
    measured('Change with the load', 'V', [null, null, r.load], {
      symbol: 'ΔV_O',
      at: 'I_O = 1 to 100 mA',
    }),
    measured('Voltage it needs for itself', 'V', [null, 1.7, null], {
      symbol: 'V_d',
      check: { measure: 'param', param: 'dropout' },
    }),
    measured('Its own current', 'A', [null, null, 6e-3], {
      symbol: 'I_d',
      check: { measure: 'param', param: 'bias_current' },
      meaning: 'Not much less than that of the large one.',
    }),
    measured('Suppression of ripple', 'dB', [...r.ripple, null], { symbol: 'SVR', at: '120 Hz' }),
    measured('Warming, chip to air', '°C/W', [null, null, 200], {
      symbol: 'R_θJA',
      meaning: 'This, not the 100 mA, is usually the limit.',
    }),
  ],
  lessons: [
    {
      title: 'How much current for real?',
      text: `With air at 40 °C inside the box and 125 °C in the chip, 85 °C are left: 85 / 200 = 0.42 W. From ${r.volts + 7} V that is 60 mA, and from 24 V only ${Math.round(425 / (24 - r.volts))} mA.`,
    },
    CAPACITORS,
  ],
  test: `Before you connect a circuit to it, give it ${r.volts + 5} V with the current limit at 50 mA and measure the output. That also shows whether you have the legs the right way round. If the limit lights up, switch off at once.`,
  sources: [st('L78L Positive Voltage Regulators', 'DS0424 Rev. 30, August 2024', 'l78l')],
});

export const regulators: DataSheet[] = [
  large({
    id: '7805',
    volts: 5,
    testedAt: 10,
    tight: [4.8, 5.2],
    wide: [4.75, 5.25, '7 to 18 V'],
    line: [0.1, '7 to 25 V'],
    load: 0.1,
    ripple: 62,
    shorted: 0.75,
    drift: -1.1e-3,
  }),
  large({
    id: '7809',
    volts: 9,
    testedAt: 15,
    tight: [8.64, 9.36],
    wide: [8.55, 9.45, '11.5 to 22 V'],
    line: [0.18, '11.5 to 26 V'],
    load: 0.18,
    ripple: 55,
    shorted: 0.4,
    drift: -1e-3,
  }),
  small({
    id: '78L05',
    volts: 5,
    testedAt: 10,
    range: [4.6, 5.4],
    line: 0.2,
    load: 0.06,
    ripple: [40, 49],
  }),
  small({
    id: '78L09',
    volts: 9,
    testedAt: 15,
    range: [8.28, 9.72],
    line: 0.25,
    load: 0.08,
    ripple: [36, 44],
  }),
  {
    id: 'TL431',
    aliases: ['TL431A', 'TL431C', 'KA431', 'shunt regulator', 'reference'],
    kind: 'Adjustable reference, 2.5 V to 36 V',
    category: 'integrated',
    part: { type: 'shunt-reference', preset: 'TL431' },
    lead: 'A Zener diode as it should be: precise, sharp, and set to any voltage with two resistors. Nearly every phone charger contains one.',
    drawing: { kind: 'TO-92' },
    packageName: 'TO-92',
    fit: 'Legs 1.27 mm apart. Spread the outer two to 2.54 mm for a breadboard.',
    pins: [
      {
        number: 1,
        name: 'Reference',
        terminal: 'ref',
        does: 'It tries to keep this at 2.495 V above the anode.',
      },
      { number: 2, name: 'Anode', terminal: 'anode', does: 'To ground.' },
      {
        number: 3,
        name: 'Cathode',
        terminal: 'cathode',
        does: 'The regulated side. Fed through a resistor, as with a Zener diode.',
      },
    ],
    against: 'anode',
    orientation:
      'With the flat side towards you and the legs down, count from left to right. Texas Instruments counts from the other side: there 1 is the cathode.',
    variants: [
      { what: 'The letter behind it is the precision: B 0.5 %, A 1 %, none 2 %.' },
      { what: 'The TL432 is the same with other pins.' },
    ],
    ratings: [
      limit('Cathode voltage', 'V', 37, { symbol: 'V_KA', probe: across('cathode', 'anode') }),
      limit('Cathode current', 'A', 0.15, {
        symbol: 'I_KA',
        probe: { into: 'cathode' },
        meaning:
          'Use it with 1 to 100 mA. In this case the heat comes first: at 12 V, more than about 50 mA is too much.',
      }),
      limit('Current into the reference', 'A', 0.01, { symbol: 'I_ref' }),
      limit('Junction temperature', '°C', 150, { symbol: 'T_J', probe: temperature }),
    ],
    characteristics: [
      measured('Reference voltage', 'V', [2.44, 2.495, 2.55], {
        symbol: 'V_ref',
        at: 'I_KA = 10 mA',
        check: { measure: 'param', param: 'voltage' },
      }),
      measured('Current into the reference', 'A', [null, 2e-6, 4e-6], {
        symbol: 'I_ref',
        check: { measure: 'param', param: 'reference_current' },
        meaning:
          'The divider should carry at least a hundred times more, so 0.4 mA. Then it does not matter.',
      }),
      measured('Smallest current that works', 'A', [null, 0.4e-3, 1e-3], {
        symbol: 'I_min',
        check: { measure: 'param', param: 'min_current' },
        meaning:
          'Below it, the voltage collapses. The most common mistake is a resistor that is too large.',
      }),
      measured('Dynamic resistance', 'Ω', [null, 0.2, 0.5], {
        symbol: 'z_KA',
        check: { measure: 'param', param: 'impedance' },
        meaning: 'A 2.7 V Zener diode has up to 85 Ω.',
      }),
      measured('Leakage when it is off', 'A', [null, 0.1e-6, 1e-6], {
        symbol: 'I_off',
        at: 'V_KA = 36 V, V_ref = 0 V',
      }),
      measured('Effect of the cathode voltage', 'mV/V', [-2.7, -1.4, null], {
        symbol: 'ΔV_ref/ΔV_KA',
        at: 'V_KA up to 10 V',
      }),
      measured('Warming, chip to air', '°C/W', [null, null, 140], { symbol: 'R_θJA' }),
    ],
    lessons: [
      {
        title: 'Setting the voltage',
        text: 'R1 from cathode to reference, R2 from reference to anode: the output is 2.495 V × (1 + R1 / R2). With 10 kΩ and 10 kΩ it is 4.99 V. With 27 kΩ and 10 kΩ, 9.2 V. For 2.5 V, join reference and cathode.\n\nThe resistor in front, from 12 V for 5 V: (12 V − 5 V) / 10 mA = 700 Ω, so use 680 Ω. Your circuit can then take up to about 9 mA.',
      },
      {
        title: 'As a comparator',
        text: 'Without the feedback it is a switch with a threshold of exactly 2.5 V: below it lets go, and above it pulls the cathode down to about 2 V. A divider at the reference makes a battery warning light with four parts.',
      },
      {
        title: 'It may oscillate',
        text: 'With a capacitor between about 10 nF and a few microfarads across it, it can become unstable. Use none, or 10 µF and more.',
      },
    ],
    test: 'Join reference and cathode, connect them through 1 kΩ to 9 V and the anode to ground. Between 2.44 V and 2.55 V must appear, more exactly than most multimeters can measure. So it is also a good check of your meter.',
    sources: [ti('TL431, TL432 Precision Programmable Reference', 'SLVS543S, May 2024', 'tl431')],
  },
];
