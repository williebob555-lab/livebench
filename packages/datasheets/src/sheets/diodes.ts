import type { Characteristic, DataSheet, Drawing, Rating, Source, Variant } from '../types.ts';
import { across, amps, limit, measured, temperature, type Values, vishay } from './shared.ts';

export const DIODE_PINS = [
  { number: 1, name: 'Anode', terminal: 'anode', does: 'Current enters here.' },
  {
    number: 2,
    name: 'Cathode',
    terminal: 'cathode',
    does: 'Current leaves here. Marked with the band. The bar in the symbol.',
  },
];

const DIODE_TEST =
  'In diode mode, with the red lead on the end without the band, a multimeter shows the forward voltage at about 1 mA.';

interface Rectifier {
  id: string;
  type: 'diode' | 'schottky';
  kind: string;
  aliases?: string[];
  lead: string;
  packageName: string;
  body: Omit<Extract<Drawing, { kind: 'axial' }>, 'kind'>;
  fit: string;
  /** Peak reverse voltage. */
  vrrm: number;
  more?: Rating[];
  current: number;
  currentAt: string;
  surge: number;
  tj: number;
  /** Forward current and voltage. */
  vf: [number, Values][];
  vfAt?: string;
  /** Reverse current at 25 °C and when hot. */
  leakage: [number, number, string];
  capacitance?: number;
  /** Reverse recovery time. */
  recovery?: Characteristic;
  heat: Characteristic[];
  variants?: Variant[];
  lessons: DataSheet['lessons'];
  test: string;
  sources: Source[];
}

const rectifier = (d: Rectifier): DataSheet => ({
  id: d.id,
  kind: d.kind,
  category: 'semiconductor',
  part: { type: d.type, preset: d.id },
  ...(d.aliases && { aliases: d.aliases }),
  lead: d.lead,
  drawing: { kind: 'axial', ...d.body },
  packageName: d.packageName,
  fit: d.fit,
  pins: DIODE_PINS,
  orientation: 'The band marks the cathode, the end where the current comes out.',
  ...(d.variants && { variants: d.variants }),
  ratings: [
    limit('Reverse voltage, repeated peaks', 'V', d.vrrm, {
      symbol: 'V_RRM',
      probe: across('cathode', 'anode'),
      meaning:
        'The most it blocks. Behind a transformer with a capacitor, the diode sees twice the peak: 2.8 times the AC voltage. Plan with half of this number.',
    }),
    ...(d.more ?? []),
    limit('Forward current, average', 'A', d.current, {
      symbol: 'I_F(AV)',
      at: d.currentAt,
      probe: { into: 'anode' },
    }),
    limit('Forward current, a single surge', 'A', d.surge, {
      symbol: 'I_FSM',
      at: 'Half a sine wave of 8.3 ms',
      meaning:
        'For the moment of switching on, when an empty capacitor draws a very large current. Not to be repeated before the diode has cooled down.',
    }),
    limit('Junction temperature', '°C', d.tj, { symbol: 'T_J', probe: temperature }),
  ],
  characteristics: [
    ...d.vf.map(([current, values], index) =>
      measured('Forward voltage', 'V', values, {
        symbol: 'V_F',
        at: `I_F = ${amps(current)}${d.vfAt ? `, ${d.vfAt}` : ''}`,
        check: { measure: 'forward', current },
        ...(index === 0 && {
          meaning:
            'Lost on the way through the diode, and turned into heat. A maximum: most are lower. It falls by about 2 mV with every degree.',
        }),
      }),
    ),
    measured('Leakage when it blocks', 'A', [null, null, d.leakage[0]], {
      symbol: 'I_R',
      at: 'At the full reverse voltage, 25 °C',
      check: { measure: 'leakage', voltage: d.vrrm },
    }),
    measured('Leakage when it blocks', 'A', [null, null, d.leakage[1]], {
      symbol: 'I_R',
      at: `At the full reverse voltage, ${d.leakage[2]}`,
      meaning: 'It roughly doubles with every 10 °C.',
    }),
    ...(d.capacitance === undefined
      ? []
      : [
          measured('Capacitance while blocking', 'F', [null, d.capacitance, null], {
            symbol: 'C_J',
            at: 'V_R = 4 V, 1 MHz',
          }),
        ]),
    ...(d.recovery ? [d.recovery] : []),
    ...d.heat,
  ],
  lessons: d.lessons,
  test: `${DIODE_TEST} ${d.test}`,
  sources: d.sources,
});

const toAir = (value: number, at?: string) =>
  measured('Warming, chip to air', '°C/W', [null, value, null], {
    symbol: 'R_θJA',
    ...(at && { at }),
    meaning: 'The legs carry the heat away. Short legs on a wide copper area keep it cooler.',
  });

const recovery = (max: number, meaning: string): Characteristic =>
  measured('Time to block after conducting', 's', [null, null, max], {
    symbol: 't_rr',
    at: 'I_F = 0.5 A, I_R = 1 A',
    meaning,
  });

const FAST =
  'For this long, current runs backwards through it each time the voltage reverses. A 1N4007 takes many times longer.';

const DO41 = {
  packageName: 'DO-41',
  body: { body: 'plastic', length: 5.2, diameter: 2.7, lead: 0.8 },
  fit: 'Legs 0.7 to 0.9 mm thick. They fit into a breadboard, just.',
} as const;

const PEAK_NOTE =
  'A 12 V transformer peaks at 12 × 1.41 = 17 V. The bridge takes two forward voltages, so about 15.5 V remain at the capacitor.';

export const diodes: DataSheet[] = [
  {
    id: '1N4148',
    aliases: ['1N914', '4148', 'signal diode'],
    kind: 'Fast signal diode',
    category: 'semiconductor',
    part: { type: 'diode', preset: '1N4148' },
    lead: 'The small glass diode for signals: it switches in nanoseconds. Used in logic, for clipping in distortion pedals, and across relay coils of small relays.',
    drawing: { kind: 'axial', body: 'glass', length: 3.9, diameter: 1.7, lead: 0.5 },
    packageName: 'DO-35',
    fit: 'Thin legs that fit into any breadboard. Bend them at least 2 mm away from the glass, or it cracks.',
    pins: DIODE_PINS,
    orientation: 'The black band marks the cathode, the end where the current comes out.',
    ratings: [
      limit('Reverse voltage, repeated peaks', 'V', 100, { symbol: 'V_RRM' }),
      limit('Reverse voltage, continuous', 'V', 75, {
        symbol: 'V_R',
        probe: across('cathode', 'anode'),
        meaning: 'Enough for all circuits on batteries, and useless on the mains.',
      }),
      limit('Forward current, continuous', 'A', 0.3, {
        symbol: 'I_F',
        probe: { into: 'anode' },
        meaning: 'Only with cool legs. The average of a rectified current must stay below 150 mA.',
      }),
      limit('Forward current, repeated peaks', 'A', 0.5, { symbol: 'I_FRM' }),
      limit('Forward current, a single surge', 'A', 2, { symbol: 'I_FSM', at: '1 µs' }),
      limit('Power', 'W', 0.5, {
        symbol: 'P_tot',
        at: 'Legs held at 25 °C, 4 mm from the body',
        probe: { reading: 'power' },
      }),
      limit('Junction temperature', '°C', 175, { symbol: 'T_J', probe: temperature }),
    ],
    characteristics: [
      measured('Forward voltage', 'V', [null, null, 1], {
        symbol: 'V_F',
        at: 'I_F = 10 mA',
        check: { measure: 'forward', current: 0.01 },
        meaning:
          'A promise for the worst one. Most show about 0.72 V at 10 mA and 0.6 V at 1 mA. The famous 0.7 V is only a rule of thumb: see the curve.',
      }),
      measured('Leakage when it blocks', 'A', [null, null, 25e-9], {
        symbol: 'I_R',
        at: 'V_R = 20 V',
      }),
      measured('Leakage when it blocks', 'A', [null, null, 50e-6], {
        symbol: 'I_R',
        at: 'V_R = 20 V, 150 °C',
        meaning: 'Two thousand times more than when cold. Heat makes every diode leak.',
      }),
      measured('Leakage when it blocks', 'A', [null, null, 5e-6], {
        symbol: 'I_R',
        at: 'V_R = 75 V',
      }),
      measured('Capacitance at 0 V', 'F', [null, null, 4e-12], {
        symbol: 'C_D',
        meaning: 'Small enough not to matter in audio.',
      }),
      measured('Time to block after conducting', 's', [null, null, 4e-9], {
        symbol: 't_rr',
        at: 'I_F = 10 mA, V_R = 6 V, R_L = 100 Ω',
        meaning: 'About a thousand times faster than a 1N4007.',
      }),
      measured('Warming, chip to air', '°C/W', [null, null, 350], {
        symbol: 'R_θJA',
        at: 'Legs 8 mm long',
      }),
    ],
    lessons: [
      {
        title: 'Clipping a guitar signal',
        text: 'Two of them side by side, pointing opposite ways, from the signal to ground: neither half can rise above about 0.6 V. With 2.2 kΩ to 10 kΩ in front, that is the heart of many distortion pedals. Because the curve bends gently, small signals pass and large ones are rounded off.',
      },
      {
        title: 'Not for power',
        text: 'It looks tempting for a small power supply, but charging a capacitor needs peaks far above the average current. Take a 1N4007 for that.',
      },
    ],
    test: `${DIODE_TEST} A 1N4148 shows about 0.6 V, a Zener diode in the same glass body 0.7 to 0.75 V. The other way round it shows nothing.`,
    sources: [
      vishay(
        '1N4148 Small Signal Fast Switching Diode',
        'Rev. 1.6, 7 November 2024',
        '81857/1n4148.pdf',
      ),
    ],
  },
  rectifier({
    id: '1N4007',
    type: 'diode',
    aliases: ['1N4001', '1N4004', 'rectifier'],
    kind: 'Rectifier diode, 1 A',
    lead: 'The standard diode for power supplies and for protecting circuits against coils and swapped polarity. Slow, but nearly indestructible.',
    ...DO41,
    vrrm: 1000,
    current: 1,
    currentAt: 'Air at 75 °C, legs 9.5 mm long',
    surge: 30,
    tj: 150,
    vf: [[1, [null, null, 1.1]]],
    leakage: [5e-6, 50e-6, '125 °C'],
    capacitance: 15e-12,
    heat: [
      toAir(50),
      measured('Warming, chip to legs', '°C/W', [null, 25, null], { symbol: 'R_θJL' }),
    ],
    variants: [
      {
        what: 'The last digit is the voltage: 1N4001 50 V, 4002 100 V, 4003 200 V, 4004 400 V, 4005 600 V, 4006 800 V, 4007 1000 V. A 1N4007 can replace all of them.',
      },
    ],
    lessons: [
      { title: 'Rectifying', text: PEAK_NOTE },
      {
        title: 'Too slow for switching supplies',
        text: 'Vishay does not even state how long it needs to block again, and it is typically a few microseconds. On the 50 or 60 Hz of the mains nobody notices. At 50 kHz it would spend much of the time conducting backwards and overheat. Use an FR107 or, at low voltages, a 1N5819 there.',
      },
      {
        title: 'Across a coil',
        text: 'Put it across a relay or motor with the band at the positive side. It does nothing until the current is switched off, and then lets it die down in a circle. The coil’s current must stay below 1 A.',
      },
    ],
    test: 'Expect about 0.55 to 0.6 V, and nothing the other way round.',
    sources: [
      vishay(
        '1N4001 thru 1N4007 General Purpose Plastic Rectifier',
        '29 April 2020, document 88503',
        '88503/1n4001.pdf',
      ),
    ],
  }),
  rectifier({
    id: '1N5399',
    type: 'diode',
    aliases: ['1N5391'],
    kind: 'Rectifier diode, 1.5 A',
    lead: 'The slightly stronger sibling of the 1N4007.',
    ...DO41,
    vrrm: 1000,
    current: 1.5,
    currentAt: 'Legs at 70 °C',
    surge: 50,
    tj: 150,
    vf: [[1.5, [null, null, 1.4]]],
    vfAt: 'air at 70 °C',
    leakage: [5e-6, 300e-6, '150 °C'],
    capacitance: 15e-12,
    recovery: measured('Time to block after conducting', 's', [null, 2e-6, null], {
      symbol: 't_rr',
      at: 'I_F = 0.5 A, I_R = 1 A',
      meaning: 'Slow, and only good for mains frequency.',
    }),
    heat: [
      toAir(55),
      measured('Warming, chip to legs', '°C/W', [null, 25, null], { symbol: 'R_θJL' }),
    ],
    variants: [
      {
        what: 'Vishay makes it in the DO-41 body of a 1N4007. Others use the larger DO-15, 3.6 mm thick.',
      },
    ],
    lessons: [
      {
        title: 'When to take it',
        text: `For supplies of around 1 A that would run a 1N4007 at its limit. ${PEAK_NOTE}`,
      },
    ],
    test: 'Expect about 0.55 V.',
    sources: [
      vishay(
        '1N5391 thru 1N5399 General Purpose Plastic Rectifier',
        '1 July 2020, document 88514',
        '88514/1n5391.pdf',
      ),
    ],
  }),
  rectifier({
    id: '1N5408',
    type: 'diode',
    aliases: ['1N5400', '1N5404'],
    kind: 'Rectifier diode, 3 A',
    lead: 'The thick black diode for power supplies of amplifiers and chargers, up to 3 A.',
    packageName: 'DO-201AD',
    body: { body: 'plastic', length: 9.5, diameter: 5.3, lead: 1.3 },
    fit: 'Legs 1.3 mm thick. Do not force them into a breadboard: they ruin its contacts. Solder thin wires on, or use screw terminals.',
    vrrm: 1000,
    current: 3,
    currentAt: 'Legs at 105 °C',
    surge: 200,
    tj: 150,
    vf: [[3, [null, null, 1.2]]],
    leakage: [5e-6, 500e-6, '150 °C'],
    capacitance: 30e-12,
    heat: [toAir(20, 'On copper areas of 20 × 20 mm')],
    lessons: [
      {
        title: 'Heat in the bridge',
        text: 'At 3 A each diode of a bridge makes close to 1 V × 3 A × half the time = 1.5 W, and two of them are always hot. Keep the legs long enough to stand 5 mm above the board, so that air gets around them.',
      },
    ],
    test: 'Expect about 0.5 V, less than for a small diode, because 1 mA is so little for it.',
    sources: [
      vishay(
        '1N5400 thru 1N5408 General Purpose Plastic Rectifier',
        '19 December 2025, document 88516',
        '88516/1n5400.pdf',
      ),
    ],
  }),
  rectifier({
    id: 'FR107',
    type: 'diode',
    aliases: ['FR101', 'fast recovery'],
    kind: 'Fast rectifier diode, 1 A',
    lead: 'A 1N4007 that can also switch quickly, for switching power supplies at high voltage.',
    ...DO41,
    vrrm: 1000,
    current: 1,
    currentAt: 'Air at 75 °C',
    surge: 30,
    tj: 175,
    vf: [[1, [null, null, 1.3]]],
    leakage: [5e-6, 100e-6, '100 °C'],
    capacitance: 15e-12,
    recovery: recovery(500e-9, FAST),
    heat: [toAir(50)],
    variants: [
      { what: 'The FR106 for 800 V needs only 250 ns to block again. High voltage costs speed.' },
    ],
    lessons: [
      {
        title: 'Fast is relative',
        text: 'At 100 kHz a period lasts 10 µs, so 500 ns are 5 % of it: bearable. For 5 V or 12 V outputs a Schottky diode such as the 1N5819 is better in every way. The FR107 is for where the reverse voltage exceeds 40 V.',
      },
    ],
    test: 'It looks and measures like a 1N4007, about 0.55 V. Only the print tells them apart.',
    sources: [
      {
        maker: 'Diodes Incorporated',
        title: 'FR101 to FR107 1.0 A Fast Recovery Rectifier',
        edition: 'DS26001 Rev. 5-3',
        url: 'https://www.diodes.com/assets/Datasheets/ds26001.pdf',
      },
    ],
  }),
  rectifier({
    id: 'FR207',
    type: 'diode',
    aliases: ['FR201'],
    kind: 'Fast rectifier diode, 2 A',
    lead: 'Like the FR107, for twice the current.',
    packageName: 'DO-15',
    body: { body: 'plastic', length: 7.6, diameter: 3.6, lead: 0.8 },
    fit: 'Legs 0.8 mm thick. They fit into a breadboard, just.',
    vrrm: 1000,
    current: 2,
    currentAt: 'Air at 55 °C, legs 9.5 mm long',
    surge: 60,
    tj: 125,
    vf: [[2, [null, null, 1.3]]],
    leakage: [5e-6, 500e-6, '100 °C'],
    capacitance: 35e-12,
    recovery: recovery(500e-9, FAST),
    heat: [toAir(22, 'Legs 9.5 mm long, on a circuit board')],
    lessons: [
      {
        title: 'Where it belongs',
        text: 'On the high-voltage side of switching supplies, and across the primary of their transformer. For a 12 V output, use a 1N5822 instead: it wastes half as much.',
      },
    ],
    test: 'Expect about 0.5 V.',
    sources: [
      {
        maker: 'Juxing',
        title: 'FR201 thru FR207 Fast Recovery Rectifiers',
        edition: 'Version 03',
        url: 'https://datasheet.lcsc.com/datasheet/pdf/de52f57e2ea067863861a6e02e041248.pdf?productCode=C3011150',
      },
    ],
  }),
  rectifier({
    id: '1N5819',
    type: 'schottky',
    aliases: ['1N5817', 'schottky'],
    kind: 'Schottky diode, 1 A',
    lead: 'Loses only half the voltage of a silicon diode and switches at once. For up to 40 V.',
    ...DO41,
    vrrm: 40,
    more: [limit('Reverse voltage, one short peak', 'V', 48, { symbol: 'V_RSM' })],
    current: 1,
    currentAt: 'Legs at 90 °C',
    surge: 25,
    tj: 125,
    vf: [
      [1, [null, null, 0.6]],
      [3.1, [null, null, 0.9]],
    ],
    leakage: [1e-3, 10e-3, '100 °C'],
    capacitance: 110e-12,
    heat: [toAir(50)],
    variants: [
      {
        what: 'The lower numbers drop less voltage but block less, too: 1N5817 20 V, 1N5818 30 V.',
      },
    ],
    lessons: [
      {
        title: 'Against swapped polarity',
        text: 'In series with the supply it protects a battery-powered circuit, and costs only 0.3 V at 100 mA instead of 0.8 V.',
      },
      {
        title: 'The price is leakage',
        text: 'Up to 1 mA at 40 V, two hundred times that of a 1N4007, and ten times more when hot. With a hot diode at a high voltage, the leakage itself heats it further until it dies. Keep it cool and well below 40 V.',
      },
      {
        title: 'In a converter',
        text: 'A Schottky diode has no time to block again, because it stores no charge. That makes it the first choice behind the coil of any switching supply up to about 24 V.',
      },
    ],
    test: 'Expect only 0.15 to 0.25 V. That low value is how you recognize a Schottky diode.',
    sources: [
      vishay(
        '1N5817, 1N5818, 1N5819 Schottky Barrier Plastic Rectifier',
        '1 July 2020, document 88525',
        '88525/1n5817.pdf',
      ),
    ],
  }),
  rectifier({
    id: '1N5822',
    type: 'schottky',
    aliases: ['1N5820'],
    kind: 'Schottky diode, 3 A',
    lead: 'The large Schottky diode for converters and polarity protection up to 3 A and 40 V.',
    packageName: 'DO-201AD',
    body: { body: 'plastic', length: 9.5, diameter: 5.3, lead: 1.3 },
    fit: 'Legs 1.3 mm thick. Do not force them into a breadboard: they ruin its contacts.',
    vrrm: 40,
    current: 3,
    currentAt: 'Legs at 95 °C',
    surge: 80,
    tj: 125,
    vf: [
      [3, [null, null, 0.525]],
      [9.4, [null, null, 0.95]],
    ],
    leakage: [2e-3, 20e-3, '100 °C'],
    heat: [
      toAir(40),
      measured('Warming, chip to legs', '°C/W', [null, 10, null], { symbol: 'R_θJL' }),
    ],
    variants: [{ what: 'The lower numbers block less: 1N5820 20 V, 1N5821 30 V.' }],
    lessons: [
      {
        title: 'Compared with a 1N5408',
        text: 'At 3 A it turns 1.6 W into heat instead of 3.6 W. But it blocks 40 V instead of 1000 V, so behind a transformer it is only good for up to about 12 V AC.',
      },
    ],
    test: 'Expect 0.15 to 0.2 V.',
    sources: [
      vishay(
        '1N5820, 1N5821, 1N5822 Schottky Barrier Plastic Rectifier',
        '5 April 2019, document 88526',
        '88526/1n5820.pdf',
      ),
    ],
  }),
];
