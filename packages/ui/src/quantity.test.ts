import { expect, test } from 'vitest';
import { formatQuantity, parseQuantity } from './quantity.ts';

test.each([
  [4700, 'Ω', '4.7 kΩ'],
  [1e-7, 'F', '100 nF'],
  [999.96, 'Ω', '1 kΩ'],
  [1000, 'Ω', '1 kΩ'],
  [0, 'V', '0 V'],
  [-0.0123, 'A', '−12.3 mA'],
  [1e-6, 'F', '1 µF'],
  [1e-3, 'F', '1000 µF'],
  [4.7e-3, 'F', '4700 µF'],
  [3e-18, 'A', '0.003 fA'],
  [5, '', '5'],
])('formats %s %s as %s', (value, unit, text) => {
  expect(formatQuantity(value, unit).replaceAll('\u202f', ' ')).toBe(text);
});

test.each([
  ['4.7k', 'Ω', 4700],
  ['4k7', 'Ω', 4700],
  ['4,7 kΩ', 'Ω', 4700],
  ['1,000', 'Ω', 1000],
  ['-1,000,000.5 V', 'V', -1000000.5],
  ['4,700k', 'Ω', 4.7e6],
  ['0,001', 'F', 0.001],
  [',5', 'V', 0.5],
  ['2R2', 'Ω', 2.2],
  ['10 kohm', 'Ω', 10000],
  ['1meg', 'Ω', 1e6],
  ['1M', 'Ω', 1e6],
  ['1m', 'Ω', 1e-3],
  ['100n', 'F', 1e-7],
  ['100nF', 'F', 1e-7],
  ['0.1uF', 'F', 1e-7],
  ['10f', 'F', 1e-14],
  ['2F', 'F', 2],
  ['1e-6', 'F', 1e-6],
  ['1 kHz', 'Hz', 1000],
  ['-12 V', 'V', -12],
  ['20 mA', 'A', 0.02],
])('reads %s in %s', (text, unit, value) => {
  expect(parseQuantity(text, unit)).toBe(value);
});

test.each(['', 'abc', '4..7', '4x7', 'k', '1 2k3k'])('rejects %j', (text) => {
  expect(parseQuantity(text, 'Ω')).toBeNull();
});

test('reads back what it formats', () => {
  for (const value of [1, 33, 4.7e3, 6.8e-9, 2.2e6, 1e-12]) {
    expect(parseQuantity(formatQuantity(value, 'F'), 'F')).toBe(value);
  }
});
