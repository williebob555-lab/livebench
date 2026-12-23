import type { DataSheet } from '../types.ts';
import { limit, measured, power, temperature } from './shared.ts';

const EITHER_WAY = 'It has no direction. Either way round is the same.';

const twoEnds = (does = 'Either end.') => [
  { number: 1, name: 'End 1', terminal: 'a', does },
  { number: 2, name: 'End 2', terminal: 'b', does },
];

/** Inductance, resonance, resistance and current from Vishay's table. */
const INDUCTORS = [
  [1e-6, 140e6, 0.07, 1.07],
  [2.2e-6, 100e6, 0.19, 0.65],
  [10e-6, 46e6, 1.62, 0.22],
  [22e-6, 41e6, 0.96, 0.29],
  [47e-6, 27e6, 2.11, 0.195],
  [100e-6, 10e6, 3.12, 0.16],
  [220e-6, 7.5e6, 5, 0.125],
  [470e-6, 5.7e6, 9.5, 0.092],
  [1e-3, 3.8e6, 17.5, 0.07],
] as const;

const henries = (value: number) =>
  value >= 1e-3 ? `${value * 1e3} mH` : `${Number((value * 1e6).toPrecision(3))} µH`;

/** Voltage rating, highest short voltage and loss factor from Rubycon's table. */
const ELECTROLYTICS = [
  [6.3, 8, 0.22],
  [10, 13, 0.19],
  [16, 20, 0.16],
  [25, 32, 0.14],
  [35, 44, 0.12],
  [50, 63, 0.1],
] as const;

/** At 10 lux from and to, dark, gamma, rise and fall time. */
const PHOTORESISTORS = [
  ['GL5506', 2e3, 5e3, 0.2e6, null, 1],
  ['GL5516', 5e3, 10e3, 0.5e6, 0.5, 0],
  ['GL5528', 10e3, 20e3, 1e6, 0.6, 0],
  ['GL5537-1', 20e3, 30e3, 2e6, 0.6, 0],
  ['GL5537-2', 30e3, 50e3, 3e6, 0.7, 0],
  ['GL5539', 50e3, 100e3, 5e6, 0.8, 0],
  ['GL5549', 100e3, 200e3, 10e6, 0.9, 0],
] as const;

export const passive: DataSheet[] = [
  {
    id: 'Resistor',
    aliases: ['carbon film', 'metal film', 'color code', 'colour code', '0 ohm'],
    kind: 'Film resistor, ¼ W size',
    category: 'passive',
    part: { type: 'resistor' },
    lead: 'Lets through a current that is set by the voltage across it: volts divided by ohms. The heat it makes is what limits it.',
    drawing: {
      kind: 'axial',
      body: 'coated',
      length: 6.3,
      diameter: 2.3,
      lead: 0.6,
      hasBand: false,
    },
    packageName: 'Size 0207',
    fit: 'Body about 6.3 mm long, legs 0.6 mm thick. Bend them to 10.16 mm, four rows of a breadboard.',
    pins: twoEnds(),
    orientation: `${EITHER_WAY} Read the colors from the end where the bands are closer to the edge. The last band, gold or brown, stands apart.`,
    variants: [
      {
        what: 'Kits differ: a beige body with four bands is carbon film with 5 %, and a blue one with five bands metal film with 1 %. Small 0207 resistors are sold as ¼ W, and good ones, like Vishay’s here, take 0.4 W. If you do not know the maker, use ¼ W.',
      },
    ],
    ratings: [
      limit('Power, in air up to 70 °C', 'W', 0.4, {
        symbol: 'P_70',
        probe: power,
        meaning:
          'Volts times amperes. At this power it is far too hot to touch. Half of it is a good plan.',
      }),
      limit('Voltage', 'V', 250, {
        symbol: 'U_max',
        meaning: 'Only matters above about 150 kΩ. Below that, the power limit comes first.',
      }),
      limit('Temperature of the film', '°C', 155, { probe: temperature }),
    ],
    characteristics: [
      measured('Values made', 'Ω', [1, null, 10e6], {}),
      measured('Tolerance, gold band', '%', [-5, null, 5], {}),
      measured('Tolerance, brown band', '%', [-1, null, 1], {
        meaning:
          'Even a 1 % resistor of 1 kΩ may be anything from 990 Ω to 1010 Ω. Filters and dividers inherit that error.',
      }),
      measured('Drift with temperature', 'ppm/°C', [-250, null, 250], {
        meaning:
          'For the 5 % type. 50 °C warmer changes it by up to 1.25 %. The 1 % type drifts by up to 100 ppm/°C.',
      }),
      measured('Warming, body to air', '°C/W', [null, 200, null], {
        symbol: 'R_th',
        meaning: 'With 0.25 W it becomes 50 °C warmer than the air.',
      }),
      measured('Change after 1000 hours at full power', '%', [-2, null, 2], {}),
    ],
    lessons: [
      {
        title: 'Reading the bands',
        text: 'Black 0, brown 1, red 2, orange 3, yellow 4, green 5, blue 6, violet 7, grey 8, white 9. All bands but the last two are digits, the next is the number of zeros, and the last is the tolerance: brown 1 %, red 2 %, gold 5 %.\n\nYellow, violet, red, gold: 4 7 and two zeros, 4.7 kΩ with 5 %. Brown, black, black, brown, brown: 1 0 0 and one zero, 1 kΩ with 1 %. Red, orange and brown are easy to mix up, so measure when in doubt.',
      },
      {
        title: 'How much power?',
        text: 'Voltage times voltage divided by resistance. 12 V across 1 kΩ: 144 / 1000 = 0.14 W, fine. 12 V across 220 Ω: 0.65 W, too much. Two of 470 Ω side by side share the heat.',
      },
      {
        title: 'They hiss',
        text: 'Every resistor makes noise, more with a higher value: 1 kΩ gives 4 nV and 100 kΩ gives 40 nV for each √Hz. In the first stage of a microphone preamplifier that is audible. Keep the values there low.',
      },
      {
        title: 'The 0 Ω resistor',
        text: 'A wire bridge in the shape of a resistor, with one black band. Machines can place it, and you can use it to cross a track. It is not exactly zero, but some 10 mΩ.',
      },
    ],
    test: 'Take it out of the circuit, or at least one leg, and measure the resistance. Do not touch both tips with your fingers above 100 kΩ, because your body is in parallel. A burnt one usually measures as open.',
    sources: [
      {
        maker: 'Vishay',
        title: 'SFR16S, SFR25, SFR25H Standard Metal Film Leaded Resistors',
        edition: '11 February 2025, document 28722',
        url: 'https://www.vishay.com/docs/28722/sfr25.pdf',
      },
    ],
  },
  {
    id: 'Ceramic capacitor',
    aliases: ['disc capacitor', '104', 'X7R', 'C0G', 'NP0', 'decoupling'],
    marking: '104',
    kind: 'Capacitor for 10 pF to 1 µF',
    category: 'passive',
    part: { type: 'capacitor' },
    lead: 'Stores a little charge. Blocks DC and lets AC through, the better the higher the frequency. Next to every chip, a 100 nF one keeps the supply clean.',
    drawing: { kind: 'upright', body: 'disc', width: 5, height: 5, pitch: 5 },
    packageName: 'Two legs, 2.5 mm or 5 mm apart',
    fit: 'Goes straight into a breadboard. Keep the legs short if it is there for high frequencies.',
    pins: twoEnds(),
    orientation: EITHER_WAY,
    ratings: [
      limit('Voltage', 'V', 50, {
        symbol: 'U_R',
        meaning:
          'The usual value for the small yellow or blue ones. Vishay makes this series for 50, 100, 200 and 500 V. Without a print, assume 50 V.',
      }),
    ],
    characteristics: [
      measured('Values, C0G type', 'F', [10e-12, null, 10e-9], {
        meaning:
          'C0G (also NP0) is the precise kind: it does not change with voltage, temperature or age. Take it for filters and oscillators.',
      }),
      measured('Values, X7R type', 'F', [100e-12, null, 1e-6], {
        meaning:
          'X7R holds much more in the same size, but loses some of it with temperature, with age and when there is DC across it. For supplies and coupling.',
      }),
      measured('Change from −55 to 125 °C, X7R', '%', [-15, null, 15], {}),
      measured('Loss factor, C0G', '%', [null, null, 0.1], { symbol: 'DF', at: '1 kHz or 1 MHz' }),
      measured('Loss factor, X7R', '%', [null, null, 2.5], { symbol: 'DF', at: '1 kHz' }),
      measured('Insulation', 'Ω', [100e9, null, null], {
        symbol: 'R_ins',
        meaning:
          'It hardly leaks. For large values, 1000 s divided by the capacitance counts: 1 GΩ at 1 µF.',
      }),
    ],
    lessons: [
      {
        title: 'Reading the number',
        text: 'Two digits and the number of zeros, in picofarads. 104 is 10 and four zeros: 100 000 pF = 100 nF. 103 is 10 nF, 102 is 1 nF, 473 is 47 nF. 22 without a third digit is 22 pF. A letter behind it is the tolerance: J 5 %, K 10 %, M 20 %, and Z means that it may be 20 % too small or 80 % too large.',
      },
      {
        title: 'Next to a chip',
        text: 'When a chip switches, it wants current within nanoseconds. A wire of 10 cm is too slow for that, and the supply voltage dips. A 100 nF capacitor right at the supply pins delivers it from close by. Without it, logic chips count wrong and amplifiers oscillate.',
      },
      {
        title: 'In audio',
        text: 'With a resistor it sets a corner frequency: 1 / (6.28 × R × C). 100 nF and 10 kΩ pass everything above 160 Hz. In the signal path, X7R types add a little distortion and even pick up knocks on the board like a microphone. Use C0G for small values and film capacitors for larger ones.',
      },
    ],
    test: 'The LCR-T4 shows the capacitance from about 25 pF. A multimeter in resistance mode should show no connection at all. If it does, the capacitor has a crack.',
    sources: [
      {
        maker: 'Vishay',
        title: 'K Series Radial Leaded Multilayer Ceramic Capacitors',
        edition: '11 December 2026, document 45171',
        url: 'https://www.vishay.com/docs/45171/kseries.pdf',
      },
    ],
  },
  {
    id: 'Electrolytic capacitor',
    aliases: ['elko', 'electrolytic', 'aluminum', 'aluminium'],
    marking: '100 µF',
    kind: 'Capacitor for 1 µF to 1000 µF, with a polarity',
    category: 'passive',
    part: { type: 'electrolytic-capacitor' },
    lead: 'Holds a lot of charge in a small can. Smooths supplies and passes audio down to the lowest notes. It has a plus and a minus, and connected the wrong way it can burst.',
    drawing: { kind: 'upright', body: 'can', width: 6.3, height: 11, pitch: 2.5 },
    packageName: 'Round can, two legs',
    fit: 'Legs 2 mm to 5 mm apart, depending on the size. Bend them to a step of 2.54 mm.',
    pins: [
      {
        number: 1,
        name: 'Minus',
        terminal: 'minus',
        does: 'On the side with the light stripe. The short leg.',
      },
      {
        number: 2,
        name: 'Plus',
        terminal: 'plus',
        does: 'The long leg. Must never be below the minus.',
      },
    ],
    orientation: 'The stripe with the minus signs marks the negative leg.',
    ratings: ELECTROLYTICS.map(([volts, surge], index) =>
      limit(`Short peaks, for a ${volts} V type`, 'V', surge, {
        symbol: 'V_S',
        ...(index === 0 && {
          meaning:
            'For at most 30 seconds. All the time, not more than the voltage that is printed on the can. Choose one for 1.5 times your supply: 16 V or 25 V on a 12 V rail.',
        }),
      }),
    ),
    characteristics: [
      measured('Tolerance', '%', [-20, null, 20], { at: '120 Hz, 20 °C' }),
      ...ELECTROLYTICS.map(([volts, , loss], index) =>
        measured('Loss factor', '', [null, null, loss], {
          symbol: 'tan δ',
          at: `${volts} V type, 120 Hz`,
          ...(index === 0 && {
            meaning:
              'Its inner resistance is this divided by 6.28 × frequency × capacitance. A 100 µF type for 25 V: 0.14 / (754 × 100 µF) = 1.9 Ω at most.',
          }),
        }),
      ),
      measured('Leakage of 100 µF at 25 V', 'A', [null, null, 25e-6], {
        symbol: 'I_L',
        at: 'After 2 minutes',
        meaning:
          'The rule is 0.01 × capacitance × voltage, but at least 3 µA. That is why they are bad at holding a voltage for hours.',
      }),
      measured('Temperature', '°C', [-40, null, 105], {}),
      measured('Life at 105 °C', 'h', [4000, null, 10000], {
        meaning:
          'The smallest cans have the shortest life. It doubles with every 10 °C less: at 65 °C it is sixteen times longer. In old equipment these are the first parts to replace.',
      }),
    ],
    lessons: [
      {
        title: 'Smoothing a supply',
        text: 'Behind a bridge, the capacitor feeds the circuit between the peaks, which come every 8.3 ms on 60 Hz mains. The voltage falls by current × time / capacitance: 0.5 A × 8.3 ms / 2200 µF = 1.9 V. That ripple is the hum you hear in a cheap amplifier.',
      },
      {
        title: 'The wrong way round',
        text: 'The insulation is a layer of oxide, thinner than a wavelength of light, that the voltage itself keeps up. Reversed, it dissolves, the current rises, the liquid boils, and the lid opens along its cross. More than about 1 V the wrong way is too much. Wear glasses when you power something up for the first time.',
      },
      {
        title: 'Large and small together',
        text: 'Above some 100 kHz an electrolytic capacitor is only a resistor of about an ohm. A 100 nF ceramic one in parallel takes over there. You see this pair in nearly every circuit.',
      },
    ],
    test: 'Discharge it first, with a 1 kΩ resistor across the legs. The LCR-T4 shows the capacitance and the inner resistance (ESR). For a new 100 µF type, below 1 Ω is normal. A bulging lid, or a much higher value, means the end of its life.',
    sources: [
      {
        maker: 'Rubycon',
        title: 'YXJ Series Miniature Aluminum Electrolytic Capacitors',
        edition: '3 December 2012',
        url: 'https://datasheet.lcsc.com/datasheet/pdf/c5f15b91e732ec6f07f35b8c46beabb8.pdf?productCode=C88743',
      },
    ],
  },
  {
    id: 'Inductor',
    aliases: ['choke', 'coil', 'axial inductor'],
    kind: 'Coil on a ferrite core, 1 µH to 1 mH',
    category: 'passive',
    part: { type: 'inductor' },
    lead: 'The opposite of a capacitor: lets DC through and resists every change of the current. Looks like a fat resistor, often green.',
    drawing: {
      kind: 'axial',
      body: 'coated',
      length: 10.4,
      diameter: 4.1,
      lead: 0.65,
      hasBand: false,
    },
    packageName: 'Axial, about 10 × 4 mm',
    fit: 'Bend the legs to 15 mm, six rows of a breadboard. Kits often contain a smaller size with less current.',
    pins: twoEnds(),
    orientation: EITHER_WAY,
    variants: [
      {
        what: 'Smaller coils of the same value have thinner wire: more resistance and less current. If yours are the size of a ¼ W resistor, plan with about a third of the currents given here.',
      },
    ],
    ratings: INDUCTORS.map(([value, , , amps], index) =>
      limit(`Current, ${henries(value)}`, 'A', amps, {
        ...(index === 0 && {
          meaning:
            'Beyond it the wire gets too hot and the core is full: the inductance collapses and the current shoots up. Below 200 mA for nearly all of them, so these are for signals and filters, not for power converters.',
        }),
      }),
    ),
    characteristics: [
      measured('Tolerance', '%', [-10, null, 10], {}),
      ...INDUCTORS.map(([value, , ohms], index) =>
        measured('Resistance of the wire', 'Ω', [null, null, ohms], {
          symbol: 'DCR',
          at: henries(value),
          ...(index === 0 && {
            meaning: 'It is in series with the coil and wastes voltage on DC.',
          }),
        }),
      ),
      ...INDUCTORS.map(([value, hertz], index) =>
        measured('Highest useful frequency', 'Hz', [hertz, null, null], {
          symbol: 'SRF',
          at: henries(value),
          ...(index === 0 && {
            meaning:
              'The windings also form a small capacitor. At this frequency the two are in resonance, and above it the coil behaves like a capacitor. Stay below a tenth of it.',
          }),
        }),
      ),
    ],
    lessons: [
      {
        title: 'Reading the bands',
        text: 'The same code as on resistors, but in microhenries: brown, black, brown is 10 and one zero, 100 µH. Gold as a middle band is a decimal point: red, gold, red is 2.2 µH. Compare with a resistor of the same colors: a coil measures only a few ohms.',
      },
      {
        title: 'A filter for a noisy supply',
        text: '100 µH followed by 100 µF passes DC and stops everything above about 1.6 kHz, such as the whistle of a USB charger. The coil costs 3 Ω × the current: 0.15 V at 50 mA.',
      },
      {
        title: 'It does not let go',
        text: 'When the current is interrupted, the coil makes whatever voltage it needs to keep it flowing, often hundreds of volts. Give the current another way, usually a diode.',
      },
    ],
    test: 'The LCR-T4 shows inductances from about 10 µH, together with the resistance. Between turns that touch each other, the value is far too low while the resistance still looks right.',
    sources: [
      {
        maker: 'Vishay Dale',
        title: 'IMS-5 Molded, Shielded Inductors',
        edition: '7 February 2017, document 34048',
        url: 'https://static6.arrow.com/aropdfconversion/fb203fb8755a080e89732d129060fb1e4f2e5bcb/ims-5_series.pdf',
      },
    ],
  },
  {
    id: 'Photoresistor',
    aliases: ['LDR', 'GL5506', 'GL5516', 'GL5528', 'GL5537', 'GL5539', 'GL5549', 'light sensor'],
    marking: 'LDR',
    kind: 'Light-dependent resistor, GL55 series',
    category: 'passive',
    part: { type: 'photoresistor' },
    lead: 'A resistor whose value falls when light falls on it, from megaohms in the dark to a few hundred ohms in the sun. Slow, like the eye, and most sensitive to green light.',
    drawing: { kind: 'upright', body: 'photoresistor', width: 5.1, height: 4.3, pitch: 3.4 },
    packageName: '5 mm round, two legs',
    fit: 'Legs 3.4 mm apart and thin. They bend to 2.54 mm.',
    pins: twoEnds(),
    orientation: `${EITHER_WAY} The side with the wavy track looks at the light.`,
    variants: [
      {
        what: 'The type is not printed on the part, and the ranges overlap, so sort them by measuring in the dark. For the GL5506 the sellers disagree a little: 2 to 5 kΩ or 2 to 6 kΩ at 10 lux.',
        source: 1,
      },
    ],
    ratings: [
      limit('Voltage', 'V', 150, { symbol: 'V_max', at: 'In the dark' }),
      limit('Power', 'W', 0.1, {
        symbol: 'P_max',
        probe: power,
        meaning:
          '90 mW for the GL5516. In bright light the resistance is low, so think of that case: 12 V across 1 kΩ is already 144 mW.',
      }),
      limit('Temperature of the surroundings', '°C', 70, { min: -30 }),
    ],
    characteristics: [
      ...PHOTORESISTORS.map(([id, from, to, , , source], index) =>
        measured('Resistance at 10 lux', 'Ω', [from, null, to], {
          at: id,
          source,
          ...(index === 0 && {
            meaning:
              '10 lux is a dim room in the evening. An office has 300 to 500, the shade outdoors 10 000, and full sun 100 000.',
          }),
        }),
      ),
      ...PHOTORESISTORS.map(([id, , , dark, , source], index) =>
        measured('Resistance in the dark', 'Ω', [dark, null, null], {
          at: id,
          source,
          ...(index === 0 && {
            meaning: 'Ten seconds after the light went out. It keeps rising for minutes.',
          }),
        }),
      ),
      ...PHOTORESISTORS.flatMap(([id, , , , gamma, source]) =>
        gamma === null
          ? []
          : measured('How strongly it reacts', '', [null, gamma, null], {
              symbol: 'γ',
              at: id,
              source,
              ...(id === 'GL5516' && {
                meaning:
                  'With ten times the light the resistance falls by the factor 10 to the power of γ: 3.2 times at 0.5, and 7.9 times at 0.9.',
              }),
            }),
      ),
      measured('Time to react to light', 's', [null, 30e-3, null], { at: 'GL5516, 10 lux' }),
      measured('Time to react to darkness', 's', [null, 30e-3, null], {
        at: 'GL5516, 10 lux',
        meaning:
          'It cannot follow music or a remote control, but it can follow a hand. In dim light it is much slower.',
      }),
      measured('Color it sees best', 'nm', [null, 540, null], { meaning: 'Green, like the eye.' }),
    ],
    lessons: [
      {
        title: 'Turning light into a voltage',
        text: 'Put it in series with a fixed resistor across the supply, and take the voltage in the middle. Choose the resistor equal to its value at the brightness that matters: for a GL5528 that should react in the evening, 15 kΩ. An LM393 compares that voltage with one from a potentiometer, and switches a lamp.',
      },
      {
        title: 'In effect pedals',
        text: 'An LED and a photoresistor in a piece of dark tube form a resistor controlled by voltage. The slowness is welcome there: it gives the tremolo of old amplifiers and the gentle action of optical compressors.',
      },
    ],
    test: 'Measure the resistance, cover it with your hand, and watch it climb tenfold. For the dark value, wrap it in black tape and wait for ten seconds.',
    sources: [
      {
        maker: 'Senba',
        title: 'GL55 Series Photoresistor',
        edition: 'As republished by Digilent',
        url: 'https://digilent.com/reference/_media/ni:photoresistor_ds.pdf',
      },
      {
        maker: 'PCBoard.ca',
        title: 'Light Dependent Resistors, with a table of the GL5506',
        edition: 'Web page, December 2026',
        url: 'https://www.pcboard.ca/ldr-light-dependent-resistor',
      },
    ],
  },
  {
    id: 'Quartz crystal',
    aliases: ['crystal', 'HC-49', '16 MHz', '8 MHz', '12 MHz', 'resonator', 'oscillator'],
    marking: '16.000',
    kind: 'Crystal, 3.2 MHz to 48 MHz',
    category: 'passive',
    part: { type: 'crystal' },
    lead: 'A slice of quartz that rings at one exact frequency when a voltage pushes it. The clock of nearly every digital device.',
    drawing: { kind: 'upright', body: 'crystal', width: 11, height: 3.5, pitch: 4.88 },
    packageName: 'HC-49S, a low metal can',
    fit: 'Legs 4.88 mm apart, two rows of a breadboard.',
    pins: twoEnds(),
    orientation: `${EITHER_WAY} The can is connected to neither leg.`,
    ratings: [
      limit('Power in the crystal', 'W', 1e-3, {
        symbol: 'P_drive',
        meaning:
          'More makes it drift, and much more cracks the quartz. With 5 V logic, a resistor of some hundred ohms between the output and the crystal keeps it low.',
      }),
    ],
    characteristics: [
      measured('Accuracy at 25 °C', 'ppm', [-30, null, 30], {
        meaning:
          '30 ppm are 30 millionths: 480 Hz at 16 MHz, or 2.6 seconds a day. An RC oscillator is a thousand times worse.',
      }),
      measured('Change from 0 to 70 °C', 'ppm', [-50, null, 50], {}),
      measured('Drift in the first year', 'ppm', [-5, null, 5], {}),
      measured('Load capacitance it is made for', 'F', [null, 18e-12, null], {
        symbol: 'C_L',
        meaning:
          'The frequency is only right with this. See below for choosing the two capacitors.',
      }),
      measured('Capacitance of its plates', 'F', [null, null, 7e-12], { symbol: 'C_0' }),
      measured('Resistance at resonance', 'Ω', [null, null, 150], {
        symbol: 'ESR',
        at: '4 to 5 MHz',
      }),
      measured('Resistance at resonance', 'Ω', [null, null, 80], {
        symbol: 'ESR',
        at: '7 to 9 MHz',
      }),
      measured('Resistance at resonance', 'Ω', [null, null, 40], {
        symbol: 'ESR',
        at: '13 to 20 MHz',
      }),
      measured('Resistance at resonance', 'Ω', [null, null, 30], {
        symbol: 'ESR',
        at: '20 to 36 MHz',
        meaning: 'The lower, the more easily it starts.',
      }),
      measured('Resistance at resonance', 'Ω', [null, null, 100], {
        symbol: 'ESR',
        at: '27 to 100 MHz, third overtone',
        meaning:
          'Above about 30 MHz the quartz would be too thin, so it swings at three times its basic frequency. A 48 MHz crystal in a simple circuit may start at 16 MHz instead.',
      }),
    ],
    lessons: [
      {
        title: 'A clock with an inverter',
        text: 'Connect the crystal between the input and the output of one inverter, with 1 MΩ in parallel, and a capacitor from each leg to ground. Together the two are in series, plus about 5 pF from the wiring: with 27 pF each it is 27 / 2 + 5 = 18.5 pF, right for this type. A second inverter makes a clean square wave.\n\nThe best inverter for this is one without buffers, a 74HCU04. The 74HC04 of the kit often works, but may start at a wrong frequency.',
      },
      {
        title: 'On a breadboard',
        text: 'It works up to about 16 MHz if the capacitors are close. Look at it with the probe on ×10: on ×1 the probe adds about 100 pF and stops the oscillation.',
      },
    ],
    test: 'A multimeter shows nothing at all, neither resistance nor voltage. The only real test is an oscillator. A crystal that has been dropped may be broken inside without any mark.',
    sources: [
      {
        maker: 'ILSI America',
        title: 'HC49US Resistance Weld Thru-Hole Crystal',
        edition: 'Rev. A, June 2009',
        url: 'https://www.mouser.com/datasheet/2/3/HC49US-3317777.pdf',
      },
    ],
  },
  {
    id: 'Watch crystal',
    aliases: ['32.768 kHz', 'RTC', 'tuning fork'],
    marking: '32.768',
    kind: 'Crystal, 32.768 kHz',
    category: 'passive',
    part: { type: 'crystal', preset: '32.768 kHz' },
    lead: 'A tiny tuning fork of quartz. Its 32 768 swings a second are 2 to the power of 15, so fifteen flip-flops in a row turn them into one tick per second.',
    drawing: { kind: 'upright', body: 'tube', width: 3.2, height: 8.3, pitch: 1.1 },
    packageName: 'Metal tube, 3 × 8 mm',
    fit: 'Two very thin legs, which break off easily. Bend them no closer than 2 mm to the tube.',
    pins: twoEnds(),
    orientation: EITHER_WAY,
    ratings: [
      limit('Power in the crystal', 'W', 1e-6, {
        symbol: 'P_drive',
        meaning:
          'A thousand times less than for a large crystal. Directly at the output of a 5 V logic chip it breaks. Put 330 kΩ in between.',
      }),
    ],
    characteristics: [
      measured('Accuracy at 25 °C', 'ppm', [-20, null, 20], {
        meaning: 'Up to 1.7 seconds a day.',
      }),
      measured('Change with temperature', 'ppm/°C²', [null, -0.034, null], {
        meaning:
          'It is fastest at 25 °C and slower on both sides. At 5 °C: 20 × 20 × 0.034 = 14 ppm, or 1.2 seconds a day. That is why a watch keeps better time on the wrist.',
      }),
      measured('Load capacitance it is made for', 'F', [null, 12.5e-12, null], { symbol: 'C_L' }),
      measured('Capacitance of its plates', 'F', [null, 1.6e-12, null], { symbol: 'C_0' }),
      measured('Moving capacitance', 'F', [null, 3.5e-15, null], {
        symbol: 'C_1',
        meaning: 'Not a real capacitor, but how the springiness of the quartz looks to a circuit.',
      }),
      measured('Quality', '', [null, 90000, null], {
        symbol: 'Q',
        meaning:
          'After a push it keeps ringing for tens of thousands of swings. It therefore also takes up to a second to start.',
      }),
      measured('Resistance at resonance', 'Ω', [null, 30e3, null], { symbol: 'ESR' }),
    ],
    lessons: [
      {
        title: 'One tick per second',
        text: 'Divide by 2 fifteen times. Two 74HC393 contain four counters with four stages each. The output QC of the last counter, the fifteenth stage, changes once per second with a period of exactly 1 s.',
      },
    ],
    test: 'Like all crystals it shows nothing on a multimeter. In an oscillator, check at the output of the inverter, never at the crystal itself: even a ×10 probe can stop it.',
    sources: [
      {
        maker: 'Abracon',
        title: 'AB38T Tuning Fork Crystal',
        edition: '29 June 2010',
        url: 'https://www.leocom.kr/datasheets/74465_AB38T.pdf',
      },
    ],
  },
];
