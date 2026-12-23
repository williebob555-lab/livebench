import type { MeterLimits } from '@livebench/catalog';
import { expect, test } from 'vitest';
import { type MeterUnit, meterReading } from './reading.ts';

const limits: MeterLimits = { model: 'bench', digits: 4, accuracy: 0, maxOhms: 40e6, modes: [] };
const show = (value: number, l = limits, unit: MeterUnit = 'V') => {
  const { digits, prefix } = meterReading(value, l, 'part', unit);
  return digits + prefix;
};

test('shows the digits the meter has, in a fitting range', () => {
  expect([9, 12.3456, 230.04, -0.05, 0].map((v) => show(v))).toEqual([
    '9.000',
    '12.35',
    '230.0',
    '\u221250.00m',
    '0.000',
  ]);
});

test('stops at the smallest step of its lowest range', () => {
  expect(show(-0.5e-6)).toBe('0.000');
  expect(show(0.00123456)).toBe('1.23m');
  expect(show(4.2e-6, limits, 'A')).toBe('4.2µ');
  expect(show(-3e-12, limits, 'A')).toBe('0.000');
  expect(show(0.00123456, { ...limits, digits: 3 })).toBe('1.2m');
});

test('shows ohms with the prefixes of large values', () => {
  const ohms = (value: number) => show(value, limits, 'Ω');
  expect([0.02, 4.7, 470, 4700, 1e6, 9.99e6, 41e6, Number.POSITIVE_INFINITY].map(ohms)).toEqual([
    '0.0',
    '4.7',
    '470.0',
    '4.700k',
    '1.000M',
    '9.990M',
    'OLM',
    'OLM',
  ]);
});

test('a less accurate meter is off by a fixed amount within its limit', () => {
  const poor = { ...limits, digits: 6, accuracy: 0.01 };
  const value = Number(show(10, poor));
  expect(Math.abs(value - 10)).toBeLessThanOrEqual(0.1);
  expect(value).not.toBe(10);
  expect(show(10, poor)).toBe(show(10, poor));
});
