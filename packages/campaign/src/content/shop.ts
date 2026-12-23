import { limitsOf } from '@livebench/catalog';
import type { Equipment, InstrumentType } from '../model/types.ts';

const item = <T extends InstrumentType>(equipment: Equipment<T>): Equipment =>
  equipment as unknown as Equipment;

/**
 * Three grades per instrument, of which the last is as good as the real thing, and a logic analyzer
 * that comes in one kind only. No challenge needs a
 * better grade than its skill gives, so nobody can get stuck without money.
 */
export const equipment: Equipment[] = [
  item<'multimeter'>({
    id: 'meter-basic',
    instrument: 'multimeter',
    grade: 1,
    name: 'Yellow bargain meter',
    summary: 'Volts, DC amps and ohms, give or take a little. Good enough to find most mistakes.',
    price: 10,
    limits: limitsOf('multimeter', 'bargain'),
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
    summary: 'Measures AC current too, and shows what a 1 % resistor changes.',
    price: 60,
    limits: limitsOf('multimeter', 'handheld'),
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
    summary: 'Five digits, for matching parts and chasing the last millivolt.',
    price: 280,
    limits: null,
    specs: [
      ['Digits', '5'],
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
    limits: limitsOf('korad-u202', 'adapter'),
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
    limits: limitsOf('korad-u202', 'adjustable'),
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
    limits: limitsOf('hantek-dso2d15', 'pocket'),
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
    limits: limitsOf('hantek-dso2d15', 'twoChannel'),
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
  item<'logic-analyzer'>({
    id: 'logic-analyzer',
    instrument: 'logic-analyzer',
    grade: 1,
    name: 'Logic analyzer',
    summary: 'Eight signals above each other, as high and low. Made for counters and sequencers.',
    price: 90,
    limits: null,
    specs: [
      ['Inputs', '8'],
      ['Shows', 'High and low, not volts'],
    ],
  }),
];
