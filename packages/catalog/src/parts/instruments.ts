import type {
  ChoiceParam,
  ModelDevice,
  NumberParam,
  ParamDefinition,
  ParamValue,
  PartDefinition,
  SwitchParam,
  TerminalDefinition,
} from '../types.ts';

/*
 * Knob positions are parameters, so they are saved, undone and rewound with the circuit. They are
 * marked `advanced` because an instrument is operated from its own panel.
 */

type Settings<P> = Omit<P, 'kind' | 'advanced'>;

const number = (param: Settings<NumberParam>): NumberParam => ({
  kind: 'number',
  advanced: true,
  ...param,
});
const choice = (param: Settings<ChoiceParam>): ChoiceParam => ({
  kind: 'choice',
  advanced: true,
  ...param,
});
const toggle = (param: Settings<SwitchParam>): SwitchParam => ({
  kind: 'switch',
  advanced: true,
  ...param,
});
const options = (entries: Record<string, string>) =>
  Object.entries(entries).map(([value, label]) => ({ value, label }));

const COUPLING = { dc: 'DC', ac: 'AC', gnd: 'GND' };
const SOURCES = { ch1: 'CH1', ch2: 'CH2' };
export const MEASUREMENTS = {
  off: 'Off',
  frequency: 'Frequency',
  period: 'Period',
  mean: 'Average',
  peakToPeak: 'Pk-Pk',
  rms: 'RMS',
  acRms: 'AC RMS',
  min: 'Min',
  max: 'Max',
  riseTime: 'Rise time',
  fallTime: 'Fall time',
  positiveWidth: '+Width',
  negativeWidth: '−Width',
  duty: '+Duty',
  base: 'Vbase',
  top: 'Vtop',
  amplitude: 'Vamp',
  overshoot: 'Overshoot',
  phase: 'Phase 1→2',
} as const;

function scopeChannel(key: 'ch1' | 'ch2', name: string, position: number): ParamDefinition[] {
  return [
    toggle({
      id: `${key}On`,
      label: `${name} shown`,
      help: `Shows the trace of ${name}.`,
      default: key === 'ch1',
    }),
    number({
      id: `${key}VoltsPerDiv`,
      label: `${name} volts per division`,
      help: 'How many volts one square of the screen is tall.',
      unit: 'V',
      default: 1,
      min: 2e-3,
      max: 1e4,
      scale: 'log',
    }),
    number({
      id: `${key}Position`,
      label: `${name} position`,
      help: 'Where 0 V of this channel sits, in divisions above the middle of the screen.',
      unit: '',
      default: position,
      min: -8,
      max: 8,
      scale: 'linear',
    }),
    choice({
      id: `${key}Coupling`,
      label: `${name} coupling`,
      help: 'DC shows everything. AC removes the steady part, to see a small signal on a large voltage. GND shows where 0 V is.',
      default: 'dc',
      options: options(COUPLING),
    }),
    toggle({
      id: `${key}Invert`,
      label: `${name} inverted`,
      help: 'Turns the trace upside down.',
      default: false,
    }),
    choice({
      id: `${key}Probe`,
      label: `${name} probe factor`,
      help: 'What the scope multiplies its reading by. It must match the switch on the probe, or every voltage reads wrong.',
      default: '10',
      options: options({ '1': '1X', '10': '10X', '100': '100X', '1000': '1000X' }),
    }),
    choice({
      id: `${key}ProbeSwitch`,
      label: `${name} probe switch`,
      help: 'The slide switch on the probe itself. 10X disturbs the circuit ten times less, and gives the scope a tenth of the voltage.',
      default: '10',
      options: options({ '1': '1X', '10': '10X' }),
    }),
    number({
      id: `${key}Compensation`,
      label: `${name} probe trimmer`,
      help: 'The small screw on a 10X probe. In the middle a square wave has square corners.',
      unit: '',
      default: 0.5,
      min: 0,
      max: 1,
      scale: 'linear',
    }),
  ];
}

const power = toggle({
  id: 'power',
  label: 'Power',
  help: 'The main switch of the instrument.',
  default: true,
});

const scopeParams: ParamDefinition[] = [
  power,
  ...scopeChannel('ch1', 'CH1', 0),
  ...scopeChannel('ch2', 'CH2', -2),
  number({
    id: 'secondsPerDiv',
    label: 'Time per division',
    help: 'How much time one square of the screen is wide.',
    unit: 's',
    default: 500e-6,
    min: 2e-9,
    max: 100,
    scale: 'log',
  }),
  number({
    id: 'timeOffset',
    label: 'Horizontal position',
    help: 'Time from the trigger to the middle of the screen. Positive looks further after the trigger.',
    unit: 's',
    default: 0,
    min: -1000,
    max: 1000,
    scale: 'linear',
  }),
  choice({
    id: 'triggerType',
    label: 'Trigger type',
    help: 'What the scope waits for before it draws.',
    default: 'edge',
    options: options({
      edge: 'Edge',
      pulse: 'Pulse',
      transition: 'Slope',
      timeout: 'Overtime',
      window: 'Window',
      interval: 'Interval',
      runt: 'Under Amp',
      pattern: 'Pattern',
      serial: 'Serial',
    }),
  }),
  choice({
    id: 'triggerSource',
    label: 'Trigger source',
    help: 'The channel that decides when to draw.',
    default: 'ch1',
    options: options(SOURCES),
  }),
  choice({
    id: 'triggerSlope',
    label: 'Trigger slope',
    help: 'Whether to trigger while the signal rises, falls, or both.',
    default: 'rising',
    options: options({ rising: 'Rising', falling: 'Falling', either: 'Both' }),
  }),
  choice({
    id: 'triggerPolarity',
    label: 'Trigger polarity',
    help: 'Whether to look for pulses that go up or down.',
    default: 'positive',
    options: options({ positive: 'Positive', negative: 'Negative' }),
  }),
  number({
    id: 'triggerLevel',
    label: 'Trigger level',
    help: 'The voltage the signal has to cross.',
    unit: 'V',
    default: 0,
    min: -1e5,
    max: 1e5,
    scale: 'linear',
  }),
  number({
    id: 'triggerLowerLevel',
    label: 'Trigger lower level',
    help: 'The second level, for trigger types that need two.',
    unit: 'V',
    default: -1,
    min: -1e5,
    max: 1e5,
    scale: 'linear',
  }),
  choice({
    id: 'triggerWhen',
    label: 'Trigger when',
    help: 'Whether the time has to be shorter than, longer than or about equal to the set time.',
    default: 'longer',
    options: options({ longer: '>', shorter: '<', equal: '=' }),
  }),
  number({
    id: 'triggerTime',
    label: 'Trigger time',
    help: 'The time that a pulse, slope, gap or interval is compared with.',
    unit: 's',
    default: 1e-3,
    min: 8e-9,
    max: 10,
    scale: 'log',
  }),
  ...(['ch1', 'ch2'] as const).flatMap((id) => {
    const name = id.toUpperCase();
    return [
      choice({
        id: `${id}Pattern`,
        label: `Pattern ${name}`,
        help: `For the pattern trigger: whether ${name} has to be above its level (H), below it (L), or does not matter (X).`,
        default: 'x',
        options: options({ high: 'H', low: 'L', x: 'X' }),
      }),
      number({
        id: `${id}LogicLevel`,
        label: `${name} logic level`,
        help: `The voltage above which ${name} counts as high, for the pattern trigger and Decode.`,
        unit: 'V',
        default: 1.5,
        min: -1e5,
        max: 1e5,
        scale: 'linear',
      }),
    ];
  }),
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
  choice({
    id: 'decodeSource',
    label: 'Signal',
    help: 'The channel with the signal. For I²C and SPI, the one with the clock. The data is then on the other one.',
    default: 'ch1',
    options: options(SOURCES),
  }),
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
  choice({
    id: 'triggerMode',
    label: 'Trigger mode',
    help: 'Auto always draws something. Normal waits for the trigger and keeps the last trace.',
    default: 'auto',
    options: options({ auto: 'Auto', normal: 'Normal' }),
  }),
  number({
    id: 'holdoff',
    label: 'Holdoff',
    help: 'Ignores triggers for this long after each one. It steadies signals with several edges per cycle.',
    unit: 's',
    default: 8e-9,
    min: 8e-9,
    max: 10,
    scale: 'log',
  }),
  choice({
    id: 'math',
    label: 'Math',
    help: 'Adds a trace calculated from both channels, or shows the spectrum of one.',
    default: 'off',
    options: options({
      off: 'Off',
      add: '1 + 2',
      subtract: '1 − 2',
      multiply: '1 × 2',
      fft: 'FFT',
    }),
  }),
  number({
    id: 'mathVoltsPerDiv',
    label: 'Math scale',
    help: 'How much one square is worth for the math trace.',
    unit: 'V',
    default: 1,
    min: 1e-3,
    max: 1e5,
    scale: 'log',
  }),
  choice({
    id: 'fftSource',
    label: 'FFT source',
    help: 'The channel whose spectrum is shown.',
    default: 'ch1',
    options: options(SOURCES),
  }),
  choice({
    id: 'fftWindow',
    label: 'FFT window',
    help: 'Blackman separates weak tones from strong ones. Flattop reads levels most accurately. Hanning is in between.',
    default: 'blackmanHarris',
    options: options({
      blackmanHarris: 'Blackman',
      hann: 'Hanning',
      flatTop: 'Flattop',
      rectangular: 'Rectangular',
    }),
  }),
  number({
    id: 'fftSpan',
    label: 'FFT span',
    help: 'The highest frequency shown. 20 kHz covers everything we can hear.',
    unit: 'Hz',
    default: 20_000,
    min: 100,
    max: 100e6,
    scale: 'log',
  }),
  ...([1, 2, 3, 4] as const).flatMap((slot): ParamDefinition[] => [
    choice({
      id: `measure${slot}`,
      label: `Measurement ${slot}`,
      help: 'A value the scope reads from the trace for you.',
      default: slot === 1 ? 'frequency' : slot === 2 ? 'peakToPeak' : 'off',
      options: options(MEASUREMENTS),
    }),
    choice({
      id: `measure${slot}Source`,
      label: `Measurement ${slot} source`,
      help: 'The channel that is measured.',
      default: 'ch1',
      options: options(SOURCES),
    }),
  ]),
  choice({
    id: 'cursors',
    label: 'Cursors',
    help: 'Two lines you can drag to measure anything on the screen.',
    default: 'off',
    options: options({ off: 'Off', time: 'Time', voltage: 'Voltage' }),
  }),
  number({
    id: 'cursorA',
    label: 'Cursor A',
    help: 'Position in divisions from the middle of the screen.',
    unit: '',
    default: -2,
    min: -8,
    max: 8,
    scale: 'linear',
  }),
  number({
    id: 'cursorB',
    label: 'Cursor B',
    help: 'Position in divisions from the middle of the screen.',
    unit: '',
    default: 2,
    min: -8,
    max: 8,
    scale: 'linear',
  }),
  choice({
    id: 'persistence',
    label: 'Persistence',
    help: 'Keeps earlier traces glowing behind the newest, so that rare events and jitter show.',
    default: '4',
    options: options({ '1': 'Off', '4': 'Short', '16': 'Medium', '64': 'Long' }),
  }),
  choice({
    id: 'acquireMode',
    label: 'Acquisition',
    help: 'Normal takes one sample at a time and misses what happens in between. Peak keeps the highest and lowest value, so no spike is missed. Average combines many triggered sweeps, which removes noise. High resolution averages neighbouring readings, which removes noise from a signal that happens only once.',
    default: 'normal',
    options: options({
      normal: 'Normal',
      average: 'Average',
      peak: 'Peak',
      highResolution: 'HR',
    }),
  }),
  choice({
    id: 'averages',
    label: 'Averages',
    help: 'Sweeps that are combined. Four times as many halve the noise, but changes take longer to show.',
    default: '16',
    options: options({ '4': '4', '8': '8', '16': '16', '32': '32', '64': '64', '128': '128' }),
  }),
  choice({
    id: 'memoryDepth',
    label: 'Memory depth',
    help: 'Samples in one sweep. With more of them they are closer together, so a slow time base still shows fast details. 8M needs the other channel off.',
    default: '4000',
    options: options({
      '4000': '4K',
      '40000': '40K',
      '400000': '400K',
      '4000000': '4M',
      '8000000': '8M',
    }),
  }),
  toggle({
    id: 'generatorOn',
    label: 'Generator on',
    help: 'Sends the test signal to the GEN OUT socket.',
    default: false,
  }),
  choice({
    id: 'generatorShape',
    label: 'Generator waveform',
    help: 'A sine is a single pure tone. The other shapes contain many.',
    default: 'sine',
    options: options({
      sine: 'Sine',
      square: 'Square',
      triangle: 'Triangle',
      ramp: 'Ramp',
      exponential: 'EXP',
      noise: 'Noise',
      dc: 'DC',
    }),
  }),
  number({
    id: 'generatorFrequency',
    label: 'Generator frequency',
    help: 'Repetitions per second. We hear about 20 Hz to 20 kHz.',
    unit: 'Hz',
    default: 1000,
    min: 0.1,
    max: 25e6,
    scale: 'log',
  }),
  number({
    id: 'generatorAmplitude',
    label: 'Generator amplitude',
    help: 'From the lowest to the highest point, with nothing connected. A 50 Ω load halves it.',
    unit: 'V',
    default: 1,
    min: 0.01,
    max: 7,
    scale: 'linear',
  }),
  number({
    id: 'generatorOffset',
    label: 'Generator offset',
    help: 'Moves the whole waveform up or down.',
    unit: 'V',
    default: 0,
    min: -3.5,
    max: 3.5,
    scale: 'linear',
  }),
  number({
    id: 'generatorDuty',
    label: 'Generator duty',
    help: 'The part of each cycle that a square wave is high, or that an exponential wave rises.',
    unit: '%',
    default: 50,
    min: 1,
    max: 99,
    scale: 'linear',
  }),
  choice({
    id: 'generatorMode',
    label: 'Generator mode',
    help: 'AM makes the signal louder and softer in step with a second, slower wave: tremolo. FM moves its pitch up and down: vibrato. Burst sends a few cycles and then rests.',
    default: 'continuous',
    options: options({ continuous: 'Steady', am: 'AM', fm: 'FM', burst: 'Burst' }),
  }),
  choice({
    id: 'modulationShape',
    label: 'Modulation waveform',
    help: 'The shape that the loudness or the pitch follows.',
    default: 'sine',
    options: options({ sine: 'Sine', square: 'Square', triangle: 'Triangle', ramp: 'Ramp' }),
  }),
  number({
    id: 'modulationFrequency',
    label: 'Modulation frequency',
    help: 'How many times per second the loudness or the pitch goes up and down.',
    unit: 'Hz',
    default: 5,
    min: 0.1,
    max: 20_000,
    scale: 'log',
  }),
  number({
    id: 'modulationDepth',
    label: 'AM depth',
    help: 'At 100 % the signal fades to nothing. The loudest moment always has the set amplitude.',
    unit: '%',
    default: 100,
    min: 0,
    max: 100,
    scale: 'linear',
  }),
  number({
    id: 'modulationDeviation',
    label: 'FM deviation',
    help: 'How far the frequency moves up and down from the one that is set.',
    unit: 'Hz',
    default: 50,
    min: 0.1,
    max: 1e6,
    scale: 'log',
  }),
  number({
    id: 'burstCycles',
    label: 'Burst cycles',
    help: 'Whole cycles in one burst.',
    unit: '',
    default: 5,
    min: 1,
    max: 100_000,
    scale: 'log',
  }),
  choice({
    id: 'burstSource',
    label: 'Burst source',
    help: 'Internal repeats the burst by itself. Manual sends one each time you press the Burst key.',
    default: 'internal',
    options: options({ internal: 'Internal', manual: 'Manual' }),
  }),
  number({
    id: 'burstPeriod',
    label: 'Burst period',
    help: 'Time from one burst to the next.',
    unit: 's',
    default: 10e-3,
    min: 1e-6,
    max: 1000,
    scale: 'log',
  }),
  number({
    id: 'burstCount',
    label: 'Bursts sent',
    help: 'How often the Burst key has sent a burst.',
    unit: '',
    default: 0,
    min: 0,
    max: 1e9,
    scale: 'linear',
  }),
];

const text = (value: ParamValue | undefined) => String(value);
const amount = (value: ParamValue | undefined) => Number(value);

function scopeDevices(params: Record<string, ParamValue>): ModelDevice[] {
  const input = (key: 'ch1' | 'ch2'): ModelDevice => ({
    id: key,
    model: 'scope_input',
    terminals: [key, `${key}Ground`],
    params: {
      attenuation: Number(text(params[`${key}ProbeSwitch`])),
      compensation: amount(params[`${key}Compensation`]),
      coupling: Object.keys(COUPLING).indexOf(text(params[`${key}Coupling`])),
    },
  });
  const shape = text(params.generatorShape);
  const flat = shape === 'dc';
  const mode = text(params.generatorMode);
  const repeats = text(params.burstSource) === 'internal';
  return [
    input('ch1'),
    input('ch2'),
    {
      id: 'generator',
      model: 'function_generator',
      terminals: ['generator', 'generatorGround'],
      params: {
        shape: { sine: 0, square: 4, triangle: 2, ramp: 3, noise: 5, exponential: 7 }[shape] ?? 0,
        frequency: amount(params.generatorFrequency),
        // The panel shows peak to peak, as the Hantek does.
        amplitude: flat ? 0 : amount(params.generatorAmplitude) / 2,
        offset: amount(params.generatorOffset),
        duty: amount(params.generatorDuty) / 100,
        on: params.power === true && params.generatorOn === true,
        modulation: { am: 1, fm: 2 }[mode] ?? 0,
        mod_shape: ['sine', 'square', 'triangle', 'ramp'].indexOf(text(params.modulationShape)),
        mod_frequency: amount(params.modulationFrequency),
        mod_depth: amount(params.modulationDepth) / 100,
        deviation: amount(params.modulationDeviation),
        burst: mode !== 'burst' ? 0 : repeats ? 1 : 2,
        burst_cycles: Math.round(amount(params.burstCycles)),
        burst_period: amount(params.burstPeriod),
        burst_trigger: amount(params.burstCount),
        output_resistance: 50,
      },
    },
    {
      id: 'calibrator',
      model: 'function_generator',
      terminals: ['calibrator', 'generatorGround'],
      params: {
        shape: 1,
        frequency: 1000,
        // From 0 to 5 V.
        amplitude: 2.5,
        offset: 2.5,
        on: params.power === true,
        output_resistance: 1000,
      },
    },
  ];
}

const socket = (
  id: string,
  label: string,
  x: number,
  optional = true,
  y = 5,
): TerminalDefinition => ({ id, label, at: { x, y }, leaves: 'down', optional });

/** Sizes of the front panels, in the units that their drawings use. */
const SCOPE = { width: 1590, height: 750 };
const SUPPLY = { width: 950, height: 1680 };
const METER = { width: 760, height: 1500 };

type Size = { width: number; height: number };
/** A place on a face, from its position on a drawing of the given size. */
const on = ({ width, height }: Size, x: number, y: number) => ({ x: x / width, y: y / height });

/** Sizes of the drawings of the simpler models. */
const POCKET_SCOPE = { width: 1200, height: 760 };
const TWO_CHANNEL_SCOPE = { width: 1300, height: 720 };
const ADAPTER = { width: 560, height: 760 };
const ADJUSTABLE_SUPPLY = { width: 1000, height: 1120 };
const BARGAIN_METER = { width: 700, height: 1260 };
const HANDHELD_METER = { width: 720, height: 1440 };

const BLACK = '#1c1d1f';
const RED = '#d3202c';
const aspect = ({ width, height }: Size) => width / height;

const onFace = (size: { width: number; height: number }) => (x: number, y: number) => ({
  x: x / size.width,
  y: y / size.height,
});
const [onScope, onSupply, onMeter] = [onFace(SCOPE), onFace(SUPPLY), onFace(METER)];

export const oscilloscope: PartDefinition = {
  type: 'hantek-dso2d15',
  name: 'Oscilloscope (Hantek DSO2D15)',
  prefix: 'Scope',
  category: 'instrument',
  keywords: [
    'scope',
    'waveform',
    'dso',
    'signal',
    'generator',
    'function generator',
    'fft',
    'probe',
  ],
  terminals: [
    socket('ch1', 'CH1 probe tip', -7),
    socket('ch1Ground', 'CH1 ground clip', -5),
    socket('ch2', 'CH2 probe tip', -2),
    socket('ch2Ground', 'CH2 ground clip', 0),
    socket('generator', 'GEN OUT', 4),
    socket('generatorGround', 'GEN OUT ground', 6),
    socket('calibrator', 'Probe adjustment signal', 8),
  ],
  params: scopeParams,
  symbol: { bounds: { x: -9, y: -5, width: 18, height: 10 }, strokes: [] },
  face: {
    aspect: SCOPE.width / SCOPE.height,
    width: { default: 30, min: 16, max: 80 },
    sockets: {
      ch1: {
        at: onScope(1041, 660),
        lead: 'probe',
        connector: 'bnc',
        color: '#f2d21b',
        switch: 'ch1ProbeSwitch',
      },
      ch1Ground: { at: onScope(1041, 660), lead: 'clip', connector: 'bnc', color: '#1c1d1f' },
      ch2: {
        at: onScope(1210, 660),
        lead: 'probe',
        connector: 'bnc',
        color: '#8fd42c',
        switch: 'ch2ProbeSwitch',
      },
      ch2Ground: { at: onScope(1210, 660), lead: 'clip', connector: 'bnc', color: '#1c1d1f' },
      generator: { at: onScope(1387, 660), lead: 'clip', connector: 'bnc', color: '#d3202c' },
      generatorGround: { at: onScope(1387, 660), lead: 'clip', connector: 'bnc', color: '#1c1d1f' },
      calibrator: { at: onScope(1508, 640) },
    },
  },
  models: {
    pocket: {
      aspect: aspect(POCKET_SCOPE),
      width: { default: 17, min: 10, max: 50 },
      sockets: {
        ch1: { at: on(POCKET_SCOPE, 1005, 640), lead: 'probe', color: '#f2d21b' },
        ch1Ground: { at: on(POCKET_SCOPE, 1005, 640), lead: 'clip', color: BLACK },
      },
    },
    twoChannel: {
      aspect: aspect(TWO_CHANNEL_SCOPE),
      width: { default: 25, min: 14, max: 70 },
      sockets: {
        ch1: { at: on(TWO_CHANNEL_SCOPE, 870, 620), lead: 'probe', color: '#f2d21b' },
        ch1Ground: { at: on(TWO_CHANNEL_SCOPE, 870, 620), lead: 'clip', color: BLACK },
        ch2: { at: on(TWO_CHANNEL_SCOPE, 1015, 620), lead: 'probe', color: '#8fd42c' },
        ch2Ground: { at: on(TWO_CHANNEL_SCOPE, 1015, 620), lead: 'clip', color: BLACK },
        calibrator: { at: on(TWO_CHANNEL_SCOPE, 1215, 610) },
      },
    },
  },
  explanation: {
    summary: 'Draws voltage over time, so you can see what a signal looks like.',
    howItWorks:
      'The scope measures the voltage between the probe tip and the ground clip, and draws it from left to right. The trigger starts each drawing at the same point of the signal, so a repeating wave stands still. It also has a signal generator, which gives a circuit something to work on.',
    inDepth:
      'Each input is 1 MΩ in parallel with 13 pF, and the probe adds its own load, so measuring changes the circuit a little. A 10X probe loads it ten times less. All ground clips are connected to each other and to mains earth. Clipping one to a point that is not at earth potential shorts that point to earth, which has destroyed many circuits and scopes. Here you can try it safely.',
  },
  simulation: {
    kind: 'devices',
    earthed: ['ch1Ground', 'ch2Ground', 'generatorGround'],
    devices: scopeDevices,
  },
};

export const powerSupply: PartDefinition = {
  type: 'korad-u202',
  name: 'Power supply (Korad U202)',
  prefix: 'PSU',
  category: 'instrument',
  keywords: ['psu', 'supply', 'dc', 'voltage source', 'battery', 'current limit', 'korad'],
  terminals: [
    socket('plus', 'Output +', -2, false),
    socket('minus', 'Output −', 0, false),
    socket('earth', 'GND (mains earth)', 3),
  ],
  params: [
    power,
    number({
      id: 'voltage',
      label: 'Voltage',
      help: 'The voltage the supply tries to hold.',
      unit: 'V',
      default: 5,
      min: 0,
      max: 30,
      scale: 'linear',
    }),
    number({
      id: 'currentLimit',
      label: 'Current limit',
      help: 'The most current the supply lets through. Set it a little above what the circuit needs, and a mistake cannot burn much.',
      unit: 'A',
      default: 0.1,
      min: 0,
      max: 5.1,
      scale: 'linear',
    }),
    toggle({
      id: 'ocp',
      label: 'OCP',
      help: 'Over-current protection. Switches the output off when the current limit is reached, instead of holding the current there.',
      default: false,
    }),
    toggle({
      id: 'on',
      label: 'Output on',
      help: 'Connects the set voltage to the output terminals.',
      default: false,
    }),
  ],
  symbol: { bounds: { x: -4, y: -7, width: 8, height: 12 }, strokes: [] },
  face: {
    aspect: SUPPLY.width / SUPPLY.height,
    width: { default: 12, min: 7, max: 30 },
    sockets: {
      plus: { at: onSupply(425, 1562), lead: 'plug', color: '#d3202c' },
      minus: { at: onSupply(620, 1562), lead: 'plug', color: '#1c1d1f' },
      earth: { at: onSupply(815, 1562), lead: 'plug', color: '#16b96b' },
    },
  },
  models: {
    adapter: {
      aspect: aspect(ADAPTER),
      width: { default: 7, min: 4, max: 18 },
      sockets: {
        plus: { at: on(ADAPTER, 230, 742), lead: 'clip', color: RED },
        minus: { at: on(ADAPTER, 330, 742), lead: 'clip', color: BLACK },
      },
    },
    adjustable: {
      aspect: aspect(ADJUSTABLE_SUPPLY),
      width: { default: 13, min: 7, max: 32 },
      sockets: {
        minus: { at: on(ADJUSTABLE_SUPPLY, 590, 960), lead: 'plug', color: BLACK },
        plus: { at: on(ADJUSTABLE_SUPPLY, 830, 960), lead: 'plug', color: RED },
      },
    },
  },
  explanation: {
    summary: 'Gives a circuit a steady voltage and limits the current it can take.',
    howItWorks:
      'You set two limits, and the circuit decides which one matters. Normally the supply holds the voltage and the circuit takes the current it needs (CV, constant voltage). If the circuit wants more than the current limit, the supply lowers the voltage until the current just fits (CC, constant current).',
    inDepth:
      'The output floats: neither + nor − is connected to earth until you link one to GND. That lets you use it as a positive or a negative supply, or stack two. The green GND post is mains earth, the same point as the ground clips of a scope. A capacitor across the output holds charge, so a short circuit first draws a brief pulse well above the limit.',
  },
  simulation: {
    kind: 'devices',
    earthed: ['earth'],
    devices: (params) => [
      {
        id: 'output',
        model: 'bench_supply',
        terminals: ['plus', 'minus'],
        params: {
          voltage: amount(params.voltage),
          current_limit: amount(params.currentLimit),
          ocp: params.ocp === true,
          on: params.power === true && params.on === true,
        },
      },
    ],
  },
};

export const multimeter: PartDefinition = {
  type: 'multimeter',
  name: 'Multimeter',
  prefix: 'DMM',
  category: 'instrument',
  keywords: ['dmm', 'voltmeter', 'ammeter', 'meter', 'measure', 'volts', 'amps', 'current'],
  terminals: [
    socket('amps', 'A socket', -2, true, 6),
    socket('common', 'COM socket', 0, true, 6),
    socket('volts', 'V socket', 2, true, 6),
  ],
  params: [
    power,
    choice({
      id: 'mode',
      label: 'Mode',
      help: 'What the display shows. DC is the steady part, AC the changing part.',
      default: 'dcVolts',
      options: options({ dcVolts: 'V DC', acVolts: 'V AC', dcAmps: 'A DC', acAmps: 'A AC' }),
    }),
  ],
  symbol: { bounds: { x: -3, y: -6, width: 6, height: 12 }, strokes: [] },
  face: {
    aspect: METER.width / METER.height,
    width: { default: 8, min: 5, max: 24 },
    sockets: {
      amps: { at: onMeter(180, 1290), lead: 'probe', color: '#e2672a' },
      common: { at: onMeter(380, 1290), lead: 'probe', color: '#1c1d1f' },
      volts: { at: onMeter(580, 1290), lead: 'probe', color: '#d3202c' },
    },
  },
  models: {
    bargain: {
      aspect: aspect(BARGAIN_METER),
      width: { default: 8, min: 5, max: 24 },
      sockets: {
        amps: { at: on(BARGAIN_METER, 150, 1100), lead: 'probe', color: '#e2672a' },
        common: { at: on(BARGAIN_METER, 350, 1100), lead: 'probe', color: BLACK },
        volts: { at: on(BARGAIN_METER, 550, 1100), lead: 'probe', color: RED },
      },
    },
    handheld: {
      aspect: aspect(HANDHELD_METER),
      width: { default: 8, min: 5, max: 24 },
      sockets: {
        amps: { at: on(HANDHELD_METER, 160, 1250), lead: 'probe', color: '#e2672a' },
        common: { at: on(HANDHELD_METER, 360, 1250), lead: 'probe', color: BLACK },
        volts: { at: on(HANDHELD_METER, 560, 1250), lead: 'probe', color: RED },
      },
    },
  },
  explanation: {
    summary: 'Reads one voltage or current as a number.',
    howItWorks:
      'For voltage, connect V and COM across a component: the meter hardly loads the circuit. For current, break the circuit and let it flow through the meter, into A and out of COM.',
    inDepth:
      'The V socket is 10 MΩ to COM. The A socket is a very low resistance to COM, whatever the dial says. Leaving the lead in A and touching a supply with it is a short circuit, and is what the fuse is for. AC readings are true RMS of the part that changes, so a sine of 1 V peak reads 0.707 V.',
  },
  simulation: {
    kind: 'devices',
    earthed: [],
    devices: (): ModelDevice[] => [
      {
        id: 'volts',
        model: 'voltmeter',
        terminals: ['volts', 'common'],
        params: { input_resistance: 10e6 },
      },
      {
        id: 'amps',
        model: 'ammeter',
        terminals: ['amps', 'common'],
        params: { burden: 0.05, fuse_rating: 10 },
      },
    ],
  },
};
