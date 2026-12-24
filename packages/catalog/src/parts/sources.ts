import { WAVE_PARAMS } from '../drawn-wave.ts';
import { fromModel } from '../models.ts';
import type { PartDefinition } from '../types.ts';
import { acrossBounds, acrossTerminals, circle } from './shared.ts';

const terminals = acrossTerminals({ id: 'plus', label: 'Plus' }, { id: 'minus', label: 'Minus' });

export const battery: PartDefinition = {
  type: 'battery',
  name: 'Battery',
  prefix: 'BT',
  category: 'power',
  isSupply: true,
  keywords: ['cell', '9 v', 'supply', 'source', 'dc'],
  terminals,
  ...fromModel('battery', {
    voltage: { label: 'Voltage', help: 'The voltage with nothing connected.', range: [1, 48] },
    internal_resistance: {
      label: 'Internal resistance',
      help: 'Makes the voltage sag under load, and limits the current of a short circuit.',
      range: [0.01, 100],
    },
  }),
  symbol: {
    bounds: acrossBounds,
    conductors: [
      { d: 'M-2 0H-.6', from: 'plus' },
      { d: 'M2 0H.6', from: 'minus' },
    ],
    strokes: [
      { d: 'M-.6 -.7V.7M.2 -.7V.7' },
      { d: 'M-.2 -.35V.35M.6 -.35V.35', weight: 'heavy' },
      { d: 'M-1.4 -.6H-1M-1.2 -.8V-.4', weight: 'fine' },
    ],
  },
  label: ['voltage'],
  explanation: {
    summary: 'Keeps a steady voltage between plus and minus, and sags a little under load.',
    howItWorks:
      'Chemistry pushes current out of the plus side. The internal resistance takes some of the voltage: a 9 V battery with 1 Ω that delivers 1 A has only 8 V left.',
    inDepth:
      'Internal resistance rises as a battery empties and as it gets cold. Some guitarists like the sag of a tired battery in a distortion pedal, which is an audible effect of exactly this resistance.',
  },
};

export const voltageSource: PartDefinition = {
  type: 'voltage-source',
  name: 'Ideal voltage source',
  prefix: 'V',
  category: 'power',
  isSupply: true,
  keywords: ['dc', 'supply', 'rail', 'reference'],
  terminals,
  ...fromModel('voltage_source', {
    voltage: {
      label: 'Voltage',
      help: 'Held exactly, whatever current is drawn.',
      range: [-30, 30],
    },
  }),
  symbol: {
    bounds: acrossBounds,
    conductors: [
      { d: 'M-2 0H-.85', from: 'plus' },
      { d: 'M2 0H.85', from: 'minus' },
    ],
    strokes: [{ d: circle(0, 0, 0.85) }, { d: 'M-.55 0H-.15M-.35 -.2V.2M.15 0H.55' }],
  },
  label: ['voltage'],
  explanation: {
    summary: 'Holds an exact voltage and can deliver any current. Nothing real can do that.',
    howItWorks:
      'Use it when the supply is not what you want to study. For a supply that behaves like the one on your bench, take the bench power supply.',
    inDepth:
      'Its internal resistance is only a milliohm, so a short circuit draws thousands of amperes, and two of them in parallel with different voltages fight each other just as hard. Real supplies limit their current for that reason.',
  },
};

export const currentSource: PartDefinition = {
  type: 'current-source',
  name: 'Ideal current source',
  prefix: 'I',
  category: 'power',
  keywords: ['dc', 'bias', 'constant current'],
  terminals: acrossTerminals({ id: 'from', label: 'In' }, { id: 'to', label: 'Out' }),
  ...fromModel('current_source', {
    current: {
      label: 'Current',
      help: 'Pushed out of the arrow side, whatever voltage that takes.',
      range: [1e-6, 1],
    },
  }),
  symbol: {
    bounds: acrossBounds,
    conductors: [
      { d: 'M-2 0H-.85', from: 'from' },
      { d: 'M2 0H.85', from: 'to' },
    ],
    strokes: [{ d: circle(0, 0, 0.85) }, { d: 'M-.5 0H.5M.2 -.28L.5 0L.2 .28' }],
  },
  label: ['current'],
  explanation: {
    summary: 'Pushes an exact current through whatever is connected to it.',
    howItWorks:
      'The voltage becomes whatever is needed for that current. Through 1 kΩ, 1 mA makes 1 V.',
    inDepth:
      'It is the counterpart of the voltage source, with infinite internal resistance. With nothing connected, the current has nowhere to go and the circuit has no solution. A transistor with a fixed base voltage comes close to a real one.',
  },
};

export const signalSource: PartDefinition = {
  type: 'signal-source',
  name: 'Signal source',
  prefix: 'SIG',
  category: 'audio',
  keywords: ['function generator', 'sine', 'ac', 'tone', 'oscillator', 'test signal', 'noise'],
  terminals: acrossTerminals({ id: 'out', label: 'Signal' }, { id: 'ref', label: 'Return' }),
  ...fromModel(
    'function_generator',
    {
      shape: {
        kind: 'choice',
        label: 'Shape',
        help: 'A sine is a pure tone. Every other shape contains overtones.',
        options: ['Sine', 'Square', 'Triangle', 'Ramp', 'Pulse', 'White noise', 'Pink noise'],
      },
      frequency: {
        label: 'Frequency',
        help: 'Cycles per second. We hear from about 20 Hz to 20 kHz.',
        range: [1, 100e3],
      },
      amplitude: {
        label: 'Amplitude',
        help: 'How far the signal swings to each side.',
        range: [0, 20],
      },
      offset: {
        label: 'Offset',
        help: 'A steady voltage that the signal rides on.',
        range: [-20, 20],
      },
      output_resistance: {
        label: 'Output resistance',
        help: 'Makes the signal smaller when something draws current from it.',
        range: [0.1, 100e3],
      },
    },
    { hide: ['seed', ...WAVE_PARAMS] },
  ),
  symbol: {
    bounds: acrossBounds,
    conductors: [
      { d: 'M-2 0H-.85', from: 'out' },
      { d: 'M2 0H.85', from: 'ref' },
    ],
    strokes: [{ d: circle(0, 0, 0.85) }, { d: 'M-.5 0C-.35 -.6 -.15 -.6 0 0S.35 .6 .5 0' }],
  },
  label: ['frequency', 'amplitude'],
  // Noise has no frequency.
  labelFor: ({ shape }) => [shape === 5 || shape === 6 ? 'shape' : 'frequency', 'amplitude'],
  explanation: {
    summary: 'Produces a test tone of any pitch, size and shape.',
    howItWorks:
      'It stands in for whatever your circuit will listen to: a guitar, a music player or a microphone. With one pure tone going in, everything else that comes out was added by the circuit.',
    inDepth:
      'Its output resistance forms a voltage divider with whatever it drives. Set it to a few ohms for an amplifier output, 50 Ω for a bench generator and several kilohms for a guitar pickup. A sweep moves the frequency steadily, which shows the response of a filter in one pass.',
  },
};
