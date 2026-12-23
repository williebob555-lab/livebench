import { fromModel } from '../models.ts';
import { inLine } from '../packages.ts';
import { pinout } from '../pinout.ts';
import type { PartDefinition } from '../types.ts';

export const shuntReference: PartDefinition = {
  type: 'shunt-reference',
  name: 'Adjustable reference',
  prefix: 'U',
  category: 'integrated',
  keywords: ['tl431', 'zener', 'voltage reference', 'shunt regulator', 'precision', '2.5 V'],
  terminals: [
    { id: 'ref', label: 'Reference (1)', at: { x: -2, y: 0 }, leaves: 'left' },
    { id: 'anode', label: 'Anode (2)', at: { x: 0, y: 2 }, leaves: 'down' },
    { id: 'cathode', label: 'Cathode (3)', at: { x: 0, y: -2 }, leaves: 'up' },
  ],
  ...fromModel('shunt_reference', {
    voltage: { label: 'Reference voltage', range: [1.2, 5] },
  }),
  symbol: {
    bounds: { x: -2, y: -2, width: 4, height: 4 },
    conductors: [
      { d: 'M0 -2V-.6', from: 'cathode' },
      { d: 'M0 2V.6', from: 'anode' },
      { d: 'M-2 0H-.42', from: 'ref' },
    ],
    strokes: [{ d: 'M-.8 .6H.8L0 -.6Z', fill: 'body' }, { d: 'M-1.05 -.35L-.8 -.6H.8L1.05 -.85' }],
  },
  packageFor: () => inLine('TO-92', ['ref', 'anode', 'cathode']),
  explanation: {
    summary: 'A zener diode whose voltage you choose with two resistors, and much more exact.',
    howItWorks:
      'It draws as much current through its cathode as it takes to hold the reference input at 2.5 V. With the reference joined to the cathode it is a 2.5 V zener. With a divider from the cathode, the voltage becomes 2.5 V × (1 + R1 / R2). Like a zener it needs a resistor to feed it.',
    inDepth:
      'It only regulates with at least 0.4 to 1 mA through the cathode, so choose the feeding resistor for the lowest supply and the highest load. Beside a voltage reference it is also a comparator with a built-in threshold of 2.5 V. In almost every power adapter one of them watches the output and reports back through an optocoupler.',
  },
};

export const driverArray: PartDefinition = {
  type: 'ULN2003',
  name: 'ULN2003 driver',
  prefix: 'U',
  category: 'integrated',
  keywords: ['darlington', 'relay', 'motor', 'stepper', 'array', 'switch', '16 legs', 'coil'],
  ...pinout('ULN2003', {
    code: 'ULN2003',
    optional: [2, 3, 4, 5, 6, 7].map((channel) => `${channel}b`),
    nameOf: (terminal) => {
      if (terminal === 'e') return 'Ground';
      if (terminal === 'com') return 'Diodes, to the supply';
      return `${terminal.endsWith('b') ? 'Input' : 'Output'} ${terminal[0]}`;
    },
  }),
  ...fromModel('ULN2003', {}),
  explanation: {
    summary: 'Seven strong switches in one chip, for relays, motors and lamps.',
    howItWorks:
      'A logic output can give a few milliamps, and a relay wants fifty. Each channel turns a small current into its input into up to 500 mA through its output. The outputs only pull down, so the load goes between the output and a supply of up to 50 V.',
    inDepth:
      'Each channel is two transistors in a row, a Darlington pair, with a resistor at the input that suits 5 V logic. That is why about 1 V stays across an output that is on. Join the common leg to the supply of the loads: it leads to diodes that catch the kick of a coil when it is switched off. All channels together must not get too hot, so not all of them can carry 500 mA at once.',
  },
};

export const optocoupler: PartDefinition = {
  type: 'optocoupler',
  name: 'Optocoupler',
  prefix: 'U',
  category: 'integrated',
  keywords: ['pc817', 'isolation', 'opto', 'isolator', 'light', 'galvanic', 'midi'],
  ...pinout('optocoupler', {
    nameOf: (terminal) => terminal.charAt(0).toUpperCase() + terminal.slice(1),
    extra: {
      conductors: [
        { d: 'M-4 -1H-1.7V-.45', from: 'anode' },
        { d: 'M-4 1H-1.7V.4', from: 'cathode' },
        { d: 'M4 -1H1.8L1.1 -.3', from: 'collector' },
        { d: 'M4 1H1.8L1.1 .3', from: 'emitter' },
      ],
      strokes: [
        { d: 'M-2.2 -.45H-1.2L-1.7 .4Z', fill: 'solid' },
        { d: 'M-2.2 .4H-1.2' },
        { d: 'M1.1 -.75V.75' },
        // The emitter's arrow, and the light between the two.
        { d: 'M1.36 .82L1.7 .9L1.62 .56', weight: 'fine' },
        {
          d: 'M-.75 -.3H.35M.1 -.48L.35 -.3L.1 -.12M-.75 .25H.35M.1 .07L.35 .25L.1 .43',
          weight: 'fine',
        },
      ],
    },
  }),
  ...fromModel('optocoupler', {
    transfer_ratio: { label: 'Current transfer ratio', range: [0.2, 6] },
  }),
  explanation: {
    summary: 'Passes a signal on as light, so that two circuits need no common connection.',
    howItWorks:
      'Current through the LED makes the transistor beside it conduct. The more light, the more current, by the transfer ratio. As nothing but light crosses over, the two sides can be at very different voltages.',
    inDepth:
      'The transfer ratio varies a lot between two of the same type and falls as the LED ages, so plan with the lowest value. The letter at the end of the name tells the group: a PC817A passes on 80 to 160 % and a PC817C 200 to 400 %. It is slow, a few tens of kilohertz, and slower still with a large resistor at the transistor. MIDI inputs use one, though a faster kind, so that no hum comes in with the notes.',
  },
};

export const switchingController: PartDefinition = {
  type: 'UC3842',
  name: 'UC3842 controller',
  prefix: 'U',
  category: 'integrated',
  keywords: ['pwm', 'switching power supply', 'smps', 'boost', 'flyback', 'converter', '8 legs'],
  ...pinout('UC3842', {
    code: 'UC3842',
    nameOf: (terminal) =>
      ({
        comp: 'Compensation',
        vfb: 'Feedback',
        isense: 'Current sense',
        'rt/ct': 'Timing',
        gnd: 'Ground',
        out: 'Output',
        vcc: 'Supply +',
        vref: 'Reference 5 V',
      })[terminal] ?? terminal,
  }),
  ...fromModel('UC3842', {}),
  explanation: {
    summary: 'The brain of a switching power supply.',
    howItWorks:
      'In every cycle it turns a MOSFET on, and current builds up in a coil or transformer. Once the current sense input reaches the level that the error amplifier asks for, it turns the MOSFET off, and the coil hands its energy on. The feedback input is compared with 2.5 V, which sets the output voltage through a divider.',
    inDepth:
      'It wakes up at 16 V and gives up below 10 V, so that a MOSFET never gets too little gate voltage. A resistor from the reference to the timing leg and a capacitor from there to ground set the frequency, about 1.7 / (R × C). A small filter at the current sense input keeps the spike at turn-on from ending the cycle at once. Above a duty of one half the current loop needs a little of the timing ramp added, or it alternates between long and short pulses.',
  },
};

export const multivibrator: PartDefinition = {
  type: 'CD4047',
  name: 'CD4047 multivibrator',
  prefix: 'U',
  category: 'integrated',
  keywords: ['astable', 'monostable', 'oscillator', 'pulse', 'clock', 'inverter', 'cmos', '4000'],
  ...pinout('CD4047', {
    code: 'CD4047',
    nameOf: (terminal) =>
      ({
        c: 'Capacitor',
        r: 'Resistor',
        rc_common: 'Resistor and capacitor',
        '/astable': 'Run freely while low',
        astable: 'Run freely while high',
        'trigger-': 'Trigger, falling',
        'trigger+': 'Trigger, rising',
        reset: 'Reset',
        retrigger: 'Retrigger',
        q: 'Output Q',
        '/q': 'Output Q, inverted',
        osc_out: 'Oscillator',
        gnd: 'Ground',
        vcc: 'Supply +',
      })[terminal] ?? terminal,
  }),
  ...fromModel('CD4047', {}),
  explanation: {
    summary: 'Makes an even square wave, or one pulse of a set length.',
    howItWorks:
      'One resistor and one capacitor set the time. Running freely, a period at the outputs lasts 4.4 × R × C, and high and low are exactly as long as each other, because the oscillator runs twice as fast and is halved. As a pulse maker it answers a trigger with one pulse of 2.48 × R × C.',
    inDepth:
      'Its two outputs are always opposite, which suits driving two transistors by turns, as in a small inverter from battery to mains voltage. A 555 can give more current and swings with fewer parts, but its high and low differ. The capacitor must not be polarized, because its voltage changes direction. Connect the inputs that you do not use to ground or to the supply, as the data sheet lists them for each way of running.',
  },
};
