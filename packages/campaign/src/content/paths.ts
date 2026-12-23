import type { Path } from '../model/types.ts';

/** Open together after the introduction. None of them needs another. */
export const paths: Path[] = [
  {
    id: 'power',
    sign: { x: -25.5, y: -1.4 },
    color: '#e5574c',
    title: 'Power',
    promise: 'Turn a wall outlet into clean, steady voltage.',
    build: 'A regulated bench supply',
  },
  {
    id: 'tone',
    sign: { x: -21, y: -14.5 },
    color: '#4a9bea',
    title: 'Filters and tone',
    promise: 'Decide which frequencies get through.',
    build: 'A tone stack with bass and treble',
  },
  {
    id: 'amplifiers',
    sign: { x: 18.5, y: -18.5 },
    color: '#3dbb74',
    title: 'Amplifiers',
    promise: 'Make small signals big without spoiling them.',
    build: 'A headphone amplifier',
  },
  {
    id: 'distortion',
    sign: { x: 24.5, y: -14 },
    color: '#a96df0',
    title: 'Distortion',
    promise: 'Spoil them on purpose, and choose how.',
    build: 'An overdrive pedal',
  },
  {
    id: 'speakers',
    sign: { x: 21, y: 16 },
    color: '#eba83c',
    title: 'Speakers',
    promise: 'Move air with the power you have.',
    build: 'A two-way speaker with its own amplifier',
  },
  {
    id: 'logic',
    sign: { x: -14.5, y: 25.6 },
    color: '#ee7fb4',
    title: 'Digital logic',
    promise: 'Decide, remember and count with yes and no.',
    build: 'A sequencer with eight steps',
  },
];
