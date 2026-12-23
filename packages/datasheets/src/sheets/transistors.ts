import type { DataSheet, Probe, Rating } from '../types.ts';

const across = (a: string, b: string): Probe => ({ across: [a, b] });

/** The limits that every bipolar transistor has, with the same explanations. */
export const bipolarRatings = (limits: {
  vceo: number;
  vcbo: number;
  vebo: number;
  ic: number;
  peak?: number;
  /** At an air temperature of 25 °C, without a heat sink. */
  power: number;
  casePower?: number;
  tj: number;
}): Rating[] => [
  {
    name: 'Collector to emitter voltage, base open',
    symbol: 'V_CEO',
    max: limits.vceo,
    unit: 'V',
    probe: across('collector', 'emitter'),
    meaning:
      'The most it can block when it is off. Above it the transistor conducts on its own, and the heat destroys it. Coils push far past their supply when they are switched off, so give them a diode.',
  },
  {
    name: 'Collector to base voltage, emitter open',
    symbol: 'V_CBO',
    max: limits.vcbo,
    unit: 'V',
    probe: across('collector', 'base'),
    meaning:
      'Higher than V_CEO, because no gain multiplies the leakage while the emitter is open. Design with V_CEO.',
  },
  {
    name: 'Emitter to base voltage, reversed',
    symbol: 'V_EBO',
    max: limits.vebo,
    unit: 'V',
    probe: across('emitter', 'base'),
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
  {
    name: 'Power, in air at 25 °C',
    symbol: 'P_D',
    max: limits.power,
    unit: 'W',
    probe: { reading: 'power' },
    meaning:
      'Voltage from collector to emitter times collector current. In a warmer place it is less, down to nothing at the highest junction temperature.',
  },
  ...(limits.casePower === undefined
    ? []
    : [
        {
          name: 'Power, with the case held at 25 °C',
          symbol: 'P_D',
          max: limits.casePower,
          unit: 'W',
          meaning:
            'The big number on the first page. Only a very large heat sink comes near it, because the case itself would have to stay at room temperature.',
        },
      ]),
  {
    name: 'Junction temperature',
    symbol: 'T_J',
    max: limits.tj,
    unit: '°C',
    probe: { reading: 'temperature' },
    meaning: 'The temperature of the chip inside, which is always hotter than the case you touch.',
  },
];

const ebc = [
  {
    number: 1,
    name: 'Emitter',
    terminal: 'emitter',
    does: 'Base and collector current leave here. The arrow in the symbol.',
  },
  {
    number: 2,
    name: 'Base',
    terminal: 'base',
    does: 'A small current in here controls the transistor. Always through a resistor.',
  },
  {
    number: 3,
    name: 'Collector',
    terminal: 'collector',
    does: 'The large, controlled current enters here. The load goes here.',
  },
];

export const transistors: DataSheet[] = [
  {
    id: '2N3904',
    kind: 'NPN transistor, small signal',
    category: 'semiconductor',
    part: { type: 'npn', preset: '2N3904' },
    lead: 'The everyday small NPN transistor: switches loads up to about 100 mA and amplifies small signals. Its mirror image is the 2N3906.',
    drawing: { kind: 'TO-92' },
    packageName: 'TO-92',
    fit: 'Legs 1.27 mm apart. Spread the outer two to 2.54 mm for a breadboard.',
    pins: ebc,
    orientation: 'With the flat side towards you and the legs down, count from left to right.',
    ratings: bipolarRatings({
      vceo: 40,
      vcbo: 60,
      vebo: 6,
      ic: 0.2,
      power: 0.625,
      casePower: 1.5,
      tj: 150,
    }),
    characteristics: [
      {
        name: 'Current gain',
        symbol: 'h_FE',
        at: 'I_C = 0.1 mA, V_CE = 1 V',
        min: 40,
        unit: '',
        check: { measure: 'gain', vce: 1, ic: 1e-4 },
      },
      {
        name: 'Current gain',
        symbol: 'h_FE',
        at: 'I_C = 1 mA, V_CE = 1 V',
        min: 70,
        unit: '',
        check: { measure: 'gain', vce: 1, ic: 1e-3 },
      },
      {
        name: 'Current gain',
        symbol: 'h_FE',
        at: 'I_C = 10 mA, V_CE = 1 V',
        min: 100,
        max: 300,
        unit: '',
        check: { measure: 'gain', vce: 1, ic: 0.01 },
        meaning:
          'Collector current divided by base current. Two transistors from the same bag can differ threefold, so a circuit has to work with any value in this range.',
      },
      {
        name: 'Current gain',
        symbol: 'h_FE',
        at: 'I_C = 50 mA, V_CE = 1 V',
        min: 60,
        unit: '',
        check: { measure: 'gain', vce: 1, ic: 0.05 },
      },
      {
        name: 'Current gain',
        symbol: 'h_FE',
        at: 'I_C = 100 mA, V_CE = 1 V',
        min: 30,
        unit: '',
        check: { measure: 'gain', vce: 1, ic: 0.1 },
        meaning:
          'The gain collapses at high current. This row is why a 2N3904 makes a poor 200 mA switch.',
      },
      {
        name: 'Voltage left when fully on',
        symbol: 'V_CE(sat)',
        at: 'I_C = 10 mA, I_B = 1 mA',
        max: 0.2,
        unit: 'V',
        check: { measure: 'vce-sat', ic: 0.01, ib: 1e-3 },
        meaning:
          'What a closed switch still drops. Note the test: the base gets a tenth of the collector current, far more than the gain suggests. Do the same when you use it as a switch.',
      },
      {
        name: 'Voltage left when fully on',
        symbol: 'V_CE(sat)',
        at: 'I_C = 50 mA, I_B = 5 mA',
        max: 0.3,
        unit: 'V',
        check: { measure: 'vce-sat', ic: 0.05, ib: 5e-3 },
      },
      {
        name: 'Base voltage when fully on',
        symbol: 'V_BE(sat)',
        at: 'I_C = 10 mA, I_B = 1 mA',
        min: 0.65,
        max: 0.85,
        unit: 'V',
        check: { measure: 'vbe-sat', ic: 0.01, ib: 1e-3 },
        meaning: 'Subtract it from the driving voltage before you calculate the base resistor.',
      },
    ],
    lessons: [
      {
        title: 'As a switch',
        text: 'Put the load between the supply and the collector, and the emitter on ground. Give the base a tenth of the load current. To switch a 20 mA LED from a 5 V signal: 2 mA into the base, so the resistor is (5 V − 0.7 V) / 2 mA = 2.15 kΩ. Use 2.2 kΩ.',
      },
    ],
    test: 'In diode mode, a multimeter shows about 0.65 V from base to emitter and from base to collector, and nothing the other way round or from collector to emitter. The LCR-T4 finds the pins by itself and shows the gain.',
    sources: [
      {
        maker: 'onsemi',
        title: '2N3903, 2N3904 General Purpose Transistors',
        edition: 'Rev. 9, August 2021',
        url: 'https://www.onsemi.com/pdf/datasheet/2n3903-d.pdf',
      },
    ],
  },
];
