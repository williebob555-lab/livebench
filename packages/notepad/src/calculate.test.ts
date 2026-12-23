import { expect, test } from 'vitest';
import { calculate } from './calculate.ts';
import { copyText, formatResult } from './format.ts';

/** What stands beside the last line of a page. */
function last(page: string): string {
  const result = calculate(page).at(-1);
  if (result?.kind === 'value') return formatResult(result.quantity).replaceAll('\u202f', ' ');
  return result?.kind === 'problem' ? result.mark : '';
}

test.each([
  ['4k7', '4.7 k'],
  ['4k7Ω', '4.7 kΩ'],
  ['10u', '10 µ'],
  ['2.2 kΩ', '2.2 kΩ'],
  ['4,7 kohm', '4.7 kΩ'],
  ['2R2', '2.2 Ω'],
  ['3V3', '3.3 V'],
  ['100nf', '100 nF'],
  ['1meg', '1 M'],
  ['20ma * 5', '100 mA'],
])('reads the value %s', (line, result) => expect(last(line)).toBe(result));

test.each([
  ['2 + 3 * 4', '14'],
  ['351 * 352', '123552'],
  ['0.1 + 0.2', '0.3'],
  ['2^-1', '0.5'],
  ['-2^2', '-4'],
  ['2^3^2', '512'],
  ['(1 + 2', '3'],
  ['5 * 3 =', '15'],
  ['sqrt(16) + √9', '7'],
  ['dB(10)', '20'],
  ['log(1000)', '3'],
  ['10%', '0.1'],
])('calculates %s', (line, result) => expect(last(line).replace('\u2212', '-')).toBe(result));

test.each([
  ['9V / 4.7kΩ', '1.91489 mA'],
  ['9V - 0.7', '8.3 V'],
  ['(9V - 2V) / 20mA', '350 Ω'],
  ['(5V)² / 100Ω', '250 mW'],
  ['1 / (2π * 10kΩ * 100nF)', '159.155 Hz'],
  ['1 / (2π √(10mH * 100nF))', '5.03292 kHz'],
  ['10kΩ || 10kΩ', '5 kΩ'],
  ['10k || 10k', '5 k'],
  ['9V * 10kΩ / (10kΩ + 20kΩ)', '3 V'],
  ['1 / 50Hz', '20 ms'],
  ['100µF * 10V', '1 mC'],
])('knows the unit of %s', (line, result) => expect(last(line)).toBe(result));

test('a name keeps its value for the lines below, and its letter says what it is', () => {
  expect(last('R = 10k\nC = 100n\n1/(2πRC)')).toBe('159.155 Hz');
  expect(last('L = 10m\nC = 100n\n1/(2π√LC)')).toBe('5.03292 kHz');
  expect(last('R = 10k\n1/(2πRC)')).toBe('RC?');
  expect(last('R = 10k\nC = 100n\n1/(2π R C)')).toBe('159.155 Hz');
  expect(last('Vin = 12\nR1 = 10k\nR2 = 5k\nVin R2 / (R1 + R2)')).toBe('4 V');
  expect(last('gain = 20\ngain * 50mV')).toBe('1 V');
  expect(last('R = 1k\nR = 2k\nR')).toBe('2 kΩ');
  expect(last('f = 1k\n1/(2f)')).toBe('500 µs');
  expect(last('V = 9V\n5V')).toBe('5 V');
});

test('a name from above is never taken for a unit without a word', () => {
  expect(last('R = 10k\n2 R')).toBe('20 kΩ');
  expect(last('R = 10k\nC = 100n\n1/(2 R C)')).toBe('500 Hz');
  expect(last('I = 20m\nR = 1k\nI^2 R')).toBe('400 mW');
  expect(last('I = 20m\nR = 1k\nI^2R')).toBe('400 mW');
  expect(last('V = 3V\nR = 1k\nV^2 / R')).toBe('9 mW');
  // These could be either.
  for (const name of ['V', 'A', 'W', 's', 'm']) expect(last(`${name} = 3\n2 ${name}`)).toBe('?');
  expect(last('R = 10k\n2R')).toBe('?');
  // These could not.
  expect(last('m = 3\n20mA')).toBe('20 mA');
  expect(last('2 V')).toBe('2 V');
  expect(last('47R')).toBe('47 Ω');
});

test.each([
  ['1,000', '1000'],
  ['10,000 * 2', '20000'],
  ['1,234,567', '1.234567 M'],
  ['1,000.5', '1000.5'],
  ['4,7k', '4.7 k'],
  ['0,001', '0.001'],
  ['1,0000', '1'],
])('reads the comma in %s', (line, result) => expect(last(line)).toBe(result));

test('a label may stand before a calculation', () => {
  expect(last('cut-off: 2 * 50Hz')).toBe('100 Hz');
});

test.each([
  '',
  'Buy more 10k resistors',
  'R1 10k',
  '9 V battery',
  '- check the diode',
  'Low-pass filter',
  '2N3904',
  '100 uF 25 V',
  '3 of 5 work',
  "Don't touch!",
  '10k +',
  'https://example.org/1',
])('leaves the note %j alone', (line) => expect(last(line)).toBe(''));

test('says what is wrong with a calculation', () => {
  const problem = (page: string) => {
    const result = calculate(page).at(-1);
    return result?.kind === 'problem' ? result.text : null;
  };
  expect(problem('9V / Rx')).toContain('No line above gives Rx a value');
  expect(problem('9V + 10kΩ')).toBe('V and Ω cannot be added or compared.');
  expect(problem('1 / 0')).toBe('This divides by zero.');
  expect(problem('sqrt(-1)')).toBe('The result is not a number, or it is too large.');
});

test('copies characters that other programs understand', () => {
  const [result] = calculate('-4.7kΩ');
  expect(result?.kind === 'value' && copyText(result.quantity)).toBe('-4.7 kΩ');
});
