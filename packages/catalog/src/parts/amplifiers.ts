import { fromModel } from '../models.ts';
import { dualInLine } from '../packages.ts';
import type { PartDefinition } from '../types.ts';

/** The others hold two amplifiers. Only the first one is simulated. */
const isSingle = (preset: string) => preset === '' || preset === 'LM741';

export const opamp: PartDefinition = {
  type: 'opamp',
  name: 'Op-amp',
  prefix: 'U',
  category: 'integrated',
  keywords: ['operational amplifier', 'gain', 'buffer', 'preamp', 'filter', 'mixer'],
  terminals: [
    { id: 'in+', label: 'Input +', at: { x: -3, y: 1 }, leaves: 'left' },
    { id: 'in-', label: 'Input −', at: { x: -3, y: -1 }, leaves: 'left' },
    { id: 'out', label: 'Output', at: { x: 3, y: 0 }, leaves: 'right' },
    { id: 'v+', label: 'Supply +', at: { x: 0, y: -3 }, leaves: 'up' },
    { id: 'v-', label: 'Supply −', at: { x: 0, y: 3 }, leaves: 'down' },
  ],
  ...fromModel('opamp', {
    gain_bandwidth: { label: 'Gain × bandwidth', range: [1e4, 1e8] },
    slew_rate: { label: 'Slew rate', range: [1e5, 1e8] },
  }),
  symbol: {
    bounds: { x: -3, y: -3, width: 6, height: 6 },
    conductors: [
      { d: 'M-3 1H-2', from: 'in+' },
      { d: 'M-3 -1H-2', from: 'in-' },
      { d: 'M0 -3V-1.18', from: 'v+' },
      { d: 'M0 3V1.18', from: 'v-' },
      { d: 'M3 0H2.2', from: 'out' },
    ],
    strokes: [
      { d: 'M-2 -2.25L2.2 0L-2 2.25Z', fill: 'body' },
      { d: 'M-1.7 -1H-1.2M-1.7 1H-1.2M-1.45 .75V1.25' },
    ],
  },
  packageFor: (_, preset = '') => {
    // Power amplifiers have many staggered legs that do not fit into a breadboard.
    if (preset === 'LM3886' || preset === 'TDA2030') return undefined;
    return isSingle(preset)
      ? dualInLine([null, 'in-', 'in+', 'v-', null, 'out', 'v+', null])
      : dualInLine(['out', 'in-', 'in+', 'v-', null, null, null, 'v+']);
  },
  explanation: {
    summary: 'Amplifies the difference between its two inputs enormously. Feedback tames it.',
    howItWorks:
      'The output moves until both inputs are at the same voltage, as long as some of the output is fed back to the − input. Two resistors in that path set the gain exactly. Without feedback the output slams against one of the supplies.',
    inDepth:
      'The gain without feedback is 100 000 or more at low frequencies and falls by ten for each tenfold rise in frequency. The product of gain and bandwidth is constant: 3 MHz with a gain of 100 leaves 30 kHz. The slew rate limits how fast the output can move, which distorts loud high notes. The output cannot quite reach the supplies, and when it tries, the wave is clipped.',
  },
};

export const triode: PartDefinition = {
  type: 'triode',
  name: 'Triode tube',
  prefix: 'V',
  category: 'audio',
  keywords: ['valve', 'tube', 'guitar amp', 'warm', 'vacuum'],
  terminals: [
    { id: 'plate', label: 'Plate', at: { x: 0, y: -2 }, leaves: 'up' },
    { id: 'grid', label: 'Grid', at: { x: -2, y: 0 }, leaves: 'left' },
    { id: 'cathode', label: 'Cathode', at: { x: 0, y: 2 }, leaves: 'down' },
  ],
  ...fromModel('triode', { mu: { label: 'Amplification (µ)', range: [5, 120] } }),
  symbol: {
    bounds: { x: -2, y: -2, width: 4, height: 4 },
    conductors: [
      { d: 'M0 -2V-.8', from: 'plate' },
      { d: 'M-2 0H-.85', from: 'grid' },
      { d: 'M0 2V.8', from: 'cathode' },
    ],
    strokes: [
      { d: 'M-1.6 0A1.6 1.6 0 1 0 1.6 0A1.6 1.6 0 1 0 -1.6 0Z', weight: 'fine' },
      { d: 'M-.75 -.8H.75', weight: 'heavy' },
      { d: 'M-.75 0H-.45M-.15 0H.15M.45 0H.75' },
      { d: 'M-.7 1.05Q-.7 .8 -.45 .8H.45Q.7 .8 .7 1.05', weight: 'heavy' },
    ],
  },
  explanation: {
    summary: 'The original amplifier. A voltage on its grid controls the current through a vacuum.',
    howItWorks:
      'The hot cathode gives off electrons, which the positive plate attracts. The grid between them is kept a volt or two negative and holds some of them back. Small changes on the grid give large changes at the plate.',
    inDepth:
      'The current follows roughly the 3/2 power of the plate voltage plus µ times the grid voltage. That gentle curve adds mostly second harmonics, which the ear finds pleasant. When the grid goes positive it draws current and loads the stage before it. That is a large part of how an overdriven guitar amplifier sounds.',
  },
};

export const pentode: PartDefinition = {
  type: 'pentode',
  name: 'Pentode tube',
  prefix: 'V',
  category: 'audio',
  keywords: ['valve', 'tube', 'power tube', 'guitar amp', 'el34', '6l6', 'el84', 'output'],
  terminals: [
    { id: 'plate', label: 'Plate', at: { x: 0, y: -2 }, leaves: 'up' },
    { id: 'screen', label: 'Screen', at: { x: 2, y: 0 }, leaves: 'right' },
    { id: 'grid', label: 'Control grid', at: { x: -2, y: 0 }, leaves: 'left' },
    { id: 'cathode', label: 'Cathode', at: { x: 0, y: 2 }, leaves: 'down' },
  ],
  ...fromModel('pentode', { max_plate_power: { label: 'Plate power rating', range: [1, 50] } }),
  symbol: {
    bounds: { x: -2, y: -2, width: 4, height: 4 },
    conductors: [
      { d: 'M0 -2V-1', from: 'plate' },
      { d: 'M2 0H1.2V-.15H.85', from: 'screen' },
      { d: 'M-2 0H-1.2V.35H-.85', from: 'grid' },
      { d: 'M0 2V.85', from: 'cathode' },
    ],
    strokes: [
      { d: 'M-1.6 0A1.6 1.6 0 1 0 1.6 0A1.6 1.6 0 1 0 -1.6 0Z', weight: 'fine' },
      { d: 'M-.75 -1H.75', weight: 'heavy' },
      { d: 'M-.75 -.6H-.45M-.15 -.6H.15M.45 -.6H.75', weight: 'fine' },
      { d: 'M-.75 -.15H-.45M-.15 -.15H.15M.45 -.15H.75' },
      { d: 'M-.75 .35H-.45M-.15 .35H.15M.45 .35H.75' },
      { d: 'M-.7 1.1Q-.7 .85 -.45 .85H.45Q.7 .85 .7 1.1', weight: 'heavy' },
    ],
  },
  explanation: {
    summary: 'A tube with extra grids, for power. It drives the speaker in guitar amplifiers.',
    howItWorks:
      'The control grid steers the current as in a triode. The screen grid is kept at a high steady voltage and pulls the electrons along, so the plate voltage hardly matters any more. That gives more gain and more power.',
    inDepth:
      'Its output resistance is high, so without feedback the speaker is hardly damped and its resonance colours the sound. The distortion has more odd harmonics than that of a triode. When the plate swings very low, the screen takes over the current and can overheat, which is why guitar amplifiers put a resistor in front of it.',
  },
};
