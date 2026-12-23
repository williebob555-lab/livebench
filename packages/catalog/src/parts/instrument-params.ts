import type {
  ChoiceParam,
  NumberParam,
  ParamDefinition,
  SwitchParam,
  TerminalDefinition,
} from '../types.ts';

/*
 * Knob positions are parameters, so they are saved, undone and rewound with the circuit. They are
 * marked `advanced` because an instrument is operated from its own panel.
 */

type Settings<P> = Omit<P, 'kind' | 'advanced'>;

export const number = (param: Settings<NumberParam>): NumberParam => ({
  kind: 'number',
  advanced: true,
  ...param,
});
export const choice = (param: Settings<ChoiceParam>): ChoiceParam => ({
  kind: 'choice',
  advanced: true,
  ...param,
});
export const toggle = (param: Settings<SwitchParam>): SwitchParam => ({
  kind: 'switch',
  advanced: true,
  ...param,
});
export const options = (entries: Record<string, string>) =>
  Object.entries(entries).map(([value, label]) => ({ value, label }));

export const power = toggle({
  id: 'power',
  label: 'Power',
  help: 'The main switch of the instrument.',
  default: true,
});

/** What reads the bytes on a line, and waits for one. `lines` choose where the signal is. */
export const serialParams = (...lines: ParamDefinition[]): ParamDefinition[] => [
  choice({
    id: 'serialEvent',
    label: 'Wait for',
    help: 'For the serial trigger: what has to happen on the line that Decode reads.',
    default: 'data',
    options: options({
      data: 'Data',
      address: 'Address',
      id: 'Identifier',
      remoteId: 'Request for ID',
      idAndData: 'ID + data',
      start: 'Start',
      restart: 'Restart',
      stop: 'Stop',
      break: 'Break',
      sync: 'Sync',
      noAcknowledge: 'Not heard',
      parityError: 'Wrong parity',
      frameError: 'No stop bit',
      error: 'Any error',
    }),
  }),
  number({
    id: 'serialId',
    label: 'Identifier',
    help: 'For the serial trigger: the I²C address without its read/write bit, or the CAN or LIN identifier, as a decimal number.',
    unit: '',
    default: 0,
    min: 0,
    max: 2 ** 29 - 1,
    scale: 'linear',
  }),
  number({
    id: 'serialData',
    label: 'Data value',
    help: 'For the serial trigger: the value of the byte or word to wait for, as a decimal number.',
    unit: '',
    default: 0,
    min: 0,
    max: 2 ** 32 - 1,
    scale: 'linear',
  }),
  toggle({
    id: 'decodeOn',
    label: 'Decode',
    help: 'Reads the bytes that a signal carries and writes them below the traces.',
    default: false,
  }),
  choice({
    id: 'decodeProtocol',
    label: 'Protocol',
    help: 'The language of the signal. UART: one wire, as from a serial port. I²C and SPI: a clock and a data wire, between chips. CAN and LIN: used in cars.',
    default: 'uart',
    options: options({ uart: 'UART', i2c: 'I²C', spi: 'SPI', can: 'CAN', lin: 'LIN' }),
  }),
  ...lines,
  number({
    id: 'decodeBaud',
    label: 'Baud rate',
    help: 'Bits per second. Sender and receiver have to agree on it.',
    unit: 'Bd',
    default: 9600,
    min: 110,
    max: 1e6,
    scale: 'log',
  }),
  choice({
    id: 'uartBits',
    label: 'Data bits',
    help: 'How many bits make one value. Almost always 8.',
    default: '8',
    options: options({ 5: '5', 6: '6', 7: '7', 8: '8' }),
  }),
  choice({
    id: 'uartParity',
    label: 'Parity',
    help: 'An extra bit that makes the number of ones odd or even, so that a single wrong bit is noticed.',
    default: 'none',
    options: options({ none: 'None', odd: 'Odd', even: 'Even' }),
  }),
  choice({
    id: 'spiBits',
    label: 'Word length',
    help: 'How many bits make one value.',
    default: '8',
    options: options({ 4: '4', 8: '8', 10: '10', 12: '12', 16: '16', 24: '24', 32: '32' }),
  }),
  choice({
    id: 'spiEdge',
    label: 'Clock edge',
    help: 'Whether the data is read when the clock rises or when it falls.',
    default: 'rising',
    options: options({ rising: 'Rising', falling: 'Falling' }),
  }),
  choice({
    id: 'decodeIdle',
    label: 'Idle level',
    help: 'What the line is while nobody sends. The CANL wire is high then, and CANH is low.',
    default: 'high',
    options: options({ high: 'High', low: 'Low' }),
  }),
  choice({
    id: 'decodeFormat',
    label: 'Show as',
    help: 'How the values are written: as hexadecimal numbers, decimal numbers, or letters.',
    default: 'hex',
    options: options({ hex: 'Hex', decimal: 'Decimal', text: 'Text' }),
  }),
];

export const socket = (
  id: string,
  label: string,
  x: number,
  optional = true,
  y = 5,
): TerminalDefinition => ({ id, label, at: { x, y }, leaves: 'down', optional });

type Size = { width: number; height: number };
/** A place on a face, from its position on a drawing of the given size. */
export const on = ({ width, height }: Size, x: number, y: number) => ({
  x: x / width,
  y: y / height,
});

export const aspect = ({ width, height }: Size) => width / height;

export const BLACK = '#1c1d1f';
export const RED = '#d3202c';

/** The body of a face, for its shadow: its corners and the space on each side, from the top clockwise. */
export const body = ({ width }: Size, radius: number, inset = [0, 0, 0, 0]) => ({
  radius: radius / width,
  inset: inset.map((space) => space / width) as [number, number, number, number],
});
