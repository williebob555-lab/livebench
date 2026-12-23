import type { DataSheet } from '../types.ts';
import { DIODE_PINS } from './diodes.ts';
import { limit, measured, power, temperature, vishay } from './shared.ts';

type Row = [
  id: string,
  voltage: number,
  min: number,
  max: number,
  /** Dynamic resistance at 5 mA, at most. */
  resistance: number,
  /** Leakage at a voltage below the Zener voltage. */
  leakage: number,
  leakageAt: number,
  /** Drift in percent per degree. */
  driftMin: number,
  driftMax: number,
];

/** Vishay's table for the types that are tested at 5 mA. */
const TABLE: Row[] = [
  ['BZX55C2V7', 2.7, 2.5, 2.9, 85, 10e-6, 1, -0.09, -0.06],
  ['BZX55C3V0', 3, 2.8, 3.2, 85, 4e-6, 1, -0.08, -0.05],
  ['BZX55C3V3', 3.3, 3.1, 3.5, 85, 2e-6, 1, -0.08, -0.05],
  ['BZX55C3V6', 3.6, 3.4, 3.8, 85, 2e-6, 1, -0.08, -0.05],
  ['BZX55C3V9', 3.9, 3.7, 4.1, 85, 2e-6, 1, -0.08, -0.05],
  ['BZX55C4V3', 4.3, 4, 4.6, 75, 1e-6, 1, -0.06, -0.03],
  ['BZX55C4V7', 4.7, 4.4, 5, 60, 0.5e-6, 1, -0.05, 0.02],
  ['BZX55C5V1', 5.1, 4.8, 5.4, 35, 0.1e-6, 1, -0.02, 0.02],
  ['BZX55C5V6', 5.6, 5.2, 6, 25, 0.1e-6, 1, -0.05, 0.05],
  ['BZX55C6V2', 6.2, 5.8, 6.6, 10, 0.1e-6, 2, 0.03, 0.06],
  ['BZX55C6V8', 6.8, 6.4, 7.2, 8, 0.1e-6, 3, 0.03, 0.07],
  ['BZX55C7V5', 7.5, 7, 7.9, 7, 0.1e-6, 5, 0.03, 0.07],
  ['BZX55C8V2', 8.2, 7.7, 8.7, 7, 0.1e-6, 6.2, 0.03, 0.08],
  ['BZX55C9V1', 9.1, 8.5, 9.6, 10, 0.1e-6, 6.8, 0.03, 0.09],
  ['BZX55C10', 10, 9.4, 10.6, 15, 0.1e-6, 7.5, 0.03, 0.1],
  ['BZX55C11', 11, 10.4, 11.6, 20, 0.1e-6, 8.2, 0.03, 0.11],
  ['BZX55C12', 12, 11.4, 12.7, 20, 0.1e-6, 9.1, 0.03, 0.11],
  ['BZX55C13', 13, 12.4, 14.1, 26, 0.1e-6, 10, 0.03, 0.11],
  ['BZX55C15', 15, 13.8, 15.6, 30, 0.1e-6, 11, 0.03, 0.11],
  ['BZX55C16', 16, 15.3, 17.1, 40, 0.1e-6, 12, 0.03, 0.11],
  ['BZX55C18', 18, 16.8, 19.1, 50, 0.1e-6, 13, 0.03, 0.11],
  ['BZX55C20', 20, 18.8, 21.2, 55, 0.1e-6, 15, 0.03, 0.11],
  ['BZX55C22', 22, 20.8, 23.3, 55, 0.1e-6, 16, 0.04, 0.12],
  ['BZX55C24', 24, 22.8, 25.6, 80, 0.1e-6, 18, 0.04, 0.12],
  ['BZX55C27', 27, 25.1, 28.9, 80, 0.1e-6, 20, 0.04, 0.12],
  ['BZX55C30', 30, 28, 32, 80, 0.1e-6, 22, 0.04, 0.12],
  ['BZX55C33', 33, 31, 35, 80, 0.1e-6, 24, 0.04, 0.12],
];

const SUPPLIES = [5, 9, 12, 15, 24, 30, 48];
const E12 = [10, 12, 15, 18, 22, 27, 33, 39, 47, 56, 68, 82];

/** The next larger resistor that is sold. */
function resistor(value: number): number {
  const ten = 10 ** Math.floor(Math.log10(value) - 1);
  return (E12.find((step) => step * ten >= value * 0.999) ?? 100) * ten;
}

const ohms = (value: number) => (value >= 1000 ? `${value / 1000} kΩ` : `${value} Ω`);

const CHARACTER = (voltage: number) =>
  voltage < 5
    ? 'Below 5 V these diodes are soft: the voltage changes a lot with the current, and it falls when they get warm. If you need an exact voltage, use a TL431.'
    : voltage <= 6.2
      ? 'Around 5 to 6 V two effects cancel each other, so the voltage hardly changes with temperature. These are the steadiest of the series.'
      : 'Above 6 V the voltage rises when the diode gets warmer. The steep curve holds the voltage well.';

function zener([id, voltage, min, max, resistance, leakage, leakageAt, ...drift]: Row): DataSheet {
  const largest = 0.5 / voltage;
  const supply = SUPPLIES.find((volts) => volts >= voltage + 2) ?? 48;
  const series = resistor((supply - voltage) / 0.01);
  const current = (supply - voltage) / series;
  const milliamps = (value: number) => `${Number((value * 1000).toPrecision(2))} mA`;
  return {
    id,
    aliases: [`Zener ${voltage} V`, id.replace('BZX55C', '').replace(/^(\d+)$/, '$1V')],
    kind: `Zener diode, ${voltage} V`,
    category: 'semiconductor',
    part: { type: 'zener', preset: id },
    lead: `Conducts backwards once ${voltage} V are across it, and so holds that voltage. For small reference voltages, and to protect inputs. ${CHARACTER(voltage)}`,
    drawing: { kind: 'axial', body: 'glass', length: 3.9, diameter: 1.7, lead: 0.5 },
    packageName: 'DO-35',
    fit: 'Thin legs that fit into any breadboard. It looks just like a 1N4148, so read the print with a magnifier.',
    pins: DIODE_PINS,
    orientation:
      'The band marks the cathode. As a Zener diode it is used backwards: the band goes to the positive side.',
    ratings: [
      limit('Power', 'W', 0.5, {
        symbol: 'P_tot',
        at: 'Legs held at 25 °C, 4 mm from the body',
        probe: power,
        meaning: 'Plan with half of it. Then the legs may be as warm as they like.',
      }),
      limit('Zener current', 'A', Number(largest.toPrecision(3)), {
        symbol: 'I_Z',
        probe: { into: 'cathode' },
        meaning: `The power limit in other words: 0.5 W / ${voltage} V.`,
      }),
      limit('Junction temperature', '°C', 175, { symbol: 'T_J', probe: temperature }),
    ],
    characteristics: [
      measured('Zener voltage', 'V', [min, voltage, max], {
        symbol: 'V_Z',
        at: 'I_Z = 5 mA',
        check: { measure: 'zener', current: 5e-3 },
        meaning: 'Only at 5 mA. With less current it is lower, with more it is higher.',
      }),
      measured('Dynamic resistance', 'Ω', [null, null, resistance], {
        symbol: 'Z_Z',
        at: 'I_Z = 5 mA, 1 kHz',
        meaning: `How soft it is. If the current rises by 1 mA, the voltage rises by up to ${resistance} mV.`,
      }),
      measured('Leakage below its voltage', 'A', [null, null, leakage], {
        symbol: 'I_R',
        at: `V_R = ${leakageAt} V`,
        check: { measure: 'leakage', voltage: leakageAt },
      }),
      measured('Drift with temperature', '%/°C', [drift[0], null, drift[1]], { symbol: 'TK_VZ' }),
      measured('Forward voltage', 'V', [null, null, 1.5], {
        symbol: 'V_F',
        at: 'I_F = 200 mA',
        check: { measure: 'forward', current: 0.2 },
        meaning: 'In the normal direction it is an ordinary silicon diode.',
      }),
      measured('Warming, chip to air', '°C/W', [null, null, 300], { symbol: 'R_θJA' }),
    ],
    lessons: [
      {
        title: 'The resistor in front of it',
        text: `A Zener diode always needs a resistor, which takes the rest of the voltage. From ${supply} V, for about 10 mA: (${supply} V − ${voltage} V) / 10 mA = ${Math.round((supply - voltage) / 0.01)} Ω, so use ${ohms(series)}. The diode then gets ${milliamps(current)} and ${Math.round(current * voltage * 1000)} mW.\n\nWhat your circuit draws is missing at the diode. If it takes more than about ${milliamps(current * 0.8)}, too little is left and the voltage drops.`,
      },
      {
        title: 'Protecting an input',
        text: `With 1 kΩ in front, band to the input and the other end on ground, it cuts off anything above about ${voltage} V, and anything below −0.7 V.`,
      },
    ],
    test: `A multimeter’s diode mode only shows its forward voltage of 0.7 to 0.75 V. To see the Zener voltage, connect it backwards to the Korad through 1 kΩ, turn the voltage up slowly to ${supply + 3 > 30 ? 'the largest value' : `${supply + 3} V`}, and watch where the voltage across the diode stops rising.${voltage > 24 ? ' For the types from 27 V, the 30 V of the supply are barely enough.' : ''}`,
    sources: [
      vishay(
        'BZX55 Series Small Signal Zener Diodes',
        'Rev. 2.0, 7 November 2024',
        '85604/bzx55.pdf',
      ),
    ],
  };
}

export const zeners: DataSheet[] = TABLE.map(zener);
