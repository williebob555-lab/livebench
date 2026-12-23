import type { DataSheet } from '../types.ts';
import { limit, measured } from './shared.ts';

const CONTACT_TEST =
  'Set the multimeter to continuity: it beeps when the contact is closed. More than about 1 Ω means worn or dirty contacts.';

const WIPER_PINS = [
  { number: 1, name: 'End A', terminal: 'a', does: 'One end of the track.' },
  { number: 2, name: 'Wiper', terminal: 'wiper', does: 'The contact that moves along the track.' },
  { number: 3, name: 'End B', terminal: 'b', does: 'The other end of the track.' },
];

const DC_NOTE = {
  title: 'DC is harder than AC',
  text: 'On AC the spark goes out by itself a hundred times a second. On DC it can keep burning between the open contacts. If only an AC rating is printed, plan with 30 V DC and half the current. A capacitor or motor behind the switch wears it out faster, too.',
};

const BOUNCE_NOTE = (ms: string) => ({
  title: 'It bounces',
  text: `When the contact closes, it springs open again several times within ${ms}. A lamp does not care, but a counter counts every one of them. A 10 kΩ resistor to the supply, 1 µF across the switch and a 74HC14 behind it turn the chatter into one clean step.`,
});

export const controls: DataSheet[] = [
  {
    id: 'Potentiometer',
    aliases: ['pot', 'WH148', 'volume', 'variable resistor'],
    marking: 'B10K',
    kind: 'Turning control, 1 kΩ to 1 MΩ',
    category: 'electromechanical',
    part: { type: 'potentiometer' },
    lead: 'A resistor with a contact that slides along it. As a divider it sets a voltage or a volume, and with two legs used it is a variable resistor.',
    drawing: { kind: 'upright', body: 'potentiometer', width: 16, height: 16, pitch: 5 },
    packageName: '16 mm, three legs',
    fit: 'Legs 5 mm apart. They hold badly in a breadboard, so solder on short wires.',
    pins: WIPER_PINS,
    orientation:
      'With the shaft towards you and the legs down, count from left to right. Turning clockwise moves the wiper towards 3.',
    variants: [
      {
        what: 'The letter in front of the value is the taper. On most Asian and American parts B is linear and A is for volume. This maker calls it A logarithmic, B linear and C reversed logarithmic. Old European parts have it the other way: A linear, B logarithmic.',
      },
    ],
    ratings: [
      limit('Power, linear type', 'W', 0.125, {
        meaning:
          'For the whole track. If only a tenth of it is used, only a tenth of the power is allowed.',
      }),
      limit('Power, logarithmic type', 'W', 0.063, {}),
      limit('Voltage, linear type', 'V', 200, {}),
      limit('Voltage, logarithmic type', 'V', 150, {}),
    ],
    characteristics: [
      measured('Tolerance of the whole track', '%', [-20, null, 20], {
        meaning:
          'A 10 kΩ potentiometer may have 8 or 12 kΩ. As a divider that does not matter, and as a variable resistor it does.',
      }),
      measured('Angle of turning', '°', [null, 300, null], {}),
      measured('Scratching while turning', 'V', [null, null, 47e-3], {}),
      measured('Life', 'turns', [10000, null, null], {}),
    ],
    lessons: [
      {
        title: 'Volume',
        text: 'The ear works in ratios: half as loud needs about a tenth of the power. With a linear track nearly everything happens in the first quarter of the turn. The logarithmic one (A) has only about 15 % of its resistance at the middle, which sounds like half the volume.\n\nSignal to 3, output from 2, ground to 1.',
      },
      {
        title: 'Never let the wiper carry a load',
        text: 'Dimming a lamp or a motor with it burns the track where the contact stands. For a 10 kΩ linear one, 125 mW are reached at only 3.5 mA. Let it control a transistor or a 555 instead.',
      },
      {
        title: 'As a variable resistor',
        text: 'Join the wiper and one end. If the contact lifts for a moment, the full resistance remains instead of an open circuit.',
      },
    ],
    test: 'Between 1 and 3 it always shows the full value. From 2 to either end it should follow the knob without jumps. If it crackles, turn it back and forth twenty times, or use contact cleaner.',
    sources: [
      {
        maker: 'KLS',
        title: 'KLS4-WH148 Rotary Potentiometer',
        edition: 'No date given',
        url: 'https://www.rcscomponents.kiev.ua/datasheets/kls4-wh148-datasheet.pdf',
      },
    ],
  },
  {
    id: 'Trimmer',
    aliases: ['trimpot', '3362', 'preset', 'trim'],
    marking: '103',
    kind: 'Small potentiometer for a screwdriver, 100 Ω to 1 MΩ',
    category: 'electromechanical',
    part: { type: 'trimmer' },
    lead: 'A potentiometer that is set once and then left alone: to adjust a voltage, a frequency or the bias of an amplifier.',
    drawing: { kind: 'upright', body: 'trimmer', width: 6.6, height: 7, pitch: 2.54 },
    packageName: '3362, blue, square',
    fit: 'Legs 2.54 mm apart, so it goes straight into a breadboard.',
    pins: WIPER_PINS,
    orientation:
      'With the screw up and the print towards you, count from left to right. In most types the wiper is in the middle. In some the middle leg is set back.',
    ratings: [
      limit('Power, in air up to 70 °C', 'W', 0.5, {
        meaning: 'For the whole track, as with a potentiometer.',
      }),
      limit('Voltage', 'V', 300, {}),
    ],
    characteristics: [
      measured('Tolerance of the whole track', '%', [-10, null, 10], {}),
      measured('Drift with temperature', 'ppm/°C', [-100, null, 100], {}),
      measured('Left over at the ends', '%', [null, null, 1], {
        meaning: 'Or 2 Ω, whichever is more. It never reaches zero.',
      }),
      measured('Angle of turning', '°', [null, 240, null], {}),
      measured('Life', 'turns', [200, null, null], {
        meaning:
          'Made for setting, not for playing. For a knob that is used every day, take a potentiometer.',
      }),
    ],
    lessons: [
      {
        title: 'Making it finer',
        text: 'If only a small range is needed, put fixed resistors at both ends. Between 4.7 kΩ and 4.7 kΩ, a 1 kΩ trimmer moves the middle of 12 V only from 5.4 V to 6.6 V. A whole turn then adjusts what would otherwise be a hair’s breadth.',
      },
      {
        title: 'Reading the number',
        text: 'Two digits and the number of zeros: 103 is 10 kΩ, 501 is 500 Ω and 105 is 1 MΩ.',
      },
    ],
    test: 'Measure from the wiper to each end while turning. The two values always add up to the whole.',
    sources: [
      {
        maker: 'Bourns',
        title: '3362 6 mm Square Trimpot Trimming Potentiometer',
        edition: 'Rev. 03/25',
        url: 'https://www.mouser.com/datasheet/2/54/3362-776956.pdf',
      },
    ],
  },
  {
    id: 'Push button',
    aliases: ['tactile switch', 'tact switch', '6x6', 'button'],
    marking: '',
    kind: 'Small button with a click, 6 × 6 mm',
    category: 'electromechanical',
    part: { type: 'push-button' },
    lead: 'Connects while you press it. For signals only: it switches 50 mA at most.',
    drawing: { kind: 'upright', body: 'button', width: 6, height: 3.5, pitch: 6.5 },
    packageName: '6 × 6 mm, four legs',
    fit: 'Goes across the channel of a breadboard.',
    pins: [
      {
        number: 1,
        name: 'Contact A',
        terminal: 'a',
        does: 'Two legs that are always joined inside.',
      },
      {
        number: 2,
        name: 'Contact B',
        terminal: 'b',
        does: 'The other two legs, also joined inside.',
      },
    ],
    orientation:
      'It has four legs but only two contacts. The legs that face each other across the longer distance are always joined. If the button seems to be pressed all the time, turn it by 90°. Using two legs in opposite corners is always right.',
    ratings: [
      limit('Current', 'A', 0.05, {
        probe: { into: 'a' },
        meaning:
          'Enough for an LED or the input of a chip, not for a motor or relay. Let it control a transistor for those.',
      }),
      limit('Voltage', 'V', 12, { at: 'DC' }),
    ],
    characteristics: [
      measured('Resistance when closed', 'Ω', [null, null, 0.1], {
        meaning: 'When new. At the end of its life it may be 2 Ω.',
      }),
      measured('Bouncing', 's', [null, null, 10e-3], {}),
      measured('Way to press', 'mm', [0.15, 0.25, 0.45], {}),
      measured('Life', 'presses', [1e6, null, null], { at: 'The type that needs 1.6 N' }),
      measured('Life', 'presses', [200000, null, null], {
        at: 'The types that need 2.5 N or more',
      }),
    ],
    lessons: [
      {
        title: 'It needs a resistor',
        text: 'An open button leaves the wire hanging in the air, and the input of a chip then reads anything. With 10 kΩ from the input to the supply and the button to ground, the input is high until you press.',
      },
      BOUNCE_NOTE('up to 10 ms'),
    ],
    test: CONTACT_TEST,
    sources: [
      {
        maker: 'Würth Elektronik',
        title: 'WS-TATV 6 × 6 mm Switch, THT',
        edition: 'Revision d, 14 August 2019',
        url: 'https://www.farnell.com/cad/2322482.pdf',
      },
    ],
  },
  {
    id: 'Toggle switch',
    aliases: ['MTS-102', 'lever', 'on-on'],
    marking: '',
    kind: 'Changeover switch with a lever',
    category: 'electromechanical',
    part: { type: 'switch' },
    lead: 'The sturdy switch for a front panel, for the supply of a device or to choose between two signals.',
    drawing: { kind: 'upright', body: 'toggle', width: 13, height: 10, pitch: 4.7 },
    packageName: 'For a 6 mm hole, three lugs',
    fit: 'Its lugs are too wide for a breadboard. Solder on wires.',
    pins: [
      {
        number: 1,
        name: 'Contact 1',
        terminal: 'a',
        does: 'Joined with the middle in one position.',
      },
      { number: 2, name: 'Common', terminal: 'b', does: 'The middle one. Always in use.' },
      {
        number: 3,
        name: 'Contact 3',
        does: 'Joined with the middle in the other position. Leave it open for a simple on and off.',
      },
    ],
    orientation:
      'The lever points away from the contact that is closed: lever up, and the middle is joined with the lower lug.',
    ratings: [
      limit('Current at 125 V AC', 'A', 6, { probe: { into: 'a' } }),
      limit('Current at 250 V AC', 'A', 3, {}),
    ],
    characteristics: [
      measured('Resistance when closed', 'Ω', [null, null, 0.02], {}),
      measured('Insulation tested with', 'V', [1500, null, null], { at: 'AC, 1 minute' }),
      measured('Temperature', '°C', [-25, null, 85], {}),
      measured('Life', 'operations', [10000, null, null], {}),
    ],
    lessons: [DC_NOTE, BOUNCE_NOTE('a few milliseconds')],
    test: CONTACT_TEST,
    sources: [
      {
        maker: 'TRU Components (Conrad)',
        title: 'LB-601-2 Toggle Switch',
        edition: 'Version 1, 9 June 2017',
        url: 'https://asset.conrad.com/media10/add/160267/c1/-/en/001571811DS01/datasheet-1571811-tru-components-lb-601-2-toggle-switch-250-v-ac-3-a-1-x-onon-latch-1-pcs.pdf',
      },
    ],
  },
  {
    id: 'Slide switch',
    aliases: ['SS12D00', 'miniature switch', 'changeover'],
    marking: '',
    kind: 'Miniature changeover switch',
    category: 'electromechanical',
    part: { type: 'changeover-switch' },
    lead: 'A tiny switch that joins its middle leg with one of the outer two. For batteries and for choosing between signals on a breadboard.',
    drawing: { kind: 'upright', body: 'slide', width: 8.5, height: 3.6, pitch: 2.54 },
    packageName: 'Three legs in a row',
    fit: 'The usual ones have legs 2.5 mm apart, which fit into a breadboard.',
    pins: [
      {
        number: 1,
        name: 'Contact A',
        terminal: 'a',
        does: 'Joined with the middle while the knob is on this side.',
      },
      { number: 2, name: 'Common', terminal: 'common', does: 'The middle one.' },
      {
        number: 3,
        name: 'Contact B',
        terminal: 'b',
        does: 'Joined with the middle while the knob is on this side.',
      },
    ],
    orientation: 'The knob points at the contact that is closed.',
    ratings: [
      limit('Current', 'A', 0.3, {
        probe: { into: 'common' },
        meaning:
          'At 6 V DC for some types of this series, and at 30 V DC for others. Cheap ones without a name get hot well below it.',
      }),
    ],
    characteristics: [
      measured('Resistance when closed', 'Ω', [null, null, 0.07], { meaning: 'When new.' }),
      measured('Insulation', 'Ω', [100e6, null, null], {}),
      measured('Life', 'operations', [10000, null, null], { at: 'With load' }),
      measured('Temperature', '°C', [-20, null, 70], {}),
    ],
    lessons: [
      {
        title: 'Break before make',
        text: 'While the knob moves, for a moment nothing is connected. That is good for two supplies, which must never be joined. For audio it means a click: 1 MΩ from each contact to ground keeps it quiet, because no capacitor behind it can float to another voltage.',
      },
      DC_NOTE,
    ],
    test: CONTACT_TEST,
    sources: [
      {
        maker: 'C&K (Littelfuse)',
        title: 'SS Series Miniature Slide Switches',
        edition: '17 June 2026',
        url: 'https://www.littelfuse.com/assetdocs/littelfuse-ck-slide-ss-series-datasheet?assetguid=1964a539-29dd-40e2-bbda-ce2cdfa9dede',
      },
    ],
  },
];
