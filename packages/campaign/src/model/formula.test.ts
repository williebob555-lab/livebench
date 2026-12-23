import { expect, test } from 'vitest';
import { evaluate, judge, namesIn, parseFormula } from './formula.ts';

const calculate = (source: string, values: Record<string, number> = {}) =>
  evaluate(parseFormula(source).expression, values);

test('calculates with the usual order of operations', () => {
  expect(calculate('x = 2 + 3 * 4 ^ 2 / 8 - 1')).toBe(7);
  expect(calculate('x = 8 / 4 / 2')).toBe(1);
  expect(calculate('x = 2 ^ 3 ^ 2')).toBe(512);
  expect(calculate('x = -2 ^ 2')).toBe(-4);
  expect(calculate('x = 2 ^ -1')).toBe(0.5);
  expect(calculate('x = (1 + 2) * 3')).toBe(9);
});

test('knows π, functions and names with an index', () => {
  expect(calculate('f = 1 / (2 * π * R * C)', { R: 1000, C: 1e-6 })).toBeCloseTo(159.15, 2);
  expect(calculate('x = 20 * log(100) + ln(exp(1)) + sqrt(9)')).toBeCloseTo(44, 9);
  const { result, expression } = parseFormula('R = (V_bat - V_LED) / I');
  expect(result).toBe('R');
  expect(namesIn(expression)).toEqual(['V_bat', 'V_LED', 'I']);
  expect(evaluate(expression, { V_bat: 9, V_LED: 2, I: 0.01 })).toBeCloseTo(700, 9);
});

test('refuses what it cannot read', () => {
  for (const source of ['R', 'R = ', 'R = (1 + 2', 'R = 1 2', 'R = 1 & 2', 'R = tan(2)']) {
    expect(() => parseFormula(source), source).toThrow();
  }
  expect(() => calculate('x = y')).toThrow('y has no value');
});

test('judges answers and sees slips with prefixes and signs', () => {
  expect(judge(680, 700)).toBe('right');
  expect(judge(0.7, 700)).toBe('wrong-prefix');
  expect(judge(7e5, 700)).toBe('wrong-prefix');
  expect(judge(-700, 700)).toBe('wrong-sign');
  expect(judge(900, 700)).toBe('wrong');
  expect(judge(0, 700)).toBe('wrong');
  expect(judge(0, 0)).toBe('right');
});
