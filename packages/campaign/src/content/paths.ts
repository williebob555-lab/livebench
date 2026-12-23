import type { Path } from '../model/types.ts';

/** Open together after the introduction. None of them needs another. */
export const paths: Path[] = [
  {
    id: 'power',
    sign: { x: -15, y: 10 },
    mask: '#5c1a20',
    title: 'Power',
    promise: 'Turn a wall outlet into clean, steady voltage.',
    build: 'A regulated bench supply',
  },
  {
    id: 'tone',
    sign: { x: -15, y: -13 },
    mask: '#123c6b',
    title: 'Filters and tone',
    promise: 'Decide which frequencies get through.',
    build: 'A tone stack with bass and treble',
  },
  {
    id: 'amplifiers',
    sign: { x: 8.5, y: -14.5 },
    mask: '#10502f',
    title: 'Amplifiers',
    promise: 'Make small signals big without spoiling them.',
    build: 'A headphone amplifier',
  },
  {
    id: 'distortion',
    sign: { x: 13.5, y: -9.5 },
    mask: '#43216b',
    title: 'Distortion',
    promise: 'Spoil them on purpose, and choose how.',
    build: 'An overdrive pedal',
  },
  {
    id: 'speakers',
    sign: { x: 17, y: 13 },
    mask: '#1a1a1c',
    title: 'Speakers',
    promise: 'Move air with the power you have.',
    build: 'A two-way speaker with its own amplifier',
  },
];
