import type { ParamDefinition, PartDefinition } from '../types.ts';
import {
  aspect,
  BLACK,
  choice,
  number,
  on,
  options,
  power,
  serialParams,
  socket,
  toggle,
} from './instrument-params.ts';

/** The inputs, with the colours of their leads. From D1 on they follow the resistor colour code. */
export const LOGIC_INPUTS = [
  { id: 'd0', color: '#e9ecef' },
  { id: 'd1', color: '#c4814a' },
  { id: 'd2', color: '#ef4444' },
  { id: 'd3', color: '#ff9326' },
  { id: 'd4', color: '#ffdf33' },
  { id: 'd5', color: '#37d35f' },
  { id: 'd6', color: '#4aa3ff' },
  { id: 'd7', color: '#b784ff' },
] as const;

const SOURCES = Object.fromEntries(LOGIC_INPUTS.map(({ id }) => [id, id.toUpperCase()]));

const params: ParamDefinition[] = [
  power,
  number({
    id: 'secondsPerDiv',
    label: 'Time per division',
    help: 'How much time one square of the screen is wide.',
    unit: 's',
    default: 1e-3,
    min: 10e-9,
    max: 10,
    scale: 'log',
  }),
  number({
    id: 'timeOffset',
    label: 'Horizontal position',
    help: 'Time from the trigger to the middle of the screen. Positive looks further after the trigger.',
    unit: 's',
    default: 0,
    min: -100,
    max: 100,
    scale: 'linear',
  }),
  number({
    id: 'logicLevel',
    label: 'Logic level',
    help: 'Every voltage above it counts as high, and everything below as low. About 1.5 V suits most chips, and half the supply voltage suits CMOS chips such as the 74HC and 4000 families.',
    unit: 'V',
    default: 1.5,
    min: -15,
    max: 15,
    scale: 'linear',
  }),
  choice({
    id: 'lanes',
    label: 'Show inputs',
    help: 'Shows only the inputs that are connected, which gives each more room, or always all eight.',
    default: 'connected',
    options: options({ connected: 'In use', all: 'All' }),
  }),
  choice({
    id: 'triggerType',
    label: 'Trigger type',
    help: 'What the analyzer waits for before it draws. Edge: one input changes. Pulse: one input is high or low for a certain time. Pattern: several inputs have the right values together. Serial: a byte that Decode reads.',
    default: 'edge',
    options: options({ edge: 'Edge', pulse: 'Pulse', pattern: 'Pattern', serial: 'Serial' }),
  }),
  choice({
    id: 'triggerSource',
    label: 'Trigger source',
    help: 'The input that decides when to draw.',
    default: 'd0',
    options: options(SOURCES),
  }),
  choice({
    id: 'triggerSlope',
    label: 'Trigger slope',
    help: 'Whether to trigger when the input goes high, goes low, or both.',
    default: 'rising',
    options: options({ rising: 'Rising', falling: 'Falling', either: 'Both' }),
  }),
  choice({
    id: 'triggerPolarity',
    label: 'Trigger polarity',
    help: 'Whether to look for the time that the input is high or low.',
    default: 'positive',
    options: options({ positive: 'High', negative: 'Low' }),
  }),
  choice({
    id: 'triggerWhen',
    label: 'Trigger when',
    help: 'Whether the pulse has to be shorter than, longer than or about equal to the set time.',
    default: 'shorter',
    options: options({ longer: '>', shorter: '<', equal: '=' }),
  }),
  number({
    id: 'triggerTime',
    label: 'Trigger time',
    help: 'The time that a pulse is compared with. Very short pulses that nobody planned are called glitches.',
    unit: 's',
    default: 1e-6,
    min: 1e-9,
    max: 10,
    scale: 'log',
  }),
  ...LOGIC_INPUTS.map(({ id }) =>
    choice({
      id: `${id}Pattern`,
      label: `Pattern ${id.toUpperCase()}`,
      help: `For the pattern trigger: whether ${id.toUpperCase()} has to be high (1), low (0), or does not matter (X).`,
      default: 'x',
      options: options({ high: '1', low: '0', x: 'X' }),
    }),
  ),
  number({
    id: 'patternTime',
    label: 'Pattern lasts',
    help: 'For the pattern trigger: how long the pattern has to stay. When several inputs change together, one is always a little earlier, so wrong patterns appear for a moment.',
    unit: 's',
    default: 1e-6,
    min: 1e-9,
    max: 1,
    scale: 'log',
  }),
  ...serialParams(
    choice({
      id: 'decodeSource',
      label: 'Signal',
      help: 'The input with the signal. For I²C and SPI, the one with the clock.',
      default: 'd0',
      options: options(SOURCES),
    }),
    choice({
      id: 'decodeData',
      label: 'Data line',
      help: 'For I²C and SPI: the input with the data.',
      default: 'd1',
      options: options(SOURCES),
    }),
  ),
  choice({
    id: 'triggerMode',
    label: 'Trigger mode',
    help: 'Auto always draws something. Normal waits for the trigger and keeps the last picture.',
    default: 'auto',
    options: options({ auto: 'Auto', normal: 'Normal' }),
  }),
  toggle({
    id: 'numberOn',
    label: 'Number',
    help: 'Reads several inputs together as one binary number and writes it below them. D0 is the lowest bit: it counts for 1, D1 for 2, D2 for 4, and so on.',
    default: false,
  }),
  choice({
    id: 'numberFrom',
    label: 'Lowest bit',
    help: 'The input that counts for 1. The next one counts for 2, then 4, and so on.',
    default: 'd0',
    options: options(SOURCES),
  }),
  choice({
    id: 'numberBits',
    label: 'Bits',
    help: 'How many inputs make the number. Four of them count from 0 to 15, eight from 0 to 255.',
    default: '4',
    options: options({ 2: '2', 3: '3', 4: '4', 5: '5', 6: '6', 7: '7', 8: '8' }),
  }),
  choice({
    id: 'numberFormat',
    label: 'Number as',
    help: 'How the number is written.',
    default: 'decimal',
    options: options({ decimal: 'Decimal', hex: 'Hex', binary: 'Binary' }),
  }),
  toggle({
    id: 'cursors',
    label: 'Cursors',
    help: 'Two lines you can drag to measure the time between any two moments.',
    default: false,
  }),
  ...(['A', 'B'] as const).map((name) =>
    number({
      id: `cursor${name}`,
      label: `Cursor ${name}`,
      help: 'Position in divisions from the middle of the screen.',
      unit: '',
      default: name === 'A' ? -2 : 2,
      min: -5,
      max: 5,
      scale: 'linear',
    }),
  ),
];

const SIZE = { width: 1500, height: 800 };
/** Of the pins along the bottom, the ground first. */
const pin = (index: number) => on(SIZE, 230 + 130 * index, 742);

export const logicAnalyzer: PartDefinition = {
  type: 'logic-analyzer',
  name: 'Logic analyzer (8 inputs)',
  prefix: 'LA',
  category: 'instrument',
  keywords: [
    'digital',
    'logic',
    'analyser',
    'timing diagram',
    'bus',
    'decode',
    'uart',
    'i2c',
    'spi',
    'counter',
    'gate',
  ],
  terminals: [
    socket('ground', 'Ground clip', -8),
    ...LOGIC_INPUTS.map(({ id }, index) =>
      socket(id, `${id.toUpperCase()} input clip`, -6 + 2 * index),
    ),
  ],
  params,
  symbol: { bounds: { x: -9, y: -5, width: 18, height: 10 }, strokes: [] },
  face: {
    aspect: aspect(SIZE),
    width: { default: 30, min: 16, max: 80 },
    sockets: {
      ground: { at: pin(0), lead: 'clip', color: BLACK },
      ...Object.fromEntries(
        LOGIC_INPUTS.map(({ id, color }, index) => [
          id,
          { at: pin(index + 1), lead: 'clip' as const, color },
        ]),
      ),
    },
  },
  explanation: {
    summary: 'Shows eight digital signals at once, as high or low over time.',
    howItWorks:
      'Digital circuits only care whether a voltage is high or low. The analyzer compares each input with one level and draws the answer: a timing diagram, in which you can see what happens first and what follows from it. A scope shows the true shape of two signals; this shows the order of eight. It can also read several inputs as one number, and decode the bytes on a serial line.',
    inDepth:
      'Each input is 1 MΩ in parallel with 10 pF to the ground clip, so it hardly disturbs a logic chip. Because it only knows high and low, it hides everything in between: slow edges, ringing, and voltages that never quite get high. When a timing diagram makes no sense, look at the signal with a scope. The ground clip is joined to mains earth, like that of a scope.',
  },
  simulation: {
    kind: 'devices',
    earthed: ['ground'],
    devices: () =>
      LOGIC_INPUTS.map(({ id }) => ({
        id,
        model: 'scope_input',
        terminals: [id, 'ground'],
        params: {
          attenuation: 1,
          input_resistance: 1e6,
          input_capacitance: 10e-12,
          cable_capacitance: 0,
        },
      })),
  },
};
