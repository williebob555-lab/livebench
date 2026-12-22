import type { Path } from '../model/types.ts';

/** Open together after the introduction. None of them needs another. */
export const paths: Path[] = [
  {
    id: 'power',
    title: 'Power',
    promise: 'Turn a wall outlet into clean, steady voltage.',
    build: 'A regulated bench supply',
  },
  {
    id: 'tone',
    title: 'Filters and tone',
    promise: 'Decide which frequencies get through.',
    build: 'A tone stack with bass and treble',
  },
  {
    id: 'amplifiers',
    title: 'Amplifiers',
    promise: 'Make small signals big without spoiling them.',
    build: 'A headphone amplifier',
  },
  {
    id: 'distortion',
    title: 'Distortion',
    promise: 'Spoil them on purpose, and choose how.',
    build: 'An overdrive pedal',
  },
  {
    id: 'speakers',
    title: 'Speakers',
    promise: 'Move air with the power you have.',
    build: 'A two-way speaker with its own amplifier',
  },
];
