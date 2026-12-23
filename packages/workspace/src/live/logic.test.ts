import { catalog } from '@livebench/catalog';
import { expect, test } from 'vitest';
import { currentRows, type Level } from './logic.ts';

const rowsOf = (type: string, levels: Record<string, Level>) => {
  const truth = catalog.get(type)?.truth;
  if (!truth) throw new Error(`${type} has no truth table`);
  return [...currentRows(truth, new Map(Object.entries(levels)))].map(([row, units]) => ({
    results: truth.rows[row]?.results,
    units,
  }));
};

test('each gate of a chip is found in its own row', () => {
  const levels = { '1a': 'H', '1b': 'H', '2a': 'L', '2b': 'H', '3a': 'H', '3b': 'H' } as const;
  expect(rowsOf('74HC00', levels)).toEqual([
    { results: ['L'], units: ['Gate 1', 'Gate 3'] },
    { results: ['H'], units: ['Gate 2'] },
  ]);
});

test('a flip-flop waits between two edges of its clock', () => {
  const levels = { '/1pre': 'H', '/1clr': 'H', '1clk': 'H', '1d': 'L' } as const;
  expect(rowsOf('74HC74', levels)[0]?.results).toEqual(['stays', 'stays']);
});

test('a decoder shows which output is chosen', () => {
  const levels = { g1: 'H', '/g2a': 'L', '/g2b': 'L', c: 'H', b: 'L', a: 'H' } as const;
  expect(rowsOf('74HC138', levels)).toEqual([{ results: ['/Y5'], units: ['Decoder'] }]);
});

test('a counter shows what it will do at the next edge', () => {
  const levels = { '/clr': 'H', '/load': 'H', enp: 'H', ent: 'H', clk: 'L' } as const;
  expect(rowsOf('74HC163', levels)[0]?.results).toEqual(['counts up']);
});
