import { expect, test } from 'vitest';
import { KNOB_DIGITS, nextDigit, type SupplyKnob, turned } from './digits.ts';
import { displayText } from './reading.ts';

const settings = { power: true, voltage: 5, currentLimit: 0.05, ocp: false, on: true };

test('a press goes down to the lowest digit and back to the highest', () => {
  for (const knob of Object.keys(KNOB_DIGITS) as SupplyKnob[]) {
    const all = KNOB_DIGITS[knob];
    expect(all.map((digit) => nextDigit(knob, digit))).toEqual([...all.slice(1), all[0]]);
  }
});

test('turning a digit past 9 carries into the next one, and below 0 borrows from it', () => {
  const volts = (value: number, by: number) => turned(value, by, 0.01, 0, 30);
  const amps = (value: number, by: number) => turned(value, by, 0.001, 0, 5);
  expect([volts(9, 1), volts(19.5, 1), volts(4.95, 0.1), volts(9.99, 0.01)]).toEqual([
    10, 20.5, 5.05, 10,
  ]);
  expect([volts(10, -1), volts(5.05, -0.1), volts(10, -0.01)]).toEqual([9, 4.95, 9.99]);
  expect([amps(0.95, 0.1), amps(0.999, 0.001), amps(1, -0.001)]).toEqual([1.05, 1, 0.999]);
  // Several steps at once, and the ends of the range.
  expect([volts(8, 3), volts(25, 10), volts(5, -10)]).toEqual([11, 30, 0]);
});

test('while a digit is being set, the display shows the setting and not the output', () => {
  const limiting = { state: 'cc', volts: 1.234, amps: 0.05 } as const;
  expect(displayText(settings, limiting, null)[0]).toBe('1.23');
  expect(displayText(settings, limiting, 'coarse')[0]).toBe('05.00');
  expect(displayText(settings, limiting, 'fine')[0]).toBe('05.00');
  expect(displayText({ ...settings, currentLimit: 2 }, limiting, 'current')).toEqual([
    '1.23',
    '2.0000',
    '0.06',
  ]);
});
