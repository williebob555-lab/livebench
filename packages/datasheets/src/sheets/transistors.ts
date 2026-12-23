import type { Characteristic, DataSheet, Pin, Rating, Source, Variant } from '../types.ts';
import {
  across,
  amps,
  jscj,
  measured,
  onsemi,
  power,
  st,
  temperature,
  type Values,
} from './shared.ts';

/** Turned around for a PNP type, whose voltages are all the other way round. */
const strain = (from: string, to: string, isPnp = false) =>
  isPnp ? across(to, from) : across(from, to);

/** The limits that every bipolar transistor has, with the same explanations. */
const bipolarRatings = (limits: {
  vceo: number;
  vcbo: number;
  vebo: number;
  ic: number;
  peak?: number;
  /** At an air temperature of 25 °C, without a heat sink. */
  power?: number;
  casePower?: number;
  tj: number;
  isPnp?: boolean;
}): Rating[] => [
  {
    name: 'Collector to emitter voltage, base open',
    symbol: 'V_CEO',
    max: limits.vceo,
    unit: 'V',
    probe: strain('collector', 'emitter', limits.isPnp),
    meaning:
      'The most it can block when it is off. Above it the transistor conducts on its own, and the heat destroys it. Coils push far past their supply when they are switched off, so give them a diode.',
  },
  {
    name: 'Collector to base voltage, emitter open',
    symbol: 'V_CBO',
    max: limits.vcbo,
    unit: 'V',
    probe: strain('collector', 'base', limits.isPnp),
    meaning:
      'Higher than V_CEO, because no gain multiplies the leakage while the emitter is open. Design with V_CEO.',
  },
  {
    name: 'Emitter to base voltage, reversed',
    symbol: 'V_EBO',
    max: limits.vebo,
    unit: 'V',
    probe: strain('emitter', 'base', limits.isPnp),
    meaning:
      'The limit that is easiest to miss. The base-emitter junction breaks down like a Zener diode here, and even a short, weak breakdown lowers the gain for good.',
  },
  {
    name: 'Collector current, continuous',
    symbol: 'I_C',
    max: limits.ic,
    unit: 'A',
    probe: { into: 'collector' },
    meaning:
      'Not a working point. The gain has already dropped a lot near this current, so half of it or less is a better plan.',
  },
  ...(limits.peak === undefined
    ? []
    : [
        {
          name: 'Collector current, short pulse',
          symbol: 'I_CM',
          max: limits.peak,
          unit: 'A',
          meaning: 'For pulses so short that the chip does not have time to heat up.',
        },
      ]),
  ...(limits.power === undefined
    ? []
    : [
        {
          name: 'Power, in air at 25 °C',
          symbol: 'P_D',
          max: limits.power,
          unit: 'W',
          probe: power,
          meaning:
            'Voltage from collector to emitter times collector current. In a warmer place it is less, down to nothing at the highest junction temperature.',
        },
      ]),
  ...(limits.casePower === undefined
    ? []
    : [
        {
          name: 'Power, with the case held at 25 °C',
          symbol: 'P_D',
          max: limits.casePower,
          unit: 'W',
          ...(limits.power === undefined && { probe: power }),
          meaning:
            'The big number on the first page. Only a very large heat sink comes near it, because the case itself would have to stay at room temperature.',
        },
      ]),
  {
    name: 'Junction temperature',
    symbol: 'T_J',
    max: limits.tj,
    unit: '°C',
    probe: temperature,
    meaning: 'The temperature of the chip inside, which is always hotter than the case you touch.',
  },
];

const PIN = {
  E: {
    name: 'Emitter',
    terminal: 'emitter',
    npn: 'Base and collector current leave here. The arrow in the symbol.',
    pnp: 'Current enters here, from the positive side. The arrow in the symbol.',
  },
  B: {
    name: 'Base',
    terminal: 'base',
    npn: 'A small current in here controls the transistor. Always through a resistor.',
    pnp: 'A small current out of here controls the transistor. Always through a resistor.',
  },
  C: {
    name: 'Collector',
    terminal: 'collector',
    npn: 'The large, controlled current enters here. The load goes here.',
    pnp: 'The large, controlled current leaves here. The load goes between here and ground.',
  },
};

const pinsOf = (order: string, isPnp: boolean, onTab: boolean): Pin[] =>
  [...order].map((letter, index) => {
    const { name, terminal, npn, pnp } = PIN[letter as keyof typeof PIN];
    const tab = onTab && letter === 'C' ? ' Also the metal tab.' : '';
    return { number: index + 1, name, terminal, does: (isPnp ? pnp : npn) + tab };
  });

const FROM_THE_FLAT_SIDE =
  'With the flat side towards you and the legs down, count from left to right.';

const PACKAGES = {
  'TO-92': {
    fit: 'Legs 1.27 mm apart. Spread the outer two to 2.54 mm for a breadboard.',
    orientation: FROM_THE_FLAT_SIDE,
  },
  'TO-126': {
    fit: 'Legs 2.29 mm apart, close enough to 2.54 mm to push into a breadboard. The hole takes an M3 screw for a heat sink.',
    orientation: 'With the printed side towards you and the legs down, count from left to right.',
  },
  'TO-220': {
    fit: 'Legs 2.54 mm apart. They are thick, and stretch the contacts of a breadboard a little.',
    orientation:
      'With the printed side towards you, the metal tab behind it and the legs down, count from left to right.',
  },
};

interface Bipolar {
  id: string;
  isPnp?: boolean;
  aliases?: string[];
  kind: string;
  lead: string;
  drawing: keyof typeof PACKAGES;
  /** From left to right, seen from the front. */
  order: string;
  variants?: Variant[];
  limits: Omit<Parameters<typeof bipolarRatings>[0], 'isPnp'>;
  /** At this collector to emitter voltage: collector current and gain. */
  gain: { vce: number; rows: [number, Values][]; meaning?: string };
  /** The range of all gain classes together, if the rows are those of one class. */
  allClasses?: { ic: number; values: Values; source: number };
  /** Collector current, base current and voltage. */
  vceSat: [number, number, Values][];
  vbeSat?: [number, number, Values][];
  vbeOn?: { vce: number; ic: number; values: Values };
  /** Transition frequency. */
  speed: Values;
  capacitance?: Values;
  noise?: Values;
  heat?: { toAir?: number; toCase?: number };
  more?: Characteristic[];
  lessons: DataSheet['lessons'];
  test?: string;
  sources: Source[];
}

function bipolar(t: Bipolar): DataSheet {
  const isPnp = t.isPnp === true;
  const isPower = t.drawing !== 'TO-92';
  const first = <T>(index: number, text: T) => (index === 0 ? { meaning: text } : {});
  const characteristics: Characteristic[] = [
    ...t.gain.rows.map(([ic, values]) => {
      const isMain = values[0] !== null && values[2] !== null;
      return measured('Current gain', '', values, {
        symbol: 'h_FE',
        at: `I_C = ${amps(ic)}, V_CE = ${t.gain.vce} V`,
        // The simulated one need not be of this class.
        ...(!t.allClasses && { check: { measure: 'gain', vce: t.gain.vce, ic } }),
        ...(isMain && {
          meaning:
            t.gain.meaning ??
            'Collector current divided by base current. The range is what the maker accepts, so a circuit has to work with any value in it.',
        }),
      });
    }),
    ...(t.allClasses
      ? [
          measured('Current gain, all classes', '', t.allClasses.values, {
            symbol: 'h_FE',
            at: `I_C = ${amps(t.allClasses.ic)}, V_CE = ${t.gain.vce} V`,
            check: { measure: 'gain', vce: t.gain.vce, ic: t.allClasses.ic },
            source: t.allClasses.source,
          }),
        ]
      : []),
    ...t.vceSat.map(([ic, ib, values], index) =>
      measured('Voltage left when fully on', 'V', values, {
        symbol: 'V_CE(sat)',
        at: `I_C = ${amps(ic)}, I_B = ${amps(ib)}`,
        check: { measure: 'vce-sat', ic, ib },
        ...first(
          index,
          `What a closed switch still drops. Note the test: the base gets a ${ic / ib === 20 ? 'twentieth' : ic / ib === 8 ? 'eighth' : 'tenth'} of the collector current, far more than the gain suggests. Do the same when you use it as a switch.`,
        ),
      }),
    ),
    ...(t.vbeSat ?? []).map(([ic, ib, values], index) =>
      measured('Base voltage when fully on', 'V', values, {
        symbol: 'V_BE(sat)',
        at: `I_C = ${amps(ic)}, I_B = ${amps(ib)}`,
        check: { measure: 'vbe-sat', ic, ib },
        ...first(
          index,
          'Subtract it from the driving voltage before you calculate the base resistor.',
        ),
      }),
    ),
    ...(t.vbeOn
      ? [
          measured('Base voltage while amplifying', 'V', t.vbeOn.values, {
            symbol: 'V_BE(on)',
            at: `I_C = ${amps(t.vbeOn.ic)}, V_CE = ${t.vbeOn.vce} V`,
            check: { measure: 'vbe', vce: t.vbeOn.vce, ic: t.vbeOn.ic },
            meaning:
              'It falls by about 2 mV for every degree the chip gets warmer. That is why an amplifier needs an emitter resistor to keep its working point.',
          }),
        ]
      : []),
    measured('Transition frequency', 'Hz', t.speed, {
      symbol: 'f_T',
      meaning:
        'Where the gain has fallen to 1. Below it, the gain left over is roughly this number divided by the frequency, and never more than h_FE.',
    }),
    ...(t.capacitance
      ? [
          measured('Capacitance from collector to base', 'F', t.capacitance, {
            symbol: 'C_ob',
            meaning:
              'In an amplifier it acts as if it were larger by the voltage gain. This, more than the transition frequency, is what limits the treble of a stage with high gain.',
          }),
        ]
      : []),
    ...(t.noise
      ? [
          measured('Noise figure', 'dB', t.noise, {
            symbol: 'NF',
            meaning:
              'How much hiss it adds to that of the source in front of it. 3 dB means that the noise power doubles.',
          }),
        ]
      : []),
    ...(t.heat?.toAir
      ? [
          measured('Warming, chip to air', '°C/W', [null, null, t.heat.toAir], {
            symbol: 'R_θJA',
            meaning: `Without a heat sink, every ${isPower ? 'watt' : '100 mW'} makes the chip ${Number((t.heat.toAir * (isPower ? 1 : 0.1)).toPrecision(2))} °C hotter than the air.`,
          }),
        ]
      : []),
    ...(t.heat?.toCase
      ? [
          measured('Warming, chip to case', '°C/W', [null, null, t.heat.toCase], {
            symbol: 'R_θJC',
            ...(isPower && {
              meaning:
                'With a heat sink, add this, about 0.5 °C/W for the paste, and the number of the heat sink.',
            }),
          }),
        ]
      : []),
    ...(t.more ?? []),
  ];
  return {
    id: t.id,
    kind: t.kind,
    category: 'semiconductor',
    part: { type: isPnp ? 'pnp' : 'npn', preset: t.id },
    ...(t.aliases && { aliases: t.aliases }),
    lead: isPnp
      ? `${t.lead} All voltages and currents run the other way round than in an NPN. This sheet leaves out the minus signs.`
      : t.lead,
    drawing: { kind: t.drawing },
    packageName: t.drawing,
    ...PACKAGES[t.drawing],
    pins: pinsOf(t.order, isPnp, t.drawing === 'TO-220'),
    ...(t.variants && { variants: t.variants }),
    ratings: bipolarRatings({ ...t.limits, isPnp }),
    characteristics,
    lessons: t.lessons,
    test: `${t.test ? `${t.test}\n\n` : ''}In diode mode, a multimeter shows about ${isPower ? '0.55' : '0.65'} V ${
      isPnp
        ? 'from emitter to base and from collector to base'
        : 'from base to emitter and from base to collector'
    }, and nothing the other way round or between collector and emitter. The LCR-T4 finds the pins by itself and shows the gain.`,
    sources: t.sources,
  };
}

const HIGH_SIDE = (id: string, example: string) => ({
  title: 'Switching the positive side',
  text: `Emitter to the supply, load between collector and ground. The ${id} is on while its base is pulled below the supply, and off when the base is at the supply. ${example}\n\nA 5 V signal cannot switch off a load on 12 V: the base would still be 7 V below the emitter. Put a small NPN in between, which pulls the base down through the resistor.`,
});

export const transistors: DataSheet[] = [
  bipolar({
    id: '2N3904',
    kind: 'NPN transistor, small signal',
    lead: 'The everyday small NPN transistor: switches loads up to about 100 mA and amplifies small signals. Its mirror image is the 2N3906.',
    drawing: 'TO-92',
    order: 'EBC',
    limits: { vceo: 40, vcbo: 60, vebo: 6, ic: 0.2, power: 0.625, casePower: 1.5, tj: 150 },
    gain: {
      vce: 1,
      rows: [
        [1e-4, [40, null, null]],
        [1e-3, [70, null, null]],
        [0.01, [100, null, 300]],
        [0.05, [60, null, null]],
        [0.1, [30, null, null]],
      ],
      meaning:
        'Collector current divided by base current. Two from the same bag can differ threefold. Look at the rows below, too: at 100 mA only 30 is left, which is why it makes a poor 200 mA switch.',
    },
    vceSat: [
      [0.01, 1e-3, [null, null, 0.2]],
      [0.05, 5e-3, [null, null, 0.3]],
    ],
    vbeSat: [
      [0.01, 1e-3, [0.65, null, 0.85]],
      [0.05, 5e-3, [null, null, 0.95]],
    ],
    speed: [300e6, null, null],
    capacitance: [null, null, 4e-12],
    noise: [null, null, 5],
    heat: { toAir: 200 },
    more: [
      measured('Time to let go after being fully on', 's', [null, null, 200e-9], {
        symbol: 't_s',
        at: 'I_C = 10 mA, I_B = 1 mA',
        meaning:
          'A transistor that is driven hard stays on for a moment after the base drive stops. It turns on much faster, in about 70 ns.',
      }),
    ],
    lessons: [
      {
        title: 'As a switch',
        text: 'Put the load between the supply and the collector, and the emitter on ground. Give the base a tenth of the load current. To switch a 20 mA LED from a 5 V signal: 2 mA into the base, so the resistor is (5 V − 0.7 V) / 2 mA = 2.15 kΩ. Use 2.2 kΩ.',
      },
      {
        title: 'As an amplifier',
        text: 'With 1 mA of collector current, the gain of a stage without an emitter resistor is about 40 times the voltage across the collector resistor: 4.5 V across it gives 180. That gain bends with the signal, so it distorts. A 100 Ω resistor at the emitter brings it down to about collector resistor / 126 Ω and makes it far cleaner.',
      },
    ],
    sources: [
      onsemi('2N3903, 2N3904 General Purpose Transistors', 'Rev. 9, August 2021', '2n3903-d.pdf'),
    ],
  }),
  bipolar({
    id: '2N3906',
    isPnp: true,
    kind: 'PNP transistor, small signal',
    lead: 'The mirror image of the 2N3904. It switches the positive side of a load, and works against a 2N3904 in small push-pull stages.',
    drawing: 'TO-92',
    order: 'EBC',
    limits: { vceo: 40, vcbo: 40, vebo: 5, ic: 0.2, power: 0.625, casePower: 1.5, tj: 150 },
    gain: {
      vce: 1,
      rows: [
        [1e-4, [60, null, null]],
        [1e-3, [80, null, null]],
        [0.01, [100, null, 300]],
        [0.05, [60, null, null]],
        [0.1, [30, null, null]],
      ],
    },
    vceSat: [
      [0.01, 1e-3, [null, null, 0.25]],
      [0.05, 5e-3, [null, null, 0.4]],
    ],
    vbeSat: [
      [0.01, 1e-3, [0.65, null, 0.85]],
      [0.05, 5e-3, [null, null, 0.95]],
    ],
    speed: [250e6, null, null],
    capacitance: [null, null, 4.5e-12],
    noise: [null, null, 4],
    heat: { toAir: 200 },
    lessons: [
      HIGH_SIDE(
        '2N3906',
        'For a 50 mA load on 5 V, draw 5 mA from the base: (5 V − 0.8 V) / 5 mA = 840 Ω. Use 820 Ω.',
      ),
    ],
    sources: [
      onsemi('2N3906 General Purpose Transistors', 'Rev. 4, February 2010', '2n3906-d.pdf'),
    ],
  }),
  bipolar({
    id: '2N5551',
    kind: 'NPN transistor, high voltage',
    lead: 'A small transistor that blocks 160 V. Made for telephone lines, tube-style indicators and the driver stages of amplifiers with high supply voltages.',
    drawing: 'TO-92',
    order: 'EBC',
    variants: [
      {
        what: 'JSCJ sorts it by gain at 10 mA and prints a letter: A for 100 to 150, B for 150 to 200, C for 200 to 300.',
        source: 1,
      },
    ],
    limits: { vceo: 160, vcbo: 180, vebo: 6, ic: 0.6, power: 0.625, tj: 150 },
    gain: {
      vce: 5,
      rows: [
        [1e-3, [80, null, null]],
        [0.01, [80, null, 250]],
        [0.05, [30, null, null]],
      ],
      meaning:
        'High voltage has a price: the gain is lower than that of a 2N3904, and at 50 mA only 30 is promised, far below the 600 mA of the current limit.',
    },
    vceSat: [
      [0.01, 1e-3, [null, null, 0.15]],
      [0.05, 5e-3, [null, null, 0.2]],
    ],
    vbeSat: [
      [0.01, 1e-3, [null, null, 1]],
      [0.05, 5e-3, [null, null, 1]],
    ],
    speed: [100e6, null, null],
    noise: [null, null, 8],
    heat: { toAir: 200, toCase: 83.3 },
    lessons: [
      {
        title: 'High voltage and power together',
        text: 'The limits do not hold at the same time. At 100 V from collector to emitter, 625 mW is reached at 6 mA. For a small amplifier or a switch on 12 V, a 2N3904 or S8050 is the better choice. Take the 2N5551 when the voltage calls for it.',
      },
    ],
    sources: [
      {
        maker: 'onsemi',
        title: '2N5551T High-Voltage Transistor',
        edition: 'Rev. 7, January 2026',
        url: 'https://www.onsemi.com/pub/Collateral/2N5551T-D.PDF',
      },
      jscj(
        '2N5551 TO-92 Transistor',
        'Rev. 2.1',
        'uploads/20231120/4d1d74921ff59e816b8f9e531719d63a.pdf',
      ),
    ],
  }),
  bipolar({
    id: '2N5401',
    isPnp: true,
    kind: 'PNP transistor, high voltage',
    lead: 'The PNP partner of the 2N5551, for up to 150 V.',
    drawing: 'TO-92',
    order: 'EBC',
    variants: [
      {
        what: 'With the suffix “-C” (2N5401-C) the legs are in the order emitter, collector, base.',
      },
    ],
    limits: { vceo: 150, vcbo: 160, vebo: 5, ic: 0.6, power: 0.625, tj: 150 },
    gain: {
      vce: 5,
      rows: [
        [1e-3, [30, null, null]],
        [0.01, [60, null, 240]],
        [0.05, [50, null, null]],
      ],
    },
    vceSat: [
      [0.01, 1e-3, [null, null, 0.2]],
      [0.05, 5e-3, [null, null, 0.5]],
    ],
    vbeSat: [
      [0.01, 1e-3, [null, null, 1]],
      [0.05, 5e-3, [null, null, 1]],
    ],
    speed: [100e6, null, 400e6],
    capacitance: [null, null, 6e-12],
    noise: [null, null, 8],
    heat: { toAir: 200 },
    lessons: [
      {
        title: 'What it is for',
        text: 'The input and driver stages of power amplifiers, where the 2N5551 takes one half of the signal and the 2N5401 the other. At low voltages a 2N3906 has more gain.',
      },
    ],
    sources: [
      onsemi('2N5401 PNP Epitaxial Silicon Transistor', 'Rev. 2.1, May 2016', '2n5401-d.pdf'),
    ],
  }),
  bipolar({
    id: '2N5087',
    isPnp: true,
    kind: 'PNP transistor, low noise',
    lead: 'High gain and very little noise at tiny currents. The transistor for the first stage of a microphone or guitar preamplifier. Many fuzz and phaser pedals use it.',
    drawing: 'TO-92',
    order: 'EBC',
    limits: { vceo: 50, vcbo: 50, vebo: 3, ic: 0.05, power: 0.625, casePower: 1.5, tj: 150 },
    gain: {
      vce: 5,
      rows: [
        [1e-4, [250, null, 800]],
        [1e-3, [250, null, null]],
        [0.01, [250, null, null]],
      ],
      meaning:
        'High, and the same from 0.1 mA to 10 mA. That is what makes it good for small signals: the base takes little from the source, and the gain does not follow the signal.',
    },
    vceSat: [[0.01, 1e-3, [null, null, 0.3]]],
    vbeOn: { vce: 5, ic: 1e-3, values: [null, null, 0.85] },
    speed: [40e6, null, null],
    capacitance: [null, null, 4e-12],
    noise: [null, null, 2],
    heat: { toAir: 200 },
    lessons: [
      {
        title: 'Keeping the noise low',
        text: 'Noise depends on the collector current and on the resistance of the source. For a guitar pickup or another source of about 10 kΩ, run the first stage at around 0.1 mA. For 1 kΩ or less, use more. More current than needed only adds noise from the base current.',
      },
      {
        title: 'Mind the 3 V limit',
        text: 'From emitter to base it takes only 3 V the wrong way, half as much as most others. A large input signal through a capacitor can exceed that when the pedal is switched off. A 1N4148 across base and emitter, pointing the other way than the junction, prevents it.',
      },
    ],
    sources: [onsemi('2N5087 Amplifier Transistor', 'Rev. 5, April 2013', '2n5087-d.pdf')],
  }),
  bipolar({
    id: 'S9014',
    aliases: ['SS9014', 'C9014', '9014'],
    kind: 'NPN transistor, low noise',
    lead: 'A quiet NPN with high gain for preamplifiers. Common in radios and audio kits. Its PNP partner is the S9015.',
    drawing: 'TO-92',
    order: 'EBC',
    variants: [
      {
        what: 'The letter after the number is the gain class at 1 mA: A 60 to 150, B 100 to 300, C 200 to 600, D 400 to 1000. Most kits contain C or D.',
      },
    ],
    limits: { vceo: 45, vcbo: 50, vebo: 5, ic: 0.1, power: 0.45, tj: 150 },
    gain: {
      vce: 5,
      rows: [[1e-3, [60, 280, 1000]]],
      meaning:
        'A range of 1 to 16 says little. The letter behind the type number narrows it down, so read it before you replace one.',
    },
    vceSat: [[0.1, 5e-3, [null, 0.14, 0.3]]],
    vbeSat: [[0.1, 5e-3, [null, 0.84, 1]]],
    vbeOn: { vce: 5, ic: 2e-3, values: [0.58, 0.63, 0.7] },
    speed: [150e6, 270e6, null],
    capacitance: [null, 2.2e-12, 3.5e-12],
    noise: [null, 0.9, 10],
    lessons: [
      {
        title: 'As a preamplifier',
        text: 'A good first stage on 9 V: 1 mA of collector current, 4.7 kΩ at the collector and 470 Ω at the emitter for a gain of about 10. Set the base to 1.2 V with two resistors that carry at least ten times the base current, here 50 µA. Then it does not matter whether the gain is 200 or 1000.',
      },
    ],
    sources: [onsemi('SS9014 (Fairchild)', 'Rev. A4, November 2002', 'ss9014-d.pdf')],
  }),
  bipolar({
    id: 'S9015',
    isPnp: true,
    aliases: ['SS9015', 'C9015', '9015'],
    kind: 'PNP transistor, low noise',
    lead: 'The PNP partner of the S9014, for quiet preamplifiers and small switches.',
    drawing: 'TO-92',
    order: 'EBC',
    variants: [
      {
        what: 'The letter after the number is the gain class at 1 mA: A 60 to 150, B 100 to 300, C 200 to 600.',
      },
      {
        what: 'JSCJ promises at most 0.3 V when fully on, but with twice the base current (100 mA and 10 mA).',
        source: 1,
      },
    ],
    limits: { vceo: 45, vcbo: 50, vebo: 5, ic: 0.1, power: 0.45, tj: 150 },
    gain: { vce: 5, rows: [[1e-3, [60, null, 1000]]] },
    vceSat: [[0.1, 5e-3, [null, null, 0.7]]],
    vbeSat: [[0.1, 5e-3, [null, null, 1]]],
    vbeOn: { vce: 5, ic: 2e-3, values: [null, 0.6, 0.75] },
    speed: [100e6, 190e6, null],
    capacitance: [null, 4.5e-12, 7e-12],
    noise: [null, 0.7, 10],
    lessons: [
      {
        title: 'Two in a row',
        text: 'An S9014 followed by an S9015 makes a preamplifier with much gain and little distortion: the NPN amplifies first, and the PNP takes its output from the positive side back towards the middle. A resistor from the last collector to the first emitter then sets the gain by itself.',
      },
    ],
    sources: [
      {
        maker: 'Fairchild',
        title: 'SS9015 PNP Epitaxial Silicon Transistor',
        edition: 'Rev. B2, November 2002',
        url: 'https://static.datasheets.com/doc/10640392-fairchild-ss9015c-ds.pdf',
      },
      jscj('S9015 TO-92', 'Rev. 1.0', 'gallery/file/S9015%20TO-92%20V1.pdf'),
    ],
  }),
  bipolar({
    id: 'S9018',
    aliases: ['SS9018', 'C9018', '9018'],
    kind: 'NPN transistor, high frequency',
    lead: 'A radio transistor: works beyond 1 GHz, but takes only 15 V and 50 mA. For FM transmitters, receivers and oscillators.',
    drawing: 'TO-92',
    order: 'EBC',
    variants: [
      {
        what: 'JSCJ states slightly different limits: V_CEO 18 V, V_CBO 25 V and V_EBO 4 V. Stay below the lower of the two.',
        source: 1,
      },
      { what: 'Gain classes at 1 mA run from D (28 to 45) to I (132 to 198).' },
    ],
    limits: { vceo: 15, vcbo: 30, vebo: 5, ic: 0.05, power: 0.4, tj: 150 },
    gain: { vce: 5, rows: [[1e-3, [28, 100, 198]]] },
    vceSat: [[0.01, 1e-3, [null, null, 0.5]]],
    speed: [700e6, 1.1e9, null],
    capacitance: [null, 1.3e-12, 1.7e-12],
    lessons: [
      {
        title: 'Why a breadboard spoils it',
        text: 'Two neighbouring rows of a breadboard have 2 to 5 pF between them, more than the transistor itself. At 100 MHz every centimetre of wire counts as well. Build such circuits on a small board with short legs, and expect a breadboard version to oscillate somewhere else or not at all.',
      },
      {
        title: 'Not for audio',
        text: 'It works there, but it is so fast that it may oscillate at hundreds of megahertz, too fast for a 150 MHz oscilloscope to show properly. A 100 Ω resistor right at the base calms it.',
      },
    ],
    sources: [
      onsemi('SS9018 (Fairchild)', 'Rev. A4, November 2002', 'ss9018-d.pdf'),
      jscj('S9018 TO-92', 'Rev. 1.0', 'gallery/file/S9018%20TO-92%20V1.pdf'),
    ],
  }),
  bipolar({
    id: 'S8050',
    aliases: ['SS8050', '8050', 'S8050D', '8050S'],
    kind: 'NPN transistor, for larger currents',
    lead: 'A small transistor for loads that are too large for a 2N3904, such as little motors, relays and loudspeakers. Its PNP partner is the S8550.',
    drawing: 'TO-92',
    order: 'EBC',
    variants: [
      {
        what: 'Look closely at the letters. This sheet describes the SS8050: 1.5 A, legs E B C. JSCJ’s plain S8050 carries only 0.5 A and 625 mW, and its legs are in the order E C B. Kits rarely say which one you got.',
        source: 1,
      },
      { what: 'Gain classes at 100 mA: B 85 to 160, C 120 to 200, D 160 to 300.' },
    ],
    limits: { vceo: 25, vcbo: 40, vebo: 6, ic: 1.5, power: 1, tj: 150 },
    gain: {
      vce: 1,
      rows: [
        [5e-3, [45, null, null]],
        [0.1, [85, null, 300]],
        [0.8, [40, null, null]],
      ],
      meaning:
        'Best around 100 mA, where a 2N3904 is already at its end. Even at 800 mA it still has 40.',
    },
    vceSat: [[0.8, 0.08, [null, null, 0.5]]],
    vbeSat: [[0.8, 0.08, [null, null, 1.2]]],
    vbeOn: { vce: 1, ic: 0.01, values: [null, null, 1] },
    speed: [100e6, null, null],
    capacitance: [null, 9e-12, null],
    heat: { toAir: 125 },
    lessons: [
      {
        title: 'Driving a relay or a small motor',
        text: 'For 200 mA on 12 V from a 5 V signal, give the base 10 mA or more: (5 V − 0.8 V) / 10 mA = 420 Ω, so use 390 Ω. Put a 1N4007 across the coil, with its band at the positive side. It gives the current somewhere to go at the moment of switching off.\n\nIf yours may be the 0.5 A kind, 200 mA is fine for both.',
      },
    ],
    test: 'Settle the question of the pins first: let the LCR-T4 tell you which leg is which, and write it on the bag.',
    sources: [
      onsemi('SS8050 NPN Epitaxial Silicon Transistor', 'Rev. 2, February 2022', 'ss8050-d.pdf'),
      jscj('8050S TO-92', 'Rev. 2.0', 'uploads/pdf/20221020/8050S%20TO-92%20V2.pdf'),
    ],
  }),
  bipolar({
    id: 'S8550',
    isPnp: true,
    aliases: ['SS8550', '8550', '8550S'],
    kind: 'PNP transistor, for larger currents',
    lead: 'The PNP partner of the S8050. Together they make the output of a small amplifier or a motor driver.',
    drawing: 'TO-92',
    order: 'EBC',
    variants: [
      {
        what: 'As with the S8050: the SS8550 carries 1.5 A and has its legs in the order E B C. JSCJ’s plain S8550 carries 0.5 A, and its order is E C B.',
        source: 1,
      },
    ],
    limits: { vceo: 25, vcbo: 40, vebo: 6, ic: 1.5, power: 1, tj: 150 },
    gain: {
      vce: 1,
      rows: [
        [5e-3, [45, 170, null]],
        [0.1, [85, 160, 300]],
        [0.8, [40, 80, null]],
      ],
    },
    vceSat: [[0.8, 0.08, [null, 0.28, 0.5]]],
    vbeSat: [[0.8, 0.08, [null, 0.98, 1.2]]],
    vbeOn: { vce: 1, ic: 0.01, values: [null, 0.66, 1] },
    speed: [100e6, 200e6, null],
    capacitance: [null, 15e-12, null],
    heat: { toAir: 125 },
    lessons: [
      {
        title: 'A push-pull output',
        text: 'Join the emitters of an S8050 and an S8550, and also their bases: the pair carries far more current than an op-amp, enough for a small loudspeaker. Without more, nothing happens while the signal is within 0.6 V of the middle, which you hear as a harsh crossover distortion. Two 1N4148 between the bases, or feedback from the emitters to the op-amp, remove most of it.',
      },
    ],
    test: 'Settle the question of the pins first: let the LCR-T4 tell you which leg is which, and write it on the bag.',
    sources: [
      onsemi('SS8550 PNP Epitaxial Silicon Transistor', 'Rev. 3, August 2021', 'ss8550-d.pdf'),
      jscj('8550S TO-92', 'Rev. 2.0', 'gallery/file/8550S%20TO-92%20V2.pdf'),
    ],
  }),
  bipolar({
    id: 'C945',
    aliases: ['2SC945', 'KSC945'],
    kind: 'NPN transistor, small signal',
    lead: 'A Japanese classic for audio amplifiers and oscillators, found in many old radios and power supplies.',
    drawing: 'TO-92',
    order: 'ECB',
    variants: [
      {
        what: 'The collector is in the middle, unlike in a 2N3904. onsemi makes both: the KSC945 has the order E B C, and only the one with the suffix “-C” has E C B.',
      },
      {
        what: 'Tiger Electronic allows 400 mW but only 125 °C, and gives the gain classes O 70 to 140, Y 120 to 240, GR 200 to 400 and BL 350 to 700.',
        source: 1,
      },
    ],
    limits: { vceo: 50, vcbo: 60, vebo: 5, ic: 0.15, power: 0.25, tj: 150 },
    gain: {
      vce: 6,
      rows: [[1e-3, [120, null, 240]]],
      meaning: 'This is class Y. The letters behind the type number tell the class.',
    },
    allClasses: { ic: 1e-3, values: [70, null, 700], source: 1 },
    vceSat: [[0.1, 0.01, [null, 0.15, 0.3]]],
    speed: [null, 300e6, null],
    capacitance: [null, 2.5e-12, null],
    noise: [null, 4, null],
    heat: { toAir: 500 },
    lessons: [
      {
        title: 'Replacing one',
        text: 'A 2N3904 or C1815 has similar values and can take its place in most circuits, but the legs have to be swapped. When you repair something old, compare the pins before the numbers.',
      },
    ],
    sources: [
      onsemi('KSC945 NPN Epitaxial Silicon Transistor', 'Rev. 3, June 2024', 'ksc945-d.pdf'),
      {
        maker: 'Tiger Electronic',
        title: 'C945 Transistor (NPN)',
        edition: 'January 2011',
        url: 'https://www.datasheetspdf.com/pdf/981209/TGS/C945/1',
      },
    ],
  }),
  bipolar({
    id: 'C1815',
    aliases: ['2SC1815', 'KSC1815'],
    kind: 'NPN transistor, small signal',
    lead: 'The standard small transistor of Japanese audio gear: quiet, with an even gain from 0.1 mA to 100 mA.',
    drawing: 'TO-92',
    order: 'ECB',
    variants: [
      {
        what: 'The collector is in the middle. In a circuit drawn for a 2N3904, turn or cross the legs.',
      },
      {
        what: 'Gain classes: O 70 to 140, Y 120 to 240, GR 200 to 400, BL 350 to 700. JSCJ sells all of them.',
        source: 1,
      },
    ],
    limits: { vceo: 50, vcbo: 60, vebo: 5, ic: 0.15, power: 0.4, tj: 150 },
    gain: {
      vce: 6,
      rows: [
        [2e-3, [120, null, 240]],
        [0.15, [25, null, null]],
      ],
      meaning: 'This is class Y. The letters behind the type number tell the class.',
    },
    allClasses: { ic: 2e-3, values: [70, null, 700], source: 1 },
    vceSat: [[0.1, 0.01, [null, 0.1, 0.25]]],
    vbeSat: [[0.1, 0.01, [null, null, 1]]],
    speed: [80e6, null, null],
    capacitance: [null, 2e-12, 3e-12],
    noise: [null, 1, 10],
    heat: { toAir: 312 },
    lessons: [
      {
        title: 'As a follower',
        text: 'Collector to the supply, output from the emitter: the voltage stays the same, less 0.65 V, but the load is a hundred times easier for the source. A guitar pickup that loses its treble on a long cable keeps it with one C1815 in between. Bias the base to half the supply through 1 MΩ, and take 10 kΩ at the emitter.',
      },
    ],
    sources: [
      onsemi('KSC1815 NPN Epitaxial Silicon Transistor', 'Rev. 4, April 2025', 'ksc1815-d.pdf'),
      {
        maker: 'JSCJ',
        title: 'C1815 TO-92',
        edition: 'Rev. 2.0',
        url: 'https://file.thegioiic.com/upload/documents/1734592197_C1815_TO-92_V2.pdf',
      },
    ],
  }),
  bipolar({
    id: 'TIP31C',
    aliases: ['TIP31'],
    kind: 'NPN power transistor',
    lead: 'A sturdy transistor for up to 3 A and 100 V: motors, lamps, power supplies and amplifier outputs.',
    drawing: 'TO-220',
    order: 'BCE',
    variants: [{ what: 'The letter is the voltage: TIP31A 60 V, TIP31B 80 V, TIP31C 100 V.' }],
    limits: { vceo: 100, vcbo: 100, vebo: 5, ic: 3, peak: 5, power: 2, casePower: 40, tj: 150 },
    gain: {
      vce: 4,
      rows: [
        [1, [25, null, null]],
        [3, [10, null, 50]],
      ],
      meaning:
        'Low, like that of all large transistors. For 3 A the base may need 300 mA, which no logic chip or microcontroller can give. Drive it with an S8050, or use a MOSFET.',
    },
    vceSat: [[3, 0.375, [null, null, 1.2]]],
    vbeOn: { vce: 4, ic: 3, values: [null, null, 1.8] },
    speed: [3e6, null, null],
    heat: { toAir: 62.5, toCase: 3.125 },
    lessons: [
      {
        title: 'The heat sink',
        text: 'As a switch for 2 A it drops up to 1 V and makes 2 W. Without a heat sink that is 2 × 62.5 = 125 °C above the air: too hot. With a heat sink of 10 °C/W it is 2 × (3.1 + 0.5 + 10) = 27 °C.\n\nThe tab is connected to the collector. If two transistors share a heat sink, or it touches the case, put a mica or silicone sheet and a plastic bushing in between.',
      },
    ],
    sources: [
      onsemi('TIP31A, TIP31B, TIP31C and TIP32 Series', 'Rev. 17, June 2024', 'tip31a-d.pdf'),
    ],
  }),
  ...([false, true] as const).map((isPnp) =>
    bipolar({
      id: isPnp ? 'TIP42C' : 'TIP41C',
      isPnp,
      aliases: [isPnp ? 'TIP42' : 'TIP41'],
      kind: isPnp ? 'PNP power transistor' : 'NPN power transistor',
      lead: isPnp
        ? 'The PNP partner of the TIP41C. Together they form the output stage of audio amplifiers up to about 50 W.'
        : 'Like the TIP31C, but for twice the current. The usual choice for home-made power amplifiers and power supplies. Its PNP partner is the TIP42C.',
      drawing: 'TO-220',
      order: 'BCE',
      variants: [
        {
          what: isPnp
            ? 'The letter is the voltage: TIP42A 60 V, TIP42B 80 V, TIP42C 100 V.'
            : 'The letter is the voltage: TIP41A 60 V, TIP41B 80 V, TIP41C 100 V.',
        },
      ],
      limits: { vceo: 100, vcbo: 100, vebo: 5, ic: 6, peak: 10, power: 2, casePower: 65, tj: 150 },
      gain: {
        vce: 4,
        rows: [
          [0.3, [30, null, null]],
          [3, [15, null, 75]],
        ],
      },
      vceSat: [[6, 0.6, [null, null, 1.5]]],
      vbeOn: { vce: 4, ic: 6, values: [null, null, 2] },
      speed: [3e6, null, null],
      heat: { toAir: 57, toCase: 1.67 },
      lessons: [
        isPnp
          ? {
              title: 'In an output stage',
              text: 'Join the emitters of a TIP41C and a TIP42C to the loudspeaker, each through 0.22 to 0.47 Ω. These small resistors keep the pair from running away: a warmer transistor wants more current, and the resistor takes away base voltage when it gets it. Mount both and the biasing transistor on the same heat sink.',
            }
          : {
              title: 'How much it can really take',
              text: '65 W only holds with the case at 25 °C. With a heat sink of 3 °C/W in a 25 °C room, the chip reaches its 150 °C at 125 / (1.67 + 0.5 + 3) = 24 W. Plan for less, so that it lives long.\n\nThe tab is the collector, so insulate it from the heat sink.',
            },
      ],
      sources: [
        onsemi('TIP41 and TIP42 Series Complementary Power', 'Rev. 12, June 2024', 'tip41a-d.pdf'),
      ],
    }),
  ),
  ...([false, true] as const).map((isPnp) =>
    bipolar({
      id: isPnp ? 'B772' : 'D882',
      isPnp,
      aliases: [isPnp ? '2SB772' : '2SD882'],
      kind: isPnp ? 'PNP transistor, medium power' : 'NPN transistor, medium power',
      lead: isPnp
        ? 'The PNP partner of the D882, for up to 3 A at low voltages.'
        : 'Carries 3 A and drops little voltage doing it. Between an S8050 and a TIP31C in size, and better than both for motors and lamps on 12 V.',
      drawing: 'TO-126',
      order: 'ECB',
      variants: [
        {
          what: 'ST numbers the legs from the other side: 1 is the base and 3 the emitter. The order on the part is the same as here.',
        },
      ],
      limits: { vceo: 30, vcbo: 60, vebo: 5, ic: 3, peak: 6, casePower: 12.5, tj: 150 },
      gain: {
        vce: 2,
        rows: [
          [0.1, [100, null, 300]],
          [1, [80, null, null]],
          [3, [30, null, null]],
        ],
        meaning:
          'Three times that of a TIP31C at the same current, because it only has to block 30 V.',
      },
      vceSat: [
        [1, 0.05, [null, null, 0.4]],
        [2, 0.1, [null, null, 0.7]],
        [3, 0.15, [null, null, 1.1]],
      ],
      vbeSat: [[2, 0.1, [null, null, 1.2]]],
      speed: [null, 100e6, null],
      heat: { toCase: 10 },
      lessons: [
        isPnp
          ? HIGH_SIDE(
              'B772',
              'For 1 A on 5 V, draw 50 mA from the base: (5 V − 0.9 V) / 50 mA = 82 Ω. That resistor gets 0.2 W warm.',
            )
          : {
              title: 'A 1 A switch for 12 V',
              text: '1 A needs 20 to 50 mA at the base. A 555 gives that directly: (11 V − 0.9 V) / 40 mA = 250 Ω, so use 270 Ω with half a watt. A microcontroller does not, so put a 2N3904 in front.\n\nAt 1 A it drops 0.4 V at most and stays below 0.5 W, so it needs no heat sink.',
            },
      ],
      sources: [
        st(
          isPnp ? '2SB772 PNP Medium Power Transistor' : '2SD882 NPN Medium Power Transistor',
          'Rev. 3, October 2007',
          isPnp ? '2sb772' : '2sd882',
        ),
      ],
    }),
  ),
  irf540(),
];

function irf540(): DataSheet {
  return {
    id: 'IRF540N',
    aliases: ['IRF540', 'IRF540NPBF'],
    kind: 'N-channel power MOSFET',
    category: 'semiconductor',
    part: { type: 'nmos', preset: 'IRF540N' },
    lead: 'A switch for up to 100 V and many amperes that is controlled by voltage alone. It needs about 10 V at its gate, so 5 V logic cannot drive it fully.',
    drawing: { kind: 'TO-220' },
    packageName: 'TO-220',
    ...PACKAGES['TO-220'],
    pins: [
      {
        number: 1,
        name: 'Gate',
        terminal: 'gate',
        does: 'Its voltage above the source controls the switch. Takes no current once it is charged. Never leave it open.',
      },
      {
        number: 2,
        name: 'Drain',
        terminal: 'drain',
        does: 'The current enters here. The load goes here. Also the metal tab.',
      },
      {
        number: 3,
        name: 'Source',
        terminal: 'source',
        does: 'The current leaves here, usually to ground.',
      },
    ],
    variants: [
      {
        what: 'IRF540 and IRF540N are two generations. The older IRF540 (Vishay) has 0.077 Ω and 28 A instead of 0.044 Ω and 33 A. Kits print either name.',
        source: 1,
      },
    ],
    ratings: [
      {
        name: 'Drain to source voltage',
        symbol: 'V_DSS',
        max: 100,
        unit: 'V',
        probe: across('drain', 'source'),
        meaning:
          'The most it can block. Coils exceed it at the moment of switching off, unless a diode catches them.',
      },
      {
        name: 'Gate to source voltage',
        symbol: 'V_GS',
        max: 20,
        unit: 'V',
        probe: across('gate', 'source'),
        meaning:
          'In either direction. The gate is insulated by a layer of glass so thin that a touch with a charged finger can break it. After that the MOSFET is always on or dead.',
      },
      {
        name: 'Drain current, with the case at 25 °C',
        symbol: 'I_D',
        max: 33,
        unit: 'A',
        probe: { into: 'drain' },
        meaning:
          'Another number from the front page. At a case temperature of 100 °C it is 23 A, and without a heat sink about 5 A.',
      },
      { name: 'Drain current, short pulse', symbol: 'I_DM', max: 110, unit: 'A' },
      {
        name: 'Power, with the case held at 25 °C',
        symbol: 'P_D',
        max: 130,
        unit: 'W',
        probe: power,
        meaning: 'In free air it is about 2 W: (150 °C − 25 °C) / 62 °C/W.',
      },
      { name: 'Junction temperature', symbol: 'T_J', max: 175, unit: '°C', probe: temperature },
    ],
    characteristics: [
      measured('Threshold voltage', 'V', [2, null, 4], {
        symbol: 'V_GS(th)',
        at: 'I_D = 0.25 mA',
        check: { measure: 'threshold', id: 250e-6 },
        meaning:
          'Where it only just begins to conduct, a quarter of a milliampere. It is often mistaken for the voltage that switches it on.',
      }),
      measured('Resistance when fully on', 'Ω', [null, null, 0.044], {
        symbol: 'R_DS(on)',
        at: 'V_GS = 10 V, I_D = 16 A',
        check: { measure: 'on-resistance', vgs: 10, id: 16 },
        meaning:
          'Note the 10 V. Nothing is promised for less. When the chip is hot, it is about twice as high.',
      }),
      measured('Total gate charge', 'C', [null, null, 71e-9], {
        symbol: 'Q_g',
        at: 'I_D = 16 A, V_DS = 80 V, V_GS = 10 V',
        meaning:
          'What has to flow into the gate each time it switches on. Charge divided by current is the time: with 20 mA it takes 3.6 µs, with 1 A only 71 ns.',
      }),
      measured('Input capacitance', 'F', [null, 1.96e-9, null], {
        symbol: 'C_iss',
        at: 'V_DS = 25 V',
      }),
      measured('Output capacitance', 'F', [null, 250e-12, null], {
        symbol: 'C_oss',
        at: 'V_DS = 25 V',
      }),
      measured('Capacitance from drain to gate', 'F', [null, 40e-12, null], {
        symbol: 'C_rss',
        at: 'V_DS = 25 V',
        meaning:
          'Small, but it works against the gate drive while the drain moves. The gate voltage stands still during that time.',
      }),
      measured('Rise time', 's', [null, 35e-9, null], {
        symbol: 't_r',
        at: 'I_D = 16 A, R_G = 5.1 Ω',
      }),
      measured('Fall time', 's', [null, 35e-9, null], {
        symbol: 't_f',
        at: 'I_D = 16 A, R_G = 5.1 Ω',
      }),
      measured('Warming, chip to air', '°C/W', [null, null, 62], { symbol: 'R_θJA' }),
      measured('Warming, chip to case', '°C/W', [null, null, 1.15], { symbol: 'R_θJC' }),
    ],
    lessons: [
      {
        title: 'As a switch',
        text: 'Source to ground, load between the supply and the drain. Drive the gate with 10 to 12 V through about 100 Ω, and put 100 kΩ from gate to source so that it stays off while nothing drives it. A motor needs a diode across it, band to the supply.\n\nWith 5 A it drops 5 A × 0.044 Ω = 0.22 V and makes 1.1 W. That works without a heat sink, but it gets hot.',
      },
      {
        title: 'From a 5 V signal',
        text: 'At 5 V one IRF540N may carry several amperes and the next one hardly any. Let a 2N3904 pull the gate down and a 1 kΩ resistor pull it up to 12 V. The signal is upside down then, and switching on takes a few microseconds, which is fine up to some kilohertz.',
      },
      {
        title: 'The diode inside',
        text: 'From source to drain there is always a diode. A MOSFET therefore cannot block backwards: with the supply reversed, the load is on.',
      },
    ],
    test: 'In diode mode, put the red lead on the source and the black one on the drain: about 0.5 V, the diode inside. Now touch the gate with the red lead, with the black one on the source. That charges it, and drain to source then shows nearly a short circuit. Join gate and source with a finger, and it opens again. If it conducts all the time, the gate has been destroyed.',
    sources: [
      {
        maker: 'Infineon',
        title: 'IRF540NPbF HEXFET Power MOSFET',
        edition: 'Rev. 2.1, 24 July 2026',
        url: 'https://www.infineon.com/dgdl/irf540npbf.pdf?fileId=5546d462533600a4015355e39f0d19a1',
      },
      {
        maker: 'Vishay',
        title: 'IRF540 Power MOSFET',
        edition: 'Rev. C, 2 August 2021, document 91021',
        url: 'https://www.vishay.com/docs/91021/irf540.pdf',
      },
    ],
  };
}
