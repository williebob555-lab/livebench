import { expect, test } from 'vitest';
import { bandsOf, DIGIT_COLORS } from './bands.ts';

const names = [
  'black',
  'brown',
  'red',
  'orange',
  'yellow',
  'green',
  'blue',
  'violet',
  'grey',
  'white',
];
const read = (ohms: number) =>
  bandsOf(ohms).colors.map((color) => {
    const digit = (DIGIT_COLORS as readonly string[]).indexOf(color);
    return names[digit] ?? (color === '#c8a04a' ? 'gold' : 'silver');
  });

test('common values have the rings printed in every textbook', () => {
  expect(read(1000)).toEqual(['brown', 'black', 'red', 'gold']);
  expect(read(4700)).toEqual(['yellow', 'violet', 'red', 'gold']);
  expect(read(330)).toEqual(['orange', 'orange', 'brown', 'gold']);
  expect(read(1e6)).toEqual(['brown', 'black', 'green', 'gold']);
  expect(read(68)).toEqual(['blue', 'grey', 'black', 'gold']);
});

test('small values use gold and silver as multipliers', () => {
  expect(read(4.7)).toEqual(['yellow', 'violet', 'gold', 'gold']);
  expect(read(0.22)).toEqual(['red', 'red', 'silver', 'gold']);
});

test('values with three figures get a fifth ring', () => {
  expect(read(49900)).toEqual(['yellow', 'white', 'white', 'red', 'brown']);
  expect(read(1010)).toEqual(['brown', 'black', 'brown', 'brown', 'brown']);
});

test('values that round up to the next decade stay valid', () => {
  expect(read(99900)).toHaveLength(5);
  expect(read(999.99)).toHaveLength(4);
});
