import type { SoundSide } from '@livebench/protocol';
import type {
  FaceDefinition,
  NumberParam,
  PartDefinition,
  SymbolDefinition,
  TerminalDefinition,
} from '../types.ts';

// The parts that join a circuit to this computer's sound.

/**
 * The devices are 320 units wide, and this tall. Their two sockets are in a strip at the bottom,
 * where the components in packages/audio draw them.
 */
const face = (height: number, signal: string): FaceDefinition => ({
  aspect: 320 / height,
  width: { default: 16, min: 11, max: 32 },
  sockets: {
    [signal]: {
      at: { x: 130 / 320, y: 1 - 20 / height },
      lead: 'clip',
      color: 'var(--channel-4)',
    },
    ref: { at: { x: 286 / 320, y: 1 - 20 / height }, lead: 'clip', color: 'var(--voltage-zero)' },
  },
});

const icon = (...paths: string[]): SymbolDefinition => ({
  bounds: { x: -3, y: -2, width: 6, height: 4 },
  strokes: paths.map((d) => ({ d })),
});

const source: TerminalDefinition[] = [
  { id: 'out', label: 'Signal', at: { x: 3, y: -1 }, leaves: 'right' },
  { id: 'ref', label: 'Ground', at: { x: 3, y: 1 }, leaves: 'right' },
];

const fullScale = (help: string, value: number): NumberParam => ({
  kind: 'number',
  id: 'full_scale',
  label: 'Loudest sound',
  help,
  unit: 'V',
  default: value,
  min: 1e-4,
  max: 100,
  scale: 'log',
});

const sourceResistance = (value: number): NumberParam => ({
  kind: 'number',
  id: 'output_resistance',
  label: 'Source resistance',
  help: 'What the signal has to pass inside the source. The circuit should have at least ten times more, or the signal gets weaker.',
  unit: 'Ω',
  default: value,
  min: 0.1,
  max: 1e6,
  scale: 'log',
  series: 'E24',
  advanced: true,
});

export const audioInput: PartDefinition = {
  type: 'audio-input',
  name: 'Microphone input',
  prefix: 'MIC',
  category: 'audio',
  keywords: ['mic', 'line in', 'record', 'voice', 'guitar', 'live', 'sound card'],
  terminals: source,
  params: [
    fullScale('The peak voltage when the microphone is as loud as it can get.', 0.02),
    {
      kind: 'choice',
      id: 'channel',
      label: 'Channel',
      help: 'Which side of a stereo input to use.',
      default: 'both',
      options: [
        { value: 'both', label: 'Both' },
        { value: 'left', label: 'Left' },
        { value: 'right', label: 'Right' },
      ],
      session: true,
    },
    sourceResistance(150),
  ],
  symbol: icon(
    'M-.7 -.9V-.2A.7 .7 0 0 0 .7 -.2V-.9A.7 .7 0 0 0 -.7 -.9Z',
    'M-1.3 -.3A1.3 1.3 0 0 0 1.3 -.3',
    'M0 1V1.8M-.7 1.8H.7',
  ),
  face: face(322, 'out'),
  explanation: {
    summary: 'Your real microphone or line input, as a small live voltage in the circuit.',
    howItWorks:
      'Sound moves the microphone, and the microphone makes a voltage that follows it. That voltage is tiny, about 20 mV here at most, so it needs a preamplifier before anything loud can happen. A microphone cannot be slowed down: when time does not run at normal speed, the last two seconds repeat.',
    inDepth:
      'The part is an ideal voltage source behind a resistance. A dynamic microphone gives about 1 to 5 mV in normal speech from 150 to 600 Ω, an electret capsule 5 to 20 mV from about 2 kΩ, and a line output around 1 V from 100 to 1000 Ω. Set level and resistance to imitate each. An input impedance of ten times the source loses only 0.8 dB. Samples arrive at 48 kHz, so nothing above 24 kHz enters the circuit.',
  },
  simulation: {
    kind: 'model',
    model: 'audio_input',
    sound: (params) => ({ kind: 'input', side: params.channel as SoundSide }),
  },
};

export const audioFile: PartDefinition = {
  type: 'audio-file',
  name: 'Audio file player',
  prefix: 'FILE',
  category: 'audio',
  keywords: ['music', 'song', 'wav', 'mp3', 'flac', 'play', 'recording', 'line'],
  terminals: source,
  params: [
    {
      kind: 'file',
      id: 'file',
      label: 'File',
      help: 'The recording to play. It starts when the simulation starts.',
      default: '',
      fileType: 'Audio files',
      extensions: ['wav', 'flac', 'mp3', 'm4a', 'aac', 'ogg', 'aif', 'aiff'],
      session: true,
    },
    fullScale('The peak voltage when the recording is as loud as it can get.', 1),
    {
      kind: 'switch',
      id: 'repeat',
      label: 'Repeat',
      help: 'Starts again from the beginning when the recording ends.',
      default: true,
      session: true,
    },
    {
      kind: 'choice',
      id: 'channel',
      label: 'Channel',
      help: 'Which side of a stereo recording to use.',
      default: 'both',
      options: [
        { value: 'both', label: 'Both' },
        { value: 'left', label: 'Left' },
        { value: 'right', label: 'Right' },
      ],
      session: true,
    },
    sourceResistance(100),
  ],
  symbol: icon('M-2.2 -1.6H2.2V1.6H-2.2Z', 'M-.7 -.9L1 0L-.7 .9Z'),
  face: face(224, 'out'),
  explanation: {
    summary: 'Plays a recording into the circuit, like a phone or CD player plugged into it.',
    howItWorks:
      'Each sample of the file becomes a voltage. At 1 V this is a line level signal, strong enough for a power amplifier but far too strong for a microphone preamplifier. Because the file belongs to simulated time, it slows down, stops and runs backwards together with the circuit.',
    inDepth:
      'Consumer line level is −10 dBV, which is 0.316 V RMS. Professional line level is +4 dBu, or 1.23 V RMS with peaks above 10 V. A player has a low output resistance, about 100 Ω, so an ordinary cable of a few hundred pF does not dull the treble. The file is converted to 48 kHz once, and every rewind replays exactly the same samples.',
  },
  simulation: {
    kind: 'model',
    model: 'audio_input',
    sound: (params) => ({
      kind: 'file',
      path: params.file as string,
      side: params.channel as SoundSide,
      repeat: params.repeat as boolean,
    }),
  },
};

export const audioOutput: PartDefinition = {
  type: 'audio-output',
  name: 'Speaker output',
  prefix: 'OUT',
  category: 'audio',
  keywords: ['headphones', 'listen', 'hear', 'sound card', 'line out', 'loudspeaker', 'monitor'],
  terminals: [
    { id: 'in', label: 'Signal', at: { x: -3, y: -1 }, leaves: 'left' },
    { id: 'ref', label: 'Ground', at: { x: -3, y: 1 }, leaves: 'left' },
  ],
  params: [
    {
      kind: 'number',
      id: 'full_scale',
      label: 'Full loudness at',
      help: 'The peak voltage that plays as loud as your volume allows. Raise it to listen to a power amplifier.',
      unit: 'V',
      default: 1,
      min: 1e-3,
      max: 200,
      scale: 'log',
    },
    {
      kind: 'choice',
      id: 'side',
      label: 'Side',
      help: 'Which of your speakers plays this. Use two outputs for stereo.',
      default: 'both',
      options: [
        { value: 'both', label: 'Both' },
        { value: 'left', label: 'Left' },
        { value: 'right', label: 'Right' },
      ],
      session: true,
    },
    {
      kind: 'switch',
      id: 'muted',
      label: 'Mute',
      help: 'Silences this output without changing the circuit.',
      default: false,
      session: true,
    },
    {
      kind: 'number',
      id: 'input_resistance',
      label: 'Input resistance',
      help: 'How much this output loads the circuit. Use 8 Ω to stand in for a loudspeaker.',
      unit: 'Ω',
      default: 10_000,
      min: 1,
      max: 1e7,
      scale: 'log',
      series: 'E24',
      advanced: true,
    },
  ],
  symbol: icon(
    'M-1.8 -.6H-.9L.2 -1.5V1.5L-.9 .6H-1.8Z',
    'M.9 -.7A1 1 0 0 1 .9 .7',
    'M1.5 -1.3A1.9 1.9 0 0 1 1.5 1.3',
  ),
  face: face(338, 'in'),
  explanation: {
    summary: 'Lets you hear a voltage in the circuit through your own speakers or headphones.',
    howItWorks:
      'It works like the line input of a stereo: it listens to the voltage and takes almost no current. When time slows down the pitch falls, and when time runs backwards so does the sound. Your ears and speakers are protected, because a limiter holds back anything too loud, and DC is removed.',
    inDepth:
      'The voltage is limited to 24 kHz, sampled at 48 kHz, scaled so that the chosen voltage is full scale, and sent through a high-pass at 8 Hz, a loudness limit and a peak limiter. The bench still shows the true voltage, so clipping and DC stay visible even when you cannot hear them. A real 8 Ω loudspeaker is not a plain resistor: use the loudspeaker part to see its impedance rise at resonance.',
  },
  simulation: {
    kind: 'model',
    model: 'audio_output',
    sound: (params) => ({
      kind: 'output',
      side: params.side as SoundSide,
      muted: params.muted as boolean,
    }),
  },
};
