import { fromModel } from '../models.ts';
import type { PartDefinition } from '../types.ts';
import { acrossBounds, plainEnds } from './shared.ts';

const humps = (x: number, side: 1 | -1, starts = [-1.2, -0.6, 0, 0.6], step = 0.6) =>
  starts
    .map((y) => `C${x + side * 0.7} ${y} ${x + side * 0.7} ${y + step} ${x} ${y + step}`)
    .join('');

export const transformer: PartDefinition = {
  type: 'transformer',
  name: 'Transformer',
  prefix: 'T',
  category: 'passive',
  keywords: ['isolation', 'mains', 'output transformer', 'ratio', 'winding'],
  terminals: [
    { id: 'p1', label: 'Primary, dot', at: { x: -2, y: -2 }, leaves: 'left' },
    { id: 'p2', label: 'Primary', at: { x: -2, y: 2 }, leaves: 'left' },
    { id: 's1', label: 'Secondary, dot', at: { x: 2, y: -2 }, leaves: 'right' },
    { id: 's2', label: 'Secondary', at: { x: 2, y: 2 }, leaves: 'right' },
  ],
  ...fromModel('transformer', { ratio: { label: 'Turns ratio', range: [0.05, 100] } }),
  symbol: {
    bounds: { x: -2, y: -2.5, width: 4, height: 5 },
    conductors: [
      { d: `M-2 -2H-1V-1.2${humps(-1, 1)}V2H-2`, from: 'p1', to: 'p2' },
      { d: `M2 -2H1V-1.2${humps(1, -1)}V2H2`, from: 's1', to: 's2' },
    ],
    strokes: [
      { d: 'M-.14 -1.4V1.4M.14 -1.4V1.4' },
      { d: 'M-1.45 -1.5h.01M1.45 -1.5h.01', weight: 'heavy' },
    ],
  },
  explanation: {
    summary: 'Passes AC from one winding to another through a magnetic core, changing its voltage.',
    howItWorks:
      'The voltages have the same ratio as the numbers of turns, and the currents the inverse ratio. DC does not pass. The dots mark ends that are positive at the same time.',
    inDepth:
      'It also transforms resistance, by the square of the turns ratio. That is how an 8 Ω speaker looks like several kΩ to a tube. Bass needs the most magnetic flux, so small transformers saturate on low notes first. Leakage inductance limits the treble.',
  },
};

export const centerTappedTransformer: PartDefinition = {
  type: 'transformer-center-tapped',
  name: 'Center-tapped transformer',
  prefix: 'T',
  category: 'passive',
  keywords: ['dual supply', 'full wave', 'push pull', 'ratio', 'winding', 'mains'],
  terminals: [
    { id: 'p1', label: 'Primary, dot', at: { x: -2, y: -2 }, leaves: 'left' },
    { id: 'p2', label: 'Primary', at: { x: -2, y: 2 }, leaves: 'left' },
    { id: 's1', label: 'Secondary, dot', at: { x: 2, y: -2 }, leaves: 'right' },
    { id: 'ct', label: 'Center tap', at: { x: 2, y: 0 }, leaves: 'right' },
    { id: 's2', label: 'Secondary', at: { x: 2, y: 2 }, leaves: 'right' },
  ],
  ...fromModel('transformer_center_tapped', {
    ratio: { label: 'Turns ratio', range: [0.05, 100] },
  }),
  symbol: {
    bounds: { x: -2, y: -2.5, width: 4, height: 5 },
    conductors: [
      { d: `M-2 -2H-1V-1.2${humps(-1, 1)}V2H-2`, from: 'p1', to: 'p2' },
      { d: `M2 -2H1V-1.2${humps(1, -1, [-1.2, -0.6])}`, from: 's1', to: 'ct' },
      { d: 'M2 0H1', from: 'ct' },
      { d: `M2 2H1V1.2${humps(1, -1, [1.2, 0.6], -0.6)}`, from: 's2', to: 'ct' },
    ],
    strokes: [
      { d: 'M-.14 -1.4V1.4M.14 -1.4V1.4' },
      { d: 'M-1.45 -1.5h.01M1.45 -1.5h.01', weight: 'heavy' },
    ],
  },
  explanation: {
    summary: 'A transformer with a connection in the middle of its secondary winding.',
    howItWorks:
      'Measured from the middle, the two ends are equal and opposite. With the middle at ground, two diodes make a full-wave rectifier, and four make a positive and a negative supply.',
    inDepth:
      'It is also the heart of the push-pull output stage in tube amplifiers, where each half of the winding serves one tube and the steady currents cancel in the core. The turns ratio here counts the whole secondary, so each half gives half the voltage.',
  },
};

export const loudspeaker: PartDefinition = {
  type: 'loudspeaker',
  name: 'Loudspeaker driver',
  prefix: 'LS',
  category: 'audio',
  keywords: ['speaker', 'woofer', 'driver', '8 ohm', 'sound', 'cone'],
  terminals: [
    { id: 'plus', label: 'Plus', at: { x: -2, y: -1 }, leaves: 'left' },
    { id: 'minus', label: 'Minus', at: { x: -2, y: 1 }, leaves: 'left' },
  ],
  ...fromModel(
    'speaker',
    {
      re: { label: 'Coil resistance (Re)', range: [2, 64] },
      fs: { label: 'Resonance (Fs)', range: [15, 2000] },
      power_rating: { label: 'Power rating', range: [0.1, 500] },
    },
    { hide: ['level'] },
  ),
  symbol: {
    bounds: { x: -2, y: -2, width: 4, height: 4 },
    conductors: [{ d: 'M-2 -1H-.7V1H-2', from: 'plus', to: 'minus' }],
    strokes: [
      { d: 'M-1 -.6H-.3V.6H-1Z', fill: 'body' },
      { d: 'M-.3 -.6L.7 -1.5V1.5L-.3 .6Z', fill: 'body' },
      { d: 'M1.1 -.6Q1.4 0 1.1 .6M1.5 -1Q1.95 0 1.5 1', weight: 'fine' },
    ],
  },
  explanation: {
    summary: 'A coil in a magnet moves a cone, and the cone moves the air.',
    howItWorks:
      'Current through the voice coil makes a force. The rated 8 Ω is only a rough average: the real impedance changes with frequency and has a high peak at the resonance of the cone.',
    inDepth:
      'The moving coil also works as a generator, and the voltage it makes opposes the drive. That is the origin of the resonance peak, and why an amplifier with low output resistance damps the cone. The behaviour at low frequencies follows from the Thiele-Small parameters. You hear the sound pressure of a driver through your own speakers, unless the circuit has a speaker output. Then you hear only what that is connected to.',
  },
};

export const fuse: PartDefinition = {
  type: 'fuse',
  name: 'Fuse',
  prefix: 'F',
  category: 'electromechanical',
  keywords: ['protection', 'overcurrent', 'safety'],
  terminals: plainEnds,
  ...fromModel('fuse', {
    rating: { label: 'Rating', help: 'The current it carries without melting.', range: [0.05, 20] },
    slow: {
      kind: 'switch',
      label: 'Slow-blow',
      help: 'Rides out the surge when a transformer or a large capacitor is switched on.',
    },
  }),
  symbol: {
    bounds: acrossBounds,
    conductors: [{ d: 'M-2 0H2', from: 'a', to: 'b' }],
    strokes: [{ d: 'M-1.1 -.4H1.1V.4H-1.1Z', fill: 'body' }],
  },
  label: ['rating'],
  explanation: {
    summary: 'A thin wire that melts when too much current flows, before something else does.',
    howItWorks:
      'Current heats the wire. A little over the rating it takes minutes to melt, and at ten times the rating a few milliseconds.',
    inDepth:
      'What counts is the energy, which is proportional to the square of the current times the time. Transformers and large capacitors draw a surge when switched on, so they need a slow type. A fuse protects against fire. It is far too slow to save a transistor.',
  },
};

export const lamp: PartDefinition = {
  type: 'lamp',
  name: 'Lamp',
  prefix: 'LA',
  category: 'electromechanical',
  keywords: ['bulb', 'incandescent', 'light', 'filament', 'dim bulb'],
  isHeater: true,
  terminals: plainEnds,
  ...fromModel('lamp', {
    voltage: { label: 'Rated voltage', range: [1.5, 240] },
    power: { label: 'Rated power', range: [0.1, 100] },
  }),
  symbol: {
    bounds: acrossBounds,
    conductors: [{ d: 'M-2 0H-.75Q-.3 0 -.2 -.3Q0 -.75 .2 -.3Q.3 0 .75 0H2', from: 'a', to: 'b' }],
    strokes: [{ d: 'M-.8 0A.8 .8 0 1 0 .8 0A.8 .8 0 1 0 -.8 0Z', fill: 'body' }],
    lights: [{ at: { x: 0, y: -0.1 }, radius: 3.6, reading: 'brightness', color: '#ffb45a' }],
  },
  explanation: {
    summary: 'A wire so hot that it glows.',
    howItWorks:
      'Cold, the filament has about a tenth of its hot resistance. When switched on it draws a surge, warms up in milliseconds, and settles.',
    inDepth:
      'Because its resistance rises with the current, a lamp evens currents out. Early Hewlett-Packard audio oscillators used one to hold their level steady. A lamp in series with a repaired amplifier limits the damage if there is still a fault.',
  },
};
