import type { DataSheet, Source } from '../types.ts';
import { across, limit, measured, power, temperature, type Values, vishay } from './shared.ts';

const FIVE = vishay(
  'TLHR5400, TLHY5400, TLHG5400 Standard LED in Ø 5 mm',
  'Rev. 2.6, 9 September 2022, document 83012',
  '83012/tlhg540.pdf',
);
const THREE = vishay(
  'TLHR4200, TLHY4200, TLHG4200 Standard LED in Ø 3 mm',
  'Rev. 2.3, 26 February 2018, document 83005',
  '83005/tlhg420.pdf',
);
const CREE: Source = {
  maker: 'Cree LED',
  title: 'C503B 5-mm Round LED, Blue and Green',
  edition: 'CLD-CT1094.004',
  url: 'https://www.mouser.com/datasheet/2/90/cree.C503B%20BAS%20BAN%20BCS%20BCN%20GAS%20GAN%20GCS%20GCN%201094%5B1%5D-1160712.pdf',
};
const CREE_WHITE: Source = {
  maker: 'Cree LED',
  title: 'C503R-WAN 5-mm Round LED, White',
  edition: 'CLD-CT203.000',
  url: 'https://mm.digikey.com/Volume0/opasdata/d220001/medias/docus/946/C503R-WAN.pdf',
};

interface Led {
  color: string;
  preset: string;
  lead: string;
  current: number;
  surge: [number, string];
  reverse: number;
  power: number;
  tj?: number;
  toAir?: number;
  forward: Values;
  wavelength?: Values;
  capacitance?: number;
  /** For the worked example. */
  usual: number;
  note: DataSheet['lessons'][number];
  variants?: DataSheet['variants'];
  sources: Source[];
}

const led = (l: Led): DataSheet => {
  const resistor = (volts: number, amps: number) => Math.round((volts - l.usual) / amps);
  return {
    id: `${l.color} LED`,
    marking: 'LED',
    aliases: ['light', 'indicator', '3 mm', '5 mm'],
    kind: 'Light-emitting diode, 3 mm or 5 mm',
    category: 'semiconductor',
    part: { type: 'led', preset: l.preset },
    lead: l.lead,
    drawing: { kind: 'upright', body: 'led', width: 5, height: 8.7, pitch: 2.54 },
    packageName: '3 mm or 5 mm round',
    fit: 'Legs 2.54 mm apart, so they fit into neighbouring rows of a breadboard. Both sizes have the same values: only the lens differs.',
    pins: [
      {
        number: 1,
        name: 'Cathode',
        terminal: 'cathode',
        does: 'The short leg, on the flat side of the rim. To the negative side.',
      },
      { number: 2, name: 'Anode', terminal: 'anode', does: 'The long leg. To the positive side.' },
    ],
    orientation:
      'The long leg is the anode. On a used one with cut legs, feel for the flat spot on the rim: it is at the cathode.',
    ...(l.variants && { variants: l.variants }),
    ratings: [
      limit('Forward current, continuous', 'A', l.current, {
        symbol: 'I_F',
        probe: { into: 'anode' },
        meaning:
          'You will not need it. Modern LEDs are bright at 5 mA, and at 1 mA good enough as an indicator.',
      }),
      limit('Forward current, short pulse', 'A', l.surge[0], { symbol: 'I_FSM', at: l.surge[1] }),
      limit('Reverse voltage', 'V', l.reverse, {
        symbol: 'V_R',
        probe: across('cathode', 'anode'),
        meaning:
          'Very little. On AC, or where the polarity may be swapped, put a 1N4148 in parallel the other way round.',
      }),
      limit('Power', 'W', l.power, { symbol: 'P_V', probe: power }),
      ...(l.tj
        ? [limit('Junction temperature', '°C', l.tj, { symbol: 'T_J', probe: temperature })]
        : []),
    ],
    characteristics: [
      measured('Forward voltage', 'V', l.forward, {
        symbol: 'V_F',
        at: 'I_F = 20 mA',
        check: { measure: 'forward', current: 0.02 },
        meaning:
          'Set by the color: the bluer the light, the higher the voltage. It is what the LED takes for itself. The resistor gets the rest.',
      }),
      ...(l.wavelength
        ? [
            measured('Color of the light', 'nm', l.wavelength, {
              symbol: 'λ_d',
              meaning:
                'The dominant wavelength. The eye sees from about 400 nm, violet, to 700 nm, deep red.',
            }),
          ]
        : []),
      ...(l.capacitance
        ? [measured('Capacitance at 0 V', 'F', [null, l.capacitance, null], { symbol: 'C_J' })]
        : []),
      ...(l.toAir
        ? [measured('Warming, chip to air', '°C/W', [null, null, l.toAir], { symbol: 'R_θJA' })]
        : []),
    ],
    lessons: [
      {
        title: 'The resistor',
        text: `An LED without a resistor takes whatever the supply gives, and dies. For 10 mA from 5 V: (5 V − ${l.usual} V) / 10 mA = ${resistor(5, 0.01)} Ω. For 10 mA from 12 V: ${resistor(12, 0.01)} Ω. The next larger value is always fine.\n\nTo use several on 12 V, put them in series with one resistor. In parallel each one needs its own, because the one with the lowest voltage would take most of the current.`,
      },
      l.note,
    ],
    test: `In diode mode most multimeters make it glow faintly and show its voltage at about 1 mA, here around ${(l.usual - 0.15).toFixed(1)} V.${l.usual > 2.8 ? ' Some meters cannot reach that and show nothing.' : ''} Or set the Korad to 5 V and 10 mA: its current limit then does the job of the resistor.`,
    sources: l.sources,
  };
};

const STANDARD = {
  current: 0.03,
  surge: [1, '10 µs'] as [number, string],
  reverse: 6,
  power: 0.1,
  tj: 100,
  toAir: 350,
  capacitance: 50e-12,
  sources: [FIVE, THREE],
};

export const leds: DataSheet[] = [
  led({
    ...STANDARD,
    color: 'Red',
    preset: 'red',
    lead: 'The original LED, with the lowest voltage of the visible colors. Runs from two 1.5 V cells.',
    forward: [null, 2, 3],
    wavelength: [612, null, 630],
    usual: 1.9,
    note: {
      title: 'As a voltage reference',
      text: 'At a steady 1 to 2 mA, a red LED holds about 1.8 V, more steadily than a 2.7 V Zener diode. Current sources in amplifiers often use one, and it shows that it works.',
    },
  }),
  led({
    ...STANDARD,
    color: 'Yellow',
    preset: 'yellow',
    lead: 'Between red and green in color and in voltage.',
    forward: [null, 2.4, 3],
    wavelength: [581, null, 594],
    usual: 2,
    note: {
      title: 'Different brightness at the same current',
      text: 'The eye is most sensitive to yellow-green light. If several colors should look equally bright, choose the resistors by looking, not by calculating.',
    },
  }),
  led({
    ...STANDARD,
    color: 'Green',
    preset: 'green',
    lead: 'There are two very different green LEDs: the classic yellowish green with about 2.1 V, and the emerald green with about 3.2 V.',
    forward: [null, 2.4, 3],
    wavelength: [562, null, 575],
    usual: 2.1,
    variants: [
      {
        what: 'Bright emerald green LEDs with a clear lens are made like blue ones. Cree’s has 520 to 535 nm, needs 3.2 V (up to 4.0 V), and takes only 5 V in reverse. LiveBench simulates the classic kind.',
        source: 2,
      },
    ],
    note: {
      title: 'Which one do you have?',
      text: 'Connect it with 1 kΩ to 5 V and measure across it. About 2 V means the classic kind, and close to 3 V the emerald one. From two 1.5 V cells only the first one lights properly.',
    },
    sources: [FIVE, THREE, CREE],
  }),
  led({
    color: 'Blue',
    preset: 'blue',
    lead: 'Needs about 3.2 V, more than any other single color, and is very bright. Often too bright at 10 mA.',
    current: 0.03,
    surge: [0.1, 'Pulses of 0.1 ms, a tenth of the time'],
    reverse: 5,
    power: 0.12,
    forward: [null, 3.2, 4],
    wavelength: [465, 470, 480],
    usual: 3.1,
    note: {
      title: 'Not from 3.3 V',
      text: 'With 3.3 V there is only 0.1 to 0.2 V left for the resistor, so the current depends on the LED, the temperature and luck. Use 5 V or more. Blue LEDs are also sensitive to static charge: touch something grounded first.',
    },
    sources: [CREE],
  }),
  led({
    color: 'White',
    preset: 'white',
    lead: 'A blue LED under a yellow glowing layer. Your eye mixes both to white.',
    current: 0.025,
    surge: [0.1, 'Pulses of 0.1 ms, a tenth of the time'],
    reverse: 5,
    power: 0.1,
    forward: [null, 3.4, 4],
    usual: 3.1,
    note: {
      title: 'As a light',
      text: 'Several in a row from 12 V: three take about 9.5 V, which leaves 2.5 V for a 150 Ω resistor at 17 mA. Four in a row do not work, because nothing would be left to control the current.',
    },
    sources: [CREE_WHITE],
  }),
];
