import type { MeterLimits } from '@livebench/catalog';
import { expect, test } from 'vitest';
import { meterReading } from './reading.ts';

const limits: MeterLimits = { model: 'bench', digits: 4, accuracy: 0, modes: [] };
const show = (value: number, l = limits) => {
  const { digits, prefix } = meterReading(value, l, 'part');
  return digits + prefix;
};

test('shows the digits the meter has, in a fitting range', () => {
  expect([9, 12.3456, 230.04, -0.05, 4.2e-6, 0].map((v) => show(v))).toEqual([
    '9.000',
    '12.35',
    '230.0',
    '\u221250.00m',
    '4.200µ',
    '0.000',
  ]);
});

test('does not show rounding of the simulation, or a negative zero', () => {
  expect(show(-3e-12)).toBe('0.000');
});

test('a less accurate meter is off by a fixed amount within its limit', () => {
  const poor = { ...limits, digits: 6, accuracy: 0.01 };
  const value = Number(show(10, poor));
  expect(Math.abs(value - 10)).toBeLessThanOrEqual(0.1);
  expect(value).not.toBe(10);
  expect(show(10, poor)).toBe(show(10, poor));
});
