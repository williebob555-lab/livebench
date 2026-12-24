import { copyText, formatFraction, formatResult, quantityOf } from '@livebench/formula';
import { expect, test } from 'vitest';
import { calculate, type PartValues } from './calculate.ts';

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
  expect(last('R = 10k\n1/(2πRC)')).toBe('C?');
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
  expect(problem('9V / Rx')).toContain('No line gives Rx a value');
  expect(problem('9V + 10kΩ')).toBe('V and Ω cannot be added or compared.');
  expect(problem('1 / 0')).toBe('This divides by zero.');
  expect(problem('sqrt(-1)')).toBe('The result is not a number, or it is too large.');
});

test('copies characters that other programs understand', () => {
  const [result] = calculate('-4.7kΩ');
  expect(result?.kind === 'value' && copyText(result.quantity)).toBe('-4.7 kΩ');
});

/** What stands beside each line, with the name that was solved for. */
const beside = (page: string): string[] =>
  calculate(page).map((result) => {
    switch (result.kind) {
      case 'value': {
        const { name, quantity, others = [] } = result;
        const values = [quantity, ...others].map(formatResult).join(' or ');
        return `${name ? `${name} = ` : ''}${values}`.replaceAll('\u202f', ' ');
      }
      case 'formula':
        return result.text;
      case 'choice':
        return `for ${result.names.join(', ')}?`;
      case 'check':
        return result.isEqual ? 'equal' : 'not equal';
      case 'problem':
        return result.mark;
      default:
        return '';
    }
  });

test.each([
  ['5=I(10)', 'I = 500 mA'],
  ['5 = I*10', 'I = 500 mA'],
  ['5V = I * 470Ω', 'I = 10.6383 mA'],
  ['12 = 3V', 'V = 4 V'],
  ['9V = 2V + I(470ohm)', 'I = 14.8936 mA'],
  ['12 = R || 20', 'R = 30 Ω'],
  ['2x + 3 = 7', 'x = 2'],
  ['2(x+3) = 4x', 'x = 3'],
  ['x^2 - 5x + 6 = 0', 'x = 3 or 2'],
  ['x^2 = 9', 'x = 3 or −3'],
  ['x^3 = -8', 'x = −2'],
  ['-2 = √x', '?'],
  ['5V = I(10V)', '?'],
  ['5V = 5V', 'equal'],
  ['5 = 6', 'not equal'],
])('solves %s', (line, result) => expect(beside(line)).toEqual([result]));

test.each([
  ['V=IR', 'for I, R?'],
  ['V=IR for I', 'I = V / R'],
  ['P = I^2 R for I', 'I = √(P / R)'],
  ['f = 1/(2πRC) for C', 'C = 1 / (2π f R)'],
  ['f = 1/(2π√LC) for C', 'C = 1 / (4π² f² L)'],
  ['Vout = Vin R2/(R1+R2) for R1', 'R1 = R2 (Vin − Vout) / Vout'],
  ['1/R = 1/R1 + 1/R2 for R', 'R = R1 R2 / (R1 + R2)'],
  ['X = 1/(2πfC) for C', 'C = 1 / (2π X f)'],
  ['X = 2πfL for L', 'L = X / (2π f)'],
  ['R = R1 + R2 + R3 for R3', 'R3 = R − (R1 + R2)'],
  ['y = x^3 for x', 'x = y^(1/3)'],
  ['g = b/x - (8 + c/x) for x', 'x = (b − c) / (g + 8)'],
  ['V = I R + 0.7 for I', 'I = (V − 0.7) / R'],
  ['E = ½CV² for C', 'C = 2 · E / V²'],
  ['E = 0.5CV^2 for V', 'V = √(2 · E / C)'],
  ['V = V0 exp(-t/(R C)) for t', 't = −R C ln(V / V0)'],
  ['y = x sin(x) for x', '?'],
  ['V = volume of sound', ''],
  ['R = red', ''],
])('turns %s around', (line, result) => expect(beside(line)).toEqual([result]));

test('a formula can stand above the values it uses', () => {
  expect(beside('V=IR\nV=5\nR=10')).toEqual(['I = 500 mA', '5 V', '10 Ω']);
  expect(beside('P=IV\nV=IR\nV=5\nR=10')).toEqual(['2.5 W', 'I = 500 mA', '5 V', '10 Ω']);
  expect(beside('1/(2πRC)\nR = 10k\nC = 100n')[0]).toBe('159.155 Hz');
  expect(beside('X = 1/(2πfC)\nf = 1kHz\nX = 80ohm')[0]).toBe('C = 1.98944 µF');
  // The value above wins, and one can build on the other.
  expect(beside('R = 1k\nR = R + 1k\nR * 1')).toEqual(['1 kΩ', '2 kΩ', '2 kΩ']);
  expect(beside('a = b + 1\nb = a + 1')).toEqual(['for b?', 'for a?']);
});

test('several problems on one page can use the same letters', () => {
  const page =
    '5=I(10)\n\nR = (Vbat - Vled) / I\nVbat = 9V\nVled = 2V\nI = 14mA\n\nV=IR\nV=5\nR=10';
  const results = beside(page);
  expect(results[0]).toBe('I = 500 mA');
  expect(results[2]).toBe('500 Ω');
  expect(results[7]).toBe('I = 500 mA');
  // What is missing comes from the rest of the page.
  expect(beside('R = 10k\n\nI = 2m\nR I').at(-1)).toBe('20 V');
});

test.each([
  ['1/3 + 1/6', '1/2'],
  ['1 1/2 + 3/4', '2 1/4'],
  ['1½ * 1/2', '3/4'],
  ['√(1/4)', '1/2'],
  ['-1/3', '−1/3'],
  ['1/3 * 3', null],
  // Decimals stay decimals.
  ['0.5 + 0.25', null],
])('%s is the fraction %s', (line, fraction) => {
  const [result] = calculate(line);
  if (result?.kind !== 'value') throw new Error('No value');
  expect(result.isFraction ? formatFraction(result.quantity) : null).toBe(fraction);
});

test('a fraction can have a unit', () => {
  expect(beside('1/4 W')).toEqual(['250 mW']);
  expect(beside('1 1/2 V')).toEqual(['1.5 V']);
  expect(beside('1/50 Hz')).toEqual(['20 ms']);
});

test('a letter after a number and a space is a name wherever a formula has it', () => {
  expect(beside('P = 2 V^2 / R\nV = 5\nR = 10')[0]).toBe('5 W');
  expect(beside('P = 2 V I\nV = 5\nI = 2')[0]).toBe('20 W');
  expect(beside('E = 1/2 V^2 C\nC = 1u\nV = 10')[0]).toBe('50 µJ');
  expect(beside('10 = 2 R I\nI = 1')[0]).toBe('R = 5 Ω');
  expect(beside('T = 2 R C\nT = 2m\nC = 1u')[0]).toBe('R = 1 kΩ');
  expect(beside('t = 0.7 R C for C')).toEqual(['C = t / (0.7 · R)']);
  expect(beside('V = 2 R I for I')).toEqual(['I = V / (2 · R)']);
  expect(beside('t = 5 R C')).toEqual(['for R, C?']);
  expect(beside('C = 1u\n1/(2 f C)')[1]).toBe('f?');
  expect(beside('G = 2 R / (R + S) for S')).toEqual(['S = R (2 − G) / G']);
  expect(beside('10 = 2 R*I\nI = 1')[0]).toBe('R = 5 Ω');
  expect(beside('V = 2 R * I for I')).toEqual(['I = V / (2 · R)']);
  expect(beside('C = 1u\n1/(2f C)')[1]).toBe('f?');
  expect(beside('9 = 47R * I')).toEqual(['I = 191.489 mA']);
  expect(beside('P = 9 V * I\nI = 2')[0]).toBe('18 W');
  // It could be either.
  expect(beside('10 = 2R I\nI = 1')[0]).toBe('?');
  expect(beside('x = 3 + 2 V\nV = 5')[0]).toBe('?');
});

test('a letter after a number stays a unit where nothing else is meant', () => {
  expect(beside('Vbat = 9 V\n\nV = IR\nV = 5\nR = 10')[0]).toBe('9 V');
  expect(beside('1/4 W\n9 V\n2 V + 1 V\n5 V * 2 A\nR = 1k\n3 A R')).toEqual([
    '250 mW',
    '9 V',
    '3 V',
    '10 W',
    '1 kΩ',
    '3 kV',
  ]);
});

test('a circle has no result', () => {
  expect(beside('x = y + 1\ny = x + 1\nx = 2').slice(0, 2)).toEqual(['?', '?']);
});

test('percentages and logarithms work as on a calculator', () => {
  expect(beside('9V - 10%')).toEqual(['8.1 V']);
  expect(beside('100 + 5%')).toEqual(['105']);
  expect(beside('200 * 10%')).toEqual(['20']);
  expect(beside('ln 1')).toEqual(['0']);
});

test('a calculation is read out with the parentheses it needs', () => {
  const [result] = calculate('5 - (2 + 1)');
  expect(result?.kind === 'value' && result.reading).toBe('5 − (2 + 1)');
  const [root] = calculate('x^3 = -8');
  expect(root?.kind === 'value' && root.reading).toBe('x = −8^(1/3)');
});

/** A bench with an LED at 2.01 V behind a resistor. */
const bench: PartValues = {
  read: (name) => {
    const quantity = {
      'LED1.V': quantityOf(2.01, 'V'),
      'R1.R': quantityOf(680, 'Ω'),
      'V.V': quantityOf(9, 'V'),
      'Q1.base.V': quantityOf(-0.65, 'V'),
    }[name];
    if (quantity) return { quantity };
    return /\d\./.test(name) ? { problem: `There is no ${name}.` } : null;
  },
};

test.each([
  ['LED1.V', '2.01 V'],
  ['(9 V - LED1.V) / 10mA', '699 Ω'],
  ['Vf = LED1.V\nIf = 10mA\nR = (9V - Vf) / If', '699 Ω'],
  ['(9V - LED1.V) / R1.R', '10.2794 mA'],
  ['9V = LED1.V + I * R1.R', '10.2794 mA'],
  ['9V = LED1.V + 10mA * R', '699 Ω'],
  ['2 V.V', '18 V'],
  ['2R1.R || R1.R', '453.333 Ω'],
  ['√(LED1.V²)', '2.01 V'],
  ['-Q1.base.V', '650 mV'],
  ['drop: V.V - LED1.V', '6.99 V'],
  // The page has a name of its own that is part of a reference.
  ['V = 5\nV + LED1.V', '7.01 V'],
  ['LED9.V', 'LED9.V?'],
  ['x = LED9.V * 2', 'LED9.V?'],
  ['see fig.a', ''],
  ['fig.a', ''],
  ['LED1.V is what is left', ''],
])('uses values of parts in %j', (page, result) => {
  const found = calculate(page, bench).at(-1);
  const text = found?.kind === 'value' ? formatResult(found.quantity) : undefined;
  const mark = found?.kind === 'problem' ? found.mark : '';
  expect((text ?? mark).replaceAll('\u202f', ' ')).toBe(result);
});

test('compares with a value of a part, and never asks for it', () => {
  expect(calculate('LED1.V = 2V', bench)[0]).toMatchObject({ kind: 'check', isEqual: false });
  expect(calculate('V = I * R1.R', bench)[0]).toMatchObject({ kind: 'choice', names: ['I'] });
  expect(calculate('V = I * R1.R for I', bench)[0]).toMatchObject({ text: 'I = V / R1.R' });
});
