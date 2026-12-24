import type { LessonPlace } from '../model/types.ts';

/**
 * Where lessons lie on the skill tree, and which skills they help with. The tag of a lesson hangs on
 * the first of these. Lessons that are planned have their place here already, and appear by
 * themselves once the lessons module has them.
 */
export const lessonPlaces: LessonPlace[] = [
  {
    id: 'way-back',
    at: { x: 1, y: 22.5 },
    for: ['close-the-loop'],
  },
  {
    id: 'ohms-law',
    at: { x: -3.75, y: 17.1 },
    for: ['set-the-current'],
  },
  {
    id: 'led-and-resistor',
    at: { x: 3.75, y: 16.1 },
    for: ['set-the-current', 'a-gate-decides', 'running-lights', 'build-sequencer'],
  },
  {
    id: 'split-the-voltage',
    at: { x: -3.25, y: 11.7 },
    for: ['split-the-voltage', 'clear-the-mud'],
  },
  {
    id: 'waves',
    at: { x: -2.2, y: 4.1 },
    for: ['let-the-music-through'],
  },
  {
    id: 'distortion',
    at: { x: 5.95, y: -9.5 },
    for: ['gain-you-can-trust', 'make-it-bigger', 'push-harder', 'build-headphone-amp'],
  },
  {
    id: 'capacitor',
    at: { x: -3.95, y: 8.1 },
    for: ['let-the-music-through'],
  },
  {
    id: 'filters',
    at: { x: 5.55, y: 7.6 },
    for: [
      'let-the-music-through',
      'keep-it-steady',
      'take-the-edge-off',
      'clear-the-mud',
      'turn-it-to-taste',
      'build-tone-stack',
      'make-it-bigger',
      'push-harder',
      'build-headphone-amp',
      'bend-it-softly',
      'glow',
      'build-overdrive',
      'save-the-tweeter',
      'the-worn-print',
    ],
  },
  {
    id: 'power',
    at: { x: -13.75, y: 3.5 },
    for: ['hold-a-voltage', 'build-bench-supply'],
  },
  {
    id: 'diode',
    at: { x: -7.25, y: 5.1 },
    for: ['one-way-only', 'build-sequencer'],
  },
  {
    id: 'smoothing',
    at: { x: -19.75, y: -3.2 },
    for: ['fill-the-gaps', 'keep-it-steady', 'build-bench-supply'],
  },
  {
    id: 'zener',
    at: { x: -10, y: 8 },
    for: ['hold-a-voltage'],
  },
  {
    id: 'feedback',
    at: { x: -19.75, y: 6.5 },
    for: ['build-bench-supply', 'gain-you-can-trust'],
  },
  {
    id: 'regulator',
    at: { x: -25.75, y: 2 },
    for: ['build-bench-supply', 'gain-you-can-trust'],
  },
  {
    id: 'transistor-switch',
    at: { x: 0.25, y: -4.5 },
    for: ['small-moves-big', 'build-bench-supply', 'which-leg-is-which'],
  },
  {
    id: 'op-amp',
    at: { x: 5.45, y: -3.5 },
    for: ['gain-you-can-trust', 'build-headphone-amp', 'bend-it-softly', 'build-powered-speaker'],
  },
  {
    id: 'half-supply',
    at: { x: 3.75, y: -15.5 },
    for: ['build-headphone-amp', 'build-overdrive'],
  },
  {
    id: 'current-limit',
    at: { x: -30.75, y: 2.4 },
    for: ['build-bench-supply'],
  },
  {
    id: 'transistor-amplifier',
    at: { x: -0.5, y: -10.5 },
    for: ['make-it-bigger', 'made-to-measure'],
  },
  {
    id: 'strong-and-weak',
    at: { x: 5.75, y: -11.5 },
    for: ['push-harder'],
  },
  {
    id: 'push-pull',
    at: { x: 5.5, y: -21.5 },
    for: ['build-headphone-amp', 'push-and-pull', 'build-powered-speaker'],
  },
  {
    id: 'unknown-parts',
    at: { x: -2.75, y: -15.5 },
    for: ['which-leg-is-which', 'the-worn-print', 'made-to-measure'],
  },
  {
    id: 'coil',
    at: { x: -12.25, y: -9 },
    for: ['find-the-note'],
  },
  {
    id: 'two-filters',
    at: { x: -3.1, y: -2.75 },
    for: ['take-the-edge-off', 'clear-the-mud', 'save-the-tweeter', 'share-the-work'],
  },
  {
    id: 'knobs',
    at: { x: -9.75, y: -5.75 },
    for: ['turn-it-to-taste', 'build-tone-stack', 'build-overdrive', 'build-sequencer'],
  },
  {
    id: 'clipping',
    at: { x: 5.25, y: -1 },
    for: ['clip-the-tops', 'clip-one-side'],
  },
  {
    id: 'soft-clipping',
    at: { x: 15, y: -2 },
    for: ['bend-it-softly', 'build-overdrive'],
  },
  {
    id: 'tube',
    at: { x: 21, y: -6 },
    for: ['glow'],
  },
  {
    id: 'speaker',
    at: { x: 5.25, y: 1.7 },
    for: ['save-the-tweeter', 'what-a-speaker-asks', 'push-and-pull'],
  },
  {
    id: 'crossover',
    at: { x: 13.25, y: 4 },
    for: ['share-the-work', 'build-powered-speaker'],
  },
  {
    id: 'gates',
    at: { x: -13.25, y: 9.65 },
    for: ['a-gate-decides'],
  },
  {
    id: 'timing',
    at: { x: -22.75, y: 12.7 },
    for: ['a-clock-you-can-hear', 'one-press-one-step', 'build-sequencer'],
  },
  {
    id: 'flip-flop',
    at: { x: -13.5, y: 18.1 },
    for: ['one-press-one-step', 'one-octave-down'],
  },
  {
    id: 'decoder',
    at: { x: -29.25, y: 14.5 },
    for: ['running-lights', 'a-wave-from-bits', 'build-sequencer'],
  },
  {
    id: 'bits-to-voltage',
    at: { x: -29, y: 21.1 },
    for: ['a-wave-from-bits'],
  },
];
