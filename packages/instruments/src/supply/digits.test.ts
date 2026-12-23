import { expect, test } from 'vitest';
import { KNOB_DIGITS, nextDigit, type SupplyKnob } from './digits.ts';
import { displayText } from './reading.ts';

const settings = { power: true, voltage: 5, currentLimit: 0.05, ocp: false, on: true };

test('a press goes down to the lowest digit and back to the highest', () => {
  for (const knob of Object.keys(KNOB_DIGITS) as SupplyKnob[]) {
    const all = KNOB_DIGITS[knob];
    expect(all.map((digit) => nextDigit(knob, digit))).toEqual([...all.slice(1), all[0]]);
  }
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
