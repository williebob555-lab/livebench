import type { DataSheet, Pin } from '../types.ts';
import { DIP } from './amplifiers.ts';
import { across, limit, measured, power, temperature, ti } from './shared.ts';

/** Pins by number, each with its terminal in the simulation. */
const pins = (rows: [name: string, terminal: string, does: string][]): Pin[] =>
  rows.map(([name, terminal, does], index) => ({ number: index + 1, name, terminal, does }));

export const chips: DataSheet[] = [
  {
    id: 'NE555',
    aliases: ['555', 'NE555P', 'timer'],
    kind: 'Timer',
    category: 'integrated',
    part: { type: 'timer-555' },
    lead: 'Makes pulses, blinks and tones from two resistors and a capacitor. Its output is strong enough for a small loudspeaker or a relay.',
    ...DIP,
    packageName: 'DIP-8',
    pins: pins([
      ['GND', 'gnd', 'Ground.'],
      ['TRIG', 'trigger', 'Below a third of the supply, it switches the output on.'],
      ['OUT', 'out', 'Output. Gives and takes current.'],
      [
        'RESET',
        'reset',
        'Below about 0.7 V, everything stops and the output is low. To the supply if you do not need it.',
      ],
      [
        'CONT',
        'control',
        'Two thirds of the supply. 10 nF to ground keeps it quiet. A voltage here changes the timing.',
      ],
      ['THRES', 'threshold', 'Above two thirds of the supply, it switches the output off.'],
      ['DISCH', 'discharge', 'Joined with ground while the output is low. Empties the capacitor.'],
      ['V_CC', 'vcc', 'Supply. 100 µF and 100 nF to ground, close by.'],
    ]),
    ratings: [
      limit('Supply voltage', 'V', 18, {
        symbol: 'V_CC',
        probe: across('vcc', 'gnd'),
        meaning: 'The maker recommends 4.5 to 16 V. On 3.3 V, use a CMOS type such as the TLC555.',
      }),
      limit('Output current', 'A', 0.225, {
        symbol: 'I_O',
        probe: { into: 'out' },
        meaning: 'In either direction. Up to 200 mA is allowed all the time.',
      }),
      limit('Junction temperature', '°C', 150, { symbol: 'T_J', probe: temperature }),
    ],
    characteristics: [
      measured('Upper threshold', 'V', [2.4, 3.3, 4.2], { symbol: 'V_THRES', at: 'V_CC = 5 V' }),
      measured('Upper threshold', 'V', [8.8, 10, 11.2], {
        symbol: 'V_THRES',
        at: 'V_CC = 15 V',
        meaning:
          'Two thirds of the supply. Both thresholds move with the supply, and so the timing hardly depends on it.',
      }),
      measured('Lower threshold', 'V', [1.1, 1.67, 2.2], { symbol: 'V_TRIG', at: 'V_CC = 5 V' }),
      measured('Lower threshold', 'V', [4.5, 5, 5.6], { symbol: 'V_TRIG', at: 'V_CC = 15 V' }),
      measured('Current into the threshold input', 'A', [null, 30e-9, 250e-9], {
        symbol: 'I_THRES',
        meaning:
          'It limits how large the resistor can be. Above 10 MΩ the capacitor never gets full.',
      }),
      measured('Reset voltage', 'V', [0.3, 0.7, 1], { symbol: 'V_RESET' }),
      measured('Output voltage when low', 'V', [null, 0.15, 0.4], {
        symbol: 'V_OL',
        at: 'V_CC = 5 V, 8 mA',
      }),
      measured('Output voltage when low', 'V', [null, 0.4, 0.75], {
        symbol: 'V_OL',
        at: 'V_CC = 15 V, 50 mA',
      }),
      measured('Output voltage when low', 'V', [null, 2, 2.5], {
        symbol: 'V_OL',
        at: 'V_CC = 15 V, 100 mA',
      }),
      measured('Output voltage when high', 'V', [2.75, 3.3, null], {
        symbol: 'V_OH',
        at: 'V_CC = 5 V, 100 mA',
        meaning:
          'It stays 1.3 to 1.7 V below the supply. On 5 V, that is just enough for a 74HC input, which wants 3.5 V.',
      }),
      measured('Output voltage when high', 'V', [12.75, 13.3, null], {
        symbol: 'V_OH',
        at: 'V_CC = 15 V, 100 mA',
      }),
      measured('Supply current, output low', 'A', [null, 3e-3, 6e-3], {
        symbol: 'I_CC',
        at: 'V_CC = 5 V, no load',
        check: { measure: 'param', param: 'supply_current' },
        meaning:
          'Too much for a battery that has to last for months. A TLC555 takes a tenth of it.',
      }),
      measured('Supply current, output low', 'A', [null, 10e-3, 15e-3], {
        symbol: 'I_CC',
        at: 'V_CC = 15 V, no load',
      }),
      measured('Rise and fall time', 's', [null, 100e-9, 300e-9], { symbol: 't_r, t_f' }),
    ],
    lessons: [
      {
        title: 'Blinking and tones',
        text: 'R1 from the supply to DISCH, R2 from there to THRES and TRIG, which are joined, and C from there to ground. The frequency is 1.44 / ((R1 + 2 × R2) × C). With 1 kΩ, 68 kΩ and 10 µF it blinks about once a second. With 10 nF instead of 10 µF it is a tone of about 1 kHz.\n\nR1 must be at least 1 kΩ, because DISCH shorts its lower end to ground.',
      },
      {
        title: 'One pulse',
        text: 'R from the supply to THRES and DISCH, C from there to ground. When TRIG is pulled low for a moment, the output goes high for 1.1 × R × C: with 100 kΩ and 10 µF for 1.1 s. TRIG must be high again before the pulse ends.',
      },
      {
        title: 'It disturbs its neighbours',
        text: 'Each time the output changes, both of its transistors conduct for an instant, and the chip draws a spike of a few hundred milliamperes. Without capacitors at the supply, that resets counters and is audible in amplifiers.',
      },
    ],
    test: 'Build the blinker above with an LED and 470 Ω at the output. Faster test: look at the capacitor with the oscilloscope. The voltage has to swing between one third and two thirds of the supply.',
    sources: [ti('NA555, NE555, SA555, SE555 Precision Timers', 'SLFS022K, March 2026', 'ne555')],
  },
  {
    id: 'CD4047',
    aliases: ['CD4047B', '4047', 'HEF4047', 'multivibrator'],
    kind: 'Oscillator and pulse generator',
    category: 'integrated',
    part: { type: 'CD4047' },
    lead: 'An oscillator with two outputs that are always opposite, each on for exactly half the time. Popular in inverters, from 12 V to mains voltage.',
    ...DIP,
    packageName: 'DIP-14',
    pins: pins([
      ['C', 'c', 'The capacitor. Its other end goes to leg 3.'],
      ['R', 'r', 'The resistor. Its other end goes to leg 3.'],
      [
        'RC',
        'rc_common',
        'Where resistor and capacitor meet. Swings beyond both supplies, which is normal.',
      ],
      ['/ASTABLE', '/astable', 'Runs freely while low.'],
      ['ASTABLE', 'astable', 'Runs freely while high.'],
      ['−TRIGGER', 'trigger-', 'Starts one pulse when it falls.'],
      ['V_SS', 'gnd', 'Ground.'],
      ['+TRIGGER', 'trigger+', 'Starts one pulse when it rises.'],
      ['RESET', 'reset', 'High stops it, with Q low. To ground if you do not need it.'],
      ['Q', 'q', 'Output.'],
      ['/Q', '/q', 'The opposite of Q.'],
      [
        'RETRIGGER',
        'retrigger',
        'A rise during a pulse makes it longer. To ground if you do not need it.',
      ],
      ['OSC OUT', 'osc_out', 'The oscillator itself, twice as fast as Q.'],
      ['V_DD', 'vcc', 'Supply, 3 to 18 V.'],
    ]),
    ratings: [
      limit('Supply voltage', 'V', 20, {
        symbol: 'V_DD',
        probe: across('vcc', 'gnd'),
        meaning: 'The maker recommends 3 to 18 V.',
      }),
      limit('Current into any input', 'A', 0.01, {
        meaning: 'Only flows if the input is above the supply or below ground.',
      }),
      limit('Power', 'W', 0.5, { symbol: 'P_D', probe: power }),
    ],
    characteristics: [
      measured('Period of Q, divided by R × C', '', [null, 4.4, null], {
        symbol: 't_A',
        at: 'Running freely',
        meaning: 'With 100 kΩ and 47 nF: 4.4 × 4.7 ms = 20.7 ms, or 48 Hz.',
      }),
      measured('Period of OSC OUT, divided by R × C', '', [null, 2.2, null], {
        at: 'Running freely',
      }),
      measured('Length of one pulse, divided by R × C', '', [null, 2.48, null], { symbol: 't_M' }),
      measured('Output current, either direction', 'A', [0.51e-3, 1e-3, null], {
        symbol: 'I_OL, I_OH',
        at: 'V_DD = 5 V, 0.4 V away from the supply',
        meaning: 'Very weak. It cannot light an LED properly, and drives a MOSFET only slowly.',
      }),
      measured('Output current, either direction', 'A', [1.3e-3, 2.6e-3, null], {
        symbol: 'I_OL, I_OH',
        at: 'V_DD = 10 V, 0.5 V away from the supply',
      }),
      measured('Output current, either direction', 'A', [3.4e-3, 6.8e-3, null], {
        symbol: 'I_OL, I_OH',
        at: 'V_DD = 15 V, 1.5 V away from the supply',
      }),
      measured('Supply current at rest', 'A', [null, 0.02e-6, 1e-6], {
        symbol: 'I_DD',
        at: 'V_DD = 5 V',
        meaning: 'Practically nothing. This is the strength of the old CMOS chips.',
      }),
    ],
    lessons: [
      {
        title: 'Running freely',
        text: 'Legs 4, 5, 6 and 14 to the supply, legs 7, 8, 9 and 12 to ground. R between 2 and 3, C between 1 and 3. Q and /Q then alternate. The frequency comes from an oscillator that is divided by two, and that is why both halves are exactly equal, unlike with a 555.',
      },
      {
        title: 'One pulse',
        text: 'Legs 4 and 14 to the supply, legs 5, 6, 7, 9 and 12 to ground. A rise at leg 8 makes one pulse of 2.48 × R × C. The capacitor sees both polarities, so an electrolytic one must not be used here.',
      },
      {
        title: 'Inverters are dangerous',
        text: 'The well-known circuit with two MOSFETs and a transformer makes real mains voltage. Study it in the simulation. On the real bench, run it with a transformer and a load at low voltage only.',
      },
    ],
    test: 'Wire it to run freely with 100 kΩ and 1 µF (film or ceramic). Two LEDs, each with 2.2 kΩ, at Q and /Q must take turns about twice a second, and glow faintly.',
    sources: [
      ti(
        'CD4047B CMOS Low-Power Monostable/Astable Multivibrator',
        'SCHS044C, September 2003',
        'cd4047b',
      ),
    ],
  },
  {
    id: 'ULN2003',
    aliases: ['ULN2003A', 'ULN2003AN', 'darlington', 'stepper driver'],
    kind: 'Seven switches for relays and motors',
    category: 'integrated',
    part: { type: 'ULN2003' },
    lead: 'Seven strong switches to ground, controlled directly by logic chips, with the resistors and the diodes for coils already inside.',
    ...DIP,
    packageName: 'DIP-16',
    pins: pins([
      ...[1, 2, 3, 4, 5, 6, 7].map((n): [string, string, string] => [
        `${n}B`,
        `${n}b`,
        `Input of switch ${n}. High switches it on.`,
      ]),
      ['E', 'e', 'Ground of all switches. All the current comes out here.'],
      ['COM', 'com', 'To the positive side of the coils. Without it the diodes do not work.'],
      ...[7, 6, 5, 4, 3, 2, 1].map((n): [string, string, string] => [
        `${n}C`,
        `${n}c`,
        `Output of switch ${n}. Only pulls down.`,
      ]),
    ]),
    against: 'e',
    ratings: [
      limit('Voltage at an output', 'V', 50, { symbol: 'V_CE', probe: across('1c', 'e') }),
      limit('Input voltage', 'V', 30, { symbol: 'V_I', probe: across('1b', 'e') }),
      limit('Current of one output, peak', 'A', 0.5, {
        symbol: 'I_C',
        probe: { into: '1c' },
        meaning:
          'If all seven are on together, plan with about 100 mA each. The heat is shared by one small case.',
      }),
      limit('Current of all outputs together', 'A', 2.5, { probe: { into: 'e' } }),
      limit('Junction temperature', '°C', 150, { symbol: 'T_J', probe: temperature }),
    ],
    characteristics: [
      measured('Voltage left when on', 'V', [null, 0.9, 1.1], {
        symbol: 'V_CE(sat)',
        at: 'I_C = 100 mA, I_I = 250 µA',
        meaning:
          'High, because two transistors follow each other. A 5 V relay only gets 4 V, and should be a type that accepts that.',
      }),
      measured('Voltage left when on', 'V', [null, 1, 1.3], {
        symbol: 'V_CE(sat)',
        at: 'I_C = 200 mA, I_I = 350 µA',
      }),
      measured('Voltage left when on', 'V', [null, 1.2, 1.6], {
        symbol: 'V_CE(sat)',
        at: 'I_C = 350 mA, I_I = 500 µA',
      }),
      measured('Input voltage needed', 'V', [null, null, 2.4], {
        symbol: 'V_I(on)',
        at: 'I_C = 200 mA',
      }),
      measured('Input voltage needed', 'V', [null, null, 3], {
        symbol: 'V_I(on)',
        at: 'I_C = 300 mA',
        meaning: 'So 3.3 V logic can drive it, but only up to about 300 mA.',
      }),
      measured('Input current', 'A', [null, 0.93e-3, 1.35e-3], {
        symbol: 'I_I',
        at: 'V_I = 3.85 V',
        meaning: 'Every input has 2.7 kΩ inside. No resistor is needed in front.',
      }),
      measured('Leakage when off', 'A', [null, null, 50e-6], {
        symbol: 'I_CEX',
        at: 'V_CE = 50 V',
      }),
      measured('Voltage of the diodes', 'V', [null, 1.7, 2], { symbol: 'V_F', at: '350 mA' }),
      measured('Warming, chip to air', '°C/W', [null, null, 66.7], { symbol: 'R_θJA' }),
    ],
    lessons: [
      {
        title: 'A relay',
        text: 'Coil between 12 V and an output, COM to the same 12 V, leg 8 to ground, and the input straight to the logic chip. When the switch opens, the coil’s current flows through the diode inside back to the supply. If COM is left open, the coil makes a spike that kills the switch.',
      },
      {
        title: 'A stepper motor',
        text: 'The little 28BYJ-48 motor comes with exactly this chip. Four outputs pull its four coils down one after the other. A 74HC164 that passes one high bit around makes it turn.',
      },
    ],
    test: 'With leg 8 on ground, connect an LED with 1 kΩ from 5 V to output 1C. A wire from 5 V to input 1B must light it. Try all seven, since one may be dead while the others work.',
    sources: [
      ti(
        'ULN2002A, ULN2003A, ULN2004A Darlington Transistor Arrays',
        'SLRS027T, March 2025',
        'uln2003a',
      ),
    ],
  },
  {
    id: 'PC817',
    aliases: [
      'PC817A',
      'PC817B',
      'PC817C',
      'PC817D',
      'EL817',
      'LTV-817',
      'photocoupler',
      'optocoupler',
    ],
    kind: 'Optocoupler',
    category: 'integrated',
    part: { type: 'optocoupler', preset: 'PC817C' },
    lead: 'An infrared LED and a phototransistor facing each other in the dark. The signal crosses as light, so the two sides share no wire.',
    ...DIP,
    packageName: 'DIP-4',
    pins: pins([
      ['Anode', 'anode', 'Current into the LED. Through a resistor.'],
      ['Cathode', 'cathode', 'Current out of the LED.'],
      ['Emitter', 'emitter', 'Current leaves the transistor here.'],
      ['Collector', 'collector', 'Current enters the transistor here.'],
    ]),
    variants: [
      {
        what: 'The letter is the class of transfer ratio at 5 mA: A 80 to 160 %, B 130 to 260 %, C 200 to 400 %, D 300 to 600 %. Most kits contain C.',
      },
      {
        what: 'Sharp made earlier ones for only 35 V from collector to emitter instead of 80 V. If you do not know, stay below 35 V.',
        source: 1,
      },
    ],
    ratings: [
      limit('LED current', 'A', 0.05, { symbol: 'I_F', probe: { into: 'anode' } }),
      limit('LED current, short pulse', 'A', 1, {
        symbol: 'I_FM',
        at: '100 µs, a thousandth of the time',
      }),
      limit('LED voltage, reversed', 'V', 6, { symbol: 'V_R', probe: across('cathode', 'anode') }),
      limit('Collector to emitter voltage', 'V', 80, {
        symbol: 'V_CEO',
        probe: across('collector', 'emitter'),
      }),
      limit('Emitter to collector voltage', 'V', 6, {
        symbol: 'V_ECO',
        probe: across('emitter', 'collector'),
      }),
      limit('Collector current', 'A', 0.05, { symbol: 'I_C', probe: { into: 'collector' } }),
      limit('Power, both sides together', 'W', 0.2, { symbol: 'P_tot', probe: power }),
      limit('Voltage between the two sides', 'V', 5000, {
        symbol: 'V_iso',
        at: 'AC, for one minute',
        meaning:
          'A test, not a working voltage. On a breadboard the insulation is only as good as the distance between two rows.',
      }),
    ],
    characteristics: [
      measured('LED voltage', 'V', [null, 1.2, 1.4], { symbol: 'V_F', at: 'I_F = 20 mA' }),
      measured('Collector current', 'A', [2.5e-3, null, 30e-3], {
        symbol: 'I_C',
        at: 'I_F = 5 mA, V_CE = 5 V',
        meaning:
          'All classes together: between half and six times the LED current. Design with the lowest value of your class.',
      }),
      measured('Voltage left when on', 'V', [null, 0.1, 0.2], {
        symbol: 'V_CE(sat)',
        at: 'I_F = 20 mA, I_C = 1 mA',
      }),
      measured('Current in the dark', 'A', [null, null, 100e-9], {
        symbol: 'I_CEO',
        at: 'V_CE = 50 V',
      }),
      measured('Rise time', 's', [null, 4e-6, 18e-6], {
        symbol: 't_r',
        at: 'I_C = 2 mA, R_L = 100 Ω',
      }),
      measured('Fall time', 's', [null, 3e-6, 18e-6], {
        symbol: 't_f',
        at: 'I_C = 2 mA, R_L = 100 Ω',
        meaning:
          'With 10 kΩ instead of 100 Ω it is many times slower. Enough for buttons and mains sensing, not for fast data.',
      }),
      measured('Bandwidth', 'Hz', [null, 80e3, null], {
        symbol: 'f_C',
        at: 'I_C = 2 mA, R_L = 100 Ω',
      }),
      measured('Capacitance between the sides', 'F', [null, 0.6e-12, 1e-12], { symbol: 'C_f' }),
    ],
    lessons: [
      {
        title: 'From 12 V to 5 V logic',
        text: 'The LED through 2.2 kΩ to 12 V: (12 V − 1.2 V) / 2.2 kΩ = 4.9 mA. On the other side, emitter to ground and 4.7 kΩ from collector to 5 V, which needs only 1.1 mA. Even the weakest class A gives 3.9 mA, so it is fully on. The signal arrives upside down.',
      },
      {
        title: 'Against hum loops',
        text: 'If two devices share a ground through several wires, hum enters the audio. An optocoupler passes on a switching signal, such as that of a footswitch or MIDI, without joining the grounds. MIDI needs a faster type such as the 6N138, though.',
      },
      {
        title: 'It ages',
        text: 'The LED becomes weaker over the years: Sharp tells designers to expect half the light after five years of use. Plan with twice the current that is just enough.',
      },
    ],
    test: 'In diode mode, legs 1 and 2 show about 1.0 V. Then give the LED 5 mA from the Korad through 1 kΩ, and measure resistance from 4 (red) to 3 (black): it must fall from open to below a few kΩ.',
    sources: [
      {
        maker: 'Sharp',
        title: 'PC817XxNSZ1B Series Photocoupler',
        edition: 'OP18002EN, 15 January 2018',
        url: 'https://static.chipdip.ru/lib/040/DOC032040062.pdf',
      },
      {
        maker: 'Sharp',
        title: 'PC817X Series Photocoupler',
        edition: 'D2-A03101EN, 30 September 2003',
        url: 'https://mm.digikey.com/Volume0/opasdata/d220001/medias/docus/8886/PC817X.pdf',
      },
    ],
  },
  {
    id: 'UC3842',
    aliases: ['UC3842A', 'UC3842B', 'KA3842', 'pwm', 'switching controller'],
    kind: 'Controller for switching power supplies',
    category: 'integrated',
    part: { type: 'UC3842' },
    lead: 'Drives the MOSFET of a switching converter and limits its current in every single pulse. In thousands of chargers and monitors.',
    ...DIP,
    packageName: 'DIP-8',
    pins: pins([
      [
        'COMP',
        'comp',
        'Output of the error amplifier. A resistor and a capacitor from here to leg 2 keep the control loop calm.',
      ],
      ['V_FB', 'vfb', 'Feedback: the divided output voltage, held at 2.5 V.'],
      [
        'I_SENSE',
        'isense',
        'Voltage across the resistor in the source of the MOSFET. 1 V ends the pulse.',
      ],
      ['RT/CT', 'rt/ct', 'Resistor to V_REF and capacitor to ground. They set the frequency.'],
      ['GND', 'gnd', 'Ground.'],
      ['OUT', 'out', 'To the gate of the MOSFET, through about 10 to 22 Ω.'],
      ['V_CC', 'vcc', 'Supply. Starts at 16 V.'],
      ['V_REF', 'vref', '5 V out. 100 nF to ground.'],
    ]),
    variants: [
      {
        what: 'Four relatives with the same legs: the 3843 starts at 8.4 V and suits 12 V supplies. The 3844 (16 V) and 3845 (8.4 V) are on for at most half the time.',
      },
    ],
    ratings: [
      limit('Supply voltage', 'V', 30, {
        symbol: 'V_CC',
        probe: across('vcc', 'gnd'),
        meaning:
          'A Zener diode inside limits it to about 34 V if less than 30 mA flow. From a stronger source it burns out.',
      }),
      limit('Output current, peak', 'A', 1, { symbol: 'I_OUT', probe: { into: 'out' } }),
      limit('Voltage at V_FB and I_SENSE', 'V', 6.3, { min: -0.3, probe: across('vfb', 'gnd') }),
    ],
    characteristics: [
      measured('Reference voltage', 'V', [4.9, 5, 5.1], {
        symbol: 'V_REF',
        at: '1 mA',
        check: { measure: 'param', param: 'reference_voltage' },
      }),
      measured('Feedback voltage', 'V', [2.42, 2.5, 2.58], { symbol: 'V_FB' }),
      measured('Supply voltage to start', 'V', [14.5, 16, 17.5], {
        check: { measure: 'param', param: 'start_voltage' },
        meaning:
          'On a 12 V supply it never starts. This is the most common reason why a first circuit does nothing.',
      }),
      measured('Supply voltage where it stops', 'V', [8.5, 10, 11.5], {
        check: { measure: 'param', param: 'stop_voltage' },
        meaning:
          'The gap gives it time: it starts from a charged capacitor, until the converter feeds it.',
      }),
      measured('Frequency', 'Hz', [47e3, 52e3, 57e3], {
        symbol: 'f_OSC',
        at: '10 kΩ, 3.3 nF',
        meaning: 'About 1.72 / (R × C), with at least 5 kΩ.',
      }),
      measured('Longest pulse', '%', [92, 97, 100], { symbol: 'D_max' }),
      measured('Voltage that ends a pulse', 'V', [0.9, 1, 1.1], {
        symbol: 'V_ISENSE',
        meaning: 'The current limit is 1 V divided by the resistor: 0.33 Ω gives 3 A.',
      }),
      measured('Gain from COMP to the current', '', [null, 3, null], { symbol: 'A_CS' }),
      measured('Supply current before starting', 'A', [null, 0.5e-3, 1e-3], {
        check: { measure: 'param', param: 'start_current' },
      }),
      measured('Supply current while running', 'A', [null, 11e-3, 17e-3], {
        symbol: 'I_CC',
        check: { measure: 'param', param: 'supply_current' },
      }),
      measured('Output voltage when high', 'V', [12, 13.5, null], {
        symbol: 'V_OH',
        at: '200 mA, V_CC = 15 V',
      }),
      measured('Output voltage when low', 'V', [null, 1.5, 2.2], { symbol: 'V_OL', at: '200 mA' }),
      measured('Warming, chip to air', '°C/W', [null, null, 74.1], { symbol: 'R_θJA' }),
    ],
    lessons: [
      {
        title: 'How it regulates',
        text: 'Every period begins with the MOSFET switching on. The current in the coil rises, and so does the voltage at the small resistor. When it reaches the level that the error amplifier asks for, the pulse ends. A light load asks for little and gets short pulses. A short circuit can never draw more than 1 V / R.',
      },
      {
        title: 'Spikes at the sense resistor',
        text: 'At the moment of switching on, the MOSFET’s capacitance makes a short spike that ends the pulse too early. 1 kΩ and 470 pF between the resistor and leg 3 filter it out.',
      },
      {
        title: 'Start with low voltage',
        text: 'Learn it with a boost converter from 18 V to 30 V on the bench supply, not with a charger from the mains. The large capacitor in a charger holds deadly 170 V or 325 V, and for a while even after it is unplugged.',
      },
    ],
    test: 'Without any MOSFET: 10 kΩ from leg 8 to 4, 3.3 nF from 4 to ground, legs 2 and 3 to ground. Turn the supply up slowly. At about 16 V the current jumps from 0.5 mA to about 11 mA, leg 8 shows 5 V, and leg 6 pulses at 50 kHz.',
    sources: [ti('UCx84x Current-Mode PWM Controllers', 'SLUS223H, October 2024', 'uc3842')],
  },
];
