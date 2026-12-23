import { expect, test } from 'vitest';
import { formatFixed, SteadyReadings } from './steady.ts';

const steady = (value: number) => ({ now: value, mean: value, rms: Math.abs(value) });
const plain = (text: string) => text.replaceAll('\u202f', ' ');

test('numbers keep their width', () => {
  expect(plain(formatFixed(3.3, 'V'))).toBe('3.30 V');
  expect(plain(formatFixed(12, 'V'))).toBe('12.0 V');
  expect(plain(formatFixed(0.15, 'A'))).toBe('150 mA');
  expect(plain(formatFixed(-0.005, 'A'))).toBe('−5.00 mA');
  expect(plain(formatFixed(0, 'V'))).toBe('0 V');
});

test('a value between two digits does not flicker', () => {
  const display = new SteadyReadings();
  const shown = new Set(
    Array.from({ length: 40 }, (_, index) =>
      display.line('a', steady(3.295 + (index % 2 ? 0.004 : -0.004)), 'V'),
    ),
  );
  expect(shown.size).toBe(1);
});

test('a real change is shown at once, and a slow one is followed', () => {
  const display = new SteadyReadings();
  display.line('a', steady(1), 'V');
  expect(plain(display.line('a', steady(5), 'V'))).toBe('5.00 V');
  for (let look = 0; look < 30; look += 1) display.line('a', steady(5.2), 'V');
  expect(plain(display.line('a', steady(5.2), 'V'))).toBe('5.20 V');
});

test('what is left over from calculating reads as zero', () => {
  const display = new SteadyReadings();
  expect(plain(display.line('v', steady(5e-10), 'V'))).toBe('0 V');
  expect(plain(display.line('i', steady(-7.97e-11), 'A'))).toBe('0 A');
});

test('the line for an alternating signal stays once it is there', () => {
  const display = new SteadyReadings();
  expect(display.reading('a', steady(2), 'V').swing).toBeUndefined();
  const wave = { now: 0, mean: 0, rms: 1.5 };
  expect(display.reading('a', wave, 'V').swing).toBeUndefined();
  for (let look = 0; look < 4; look += 1) display.reading('a', wave, 'V');
  expect(plain(display.reading('a', wave, 'V').swing ?? '')).toBe('~1.50 V');
  expect(plain(display.reading('a', steady(2), 'V').swing ?? '')).toBe('~0 V');
});
