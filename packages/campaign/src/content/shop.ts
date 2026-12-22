import type { InstrumentLimits, ScopeLimits, SupplyLimits } from '@livebench/catalog';
import type { Equipment, InstrumentType } from '../model/types.ts';

const item = <T extends InstrumentType>(equipment: Equipment<T>): Equipment =>
  equipment as unknown as Equipment;

const pocketScope: ScopeLimits = {
  channels: 1,
  bandwidth: 200e3,
  bits: 8,
  noise: 0.02,
  minSecondsPerDiv: 5e-6,
  minVoltsPerDiv: 0.02,
  maxVoltsPerDiv: 10,
  triggerTypes: ['edge'],
  measurements: 0,
  cursors: false,
  math: false,
  spectrum: false,
  autoSet: false,
  generator: null,
};

const wallAdapter: SupplyLimits = {
  minVoltage: 9,
  maxVoltage: 9,
  voltageStep: 1,
  minCurrentLimit: 0.5,
  maxCurrent: 0.5,
  currentStep: 0.5,
  overCurrentProtection: false,
};

const allMeterModes: InstrumentLimits['multimeter']['modes'] = [];

/**
 * Three grades per instrument. The last one is as good as the real thing. No challenge needs a
 * better grade than its skill gives, so nobody can get stuck without money.
 */
export const equipment: Equipment[] = [
  item<'multimeter'>({
    id: 'meter-basic',
    instrument: 'multimeter',
    grade: 1,
    name: 'Yellow bargain meter',
    summary: 'Volts, amps and ohms, give or take a little. Good enough to find most mistakes.',
    price: 10,
    limits: { digits: 3, accuracy: 0.02, modes: allMeterModes },
    specs: [
      ['Digits', '3'],
      ['Accuracy', '2 %'],
    ],
  }),
  item<'multimeter'>({
    id: 'meter-handheld',
    instrument: 'multimeter',
    grade: 2,
    name: 'Handheld meter',
    summary: 'Shows the small differences that a 1 % resistor makes.',
    price: 60,
    limits: { digits: 4, accuracy: 0.005, modes: allMeterModes },
    specs: [
      ['Digits', '4'],
      ['Accuracy', '0.5 %'],
    ],
  }),
  item<'multimeter'>({
    id: 'meter-bench',
    instrument: 'multimeter',
    grade: 3,
    name: 'Bench meter',
    summary: 'Six digits, for matching parts and chasing the last millivolt.',
    price: 280,
    limits: null,
    specs: [
      ['Digits', '6'],
      ['Accuracy', 'Exact'],
    ],
  }),
  item<'korad-u202'>({
    id: 'supply-adapter',
    instrument: 'korad-u202',
    grade: 1,
    name: 'Wall adapter',
    summary: 'Nine volts, take it or leave it.',
    price: 12,
    limits: wallAdapter,
    specs: [
      ['Voltage', '9 V, fixed'],
      ['Current', '0.5 A'],
    ],
  }),
  item<'korad-u202'>({
    id: 'supply-adjustable',
    instrument: 'korad-u202',
    grade: 2,
    name: 'Small adjustable supply',
    summary: 'Pick your voltage, and set a current limit that saves parts.',
    price: 45,
    limits: {
      minVoltage: 0,
      maxVoltage: 15,
      voltageStep: 0.1,
      minCurrentLimit: 0.05,
      maxCurrent: 1,
      currentStep: 0.05,
      overCurrentProtection: false,
    },
    specs: [
      ['Voltage', '0 to 15 V'],
      ['Current', '1 A, adjustable limit'],
    ],
  }),
  item<'korad-u202'>({
    id: 'supply-korad',
    instrument: 'korad-u202',
    grade: 3,
    name: 'Korad U202',
    summary: 'The one on your own bench.',
    price: 110,
    limits: null,
    specs: [
      ['Voltage', '0 to 30 V'],
      ['Current', '5 A, with cut-off'],
    ],
  }),
  item<'hantek-dso2d15'>({
    id: 'scope-pocket',
    instrument: 'hantek-dso2d15',
    grade: 1,
    name: 'Pocket scope',
    summary: 'One channel and a grainy picture, but you can see sound.',
    price: 30,
    limits: pocketScope,
    specs: [
      ['Channels', '1'],
      ['Bandwidth', '200 kHz'],
      ['Extras', 'None'],
    ],
  }),
  item<'hantek-dso2d15'>({
    id: 'scope-two-channel',
    instrument: 'hantek-dso2d15',
    grade: 2,
    name: 'Two-channel scope',
    summary: 'See what goes in and what comes out at the same time.',
    price: 120,
    limits: {
      ...pocketScope,
      channels: 2,
      bandwidth: 20e6,
      noise: 0.005,
      minSecondsPerDiv: 50e-9,
      minVoltsPerDiv: 0.005,
      measurements: 2,
      cursors: true,
      autoSet: true,
    },
    specs: [
      ['Channels', '2'],
      ['Bandwidth', '20 MHz'],
      ['Extras', 'Cursors, 2 measurements'],
    ],
  }),
  item<'hantek-dso2d15'>({
    id: 'scope-hantek',
    instrument: 'hantek-dso2d15',
    grade: 3,
    name: 'Hantek DSO2D15',
    summary: 'The one on your own bench, with its spectrum display and generator.',
    price: 260,
    limits: null,
    specs: [
      ['Channels', '2'],
      ['Bandwidth', '150 MHz'],
      ['Extras', 'Spectrum, math, generator'],
    ],
  }),
];
