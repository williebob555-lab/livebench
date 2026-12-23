import { limitsOf, oscilloscope, WAVE_POINTS } from '@livebench/catalog';
import type { ScopeScreen } from '@livebench/protocol';
import { expect, test } from 'vitest';
import { readScope } from './params.ts';
import { readTable, tablePoints, timeStamp, writeTable } from './table.ts';

const part = { id: 'a', type: oscilloscope.type, params: {} } as Parameters<typeof readScope>[0];
const params = readScope(part);

const sweepOf = (ch1: number[], complete = true) =>
  ({
    sweeps: [
      {
        from: 1,
        to: 1 + 4e-3,
        trigger: 1 + 2e-3,
        complete,
        channels: [Float32Array.from(ch1), null, null],
      },
    ],
  }) as unknown as ScopeScreen;

test('writes seconds from the trigger and volts', () => {
  const text = writeTable(sweepOf([0, 1, 1, 2, 2, 3, Number.NaN, Number.NaN]), params);
  expect(text?.slice(1).split('\n')).toEqual([
    'Time (s),CH1 (V)',
    '-0.0015,0.5',
    '-0.0005,1.5',
    '0.0005,2.5',
    '0.0015,',
    '',
  ]);
});

test('has nothing to write until a sweep is finished', () => {
  expect(writeTable(sweepOf([0, 1], false), params)).toBeNull();
});

test('gives every sample a row, within reason', () => {
  const points = tablePoints(params, limitsOf('hantek-dso2d15', undefined));
  expect(points).toBeGreaterThan(1000);
  expect(points).toBeLessThanOrEqual(50_000);
});

test('names files by the local time', () => {
  expect(timeStamp(new Date(2026, 0, 5, 9, 7, 3))).toBe('2026-01-05 09.07.03');
});

const sine = (i: number, count: number) => 3 + 2 * Math.sin((2 * Math.PI * i) / count);

test('reads a time and a voltage per line, with the length of the cycle', () => {
  const lines = Array.from({ length: 1000 }, (_, i) => `${i * 1e-6},${sine(i, 1000)}`);
  const cycle = readTable(`\uFEFFTime (s),CH1 (V)\r\n${lines.join('\r\n')}`);
  if ('problem' in cycle) throw new Error(cycle.problem);
  expect(cycle.duration).toBeCloseTo(1e-3, 9);
  expect(cycle.points).toHaveLength(WAVE_POINTS);
  expect(cycle.points[WAVE_POINTS / 4]).toBeCloseTo(1, 2);
  expect(cycle.points[(3 * WAVE_POINTS) / 4]).toBeCloseTo(-1, 2);
});

test('reads a bare list of values, and commas in numbers', () => {
  const list = readTable('0\n1\n0\n-1\n');
  if ('problem' in list) throw new Error(list.problem);
  expect(list.duration).toBeNull();
  expect(list.points[WAVE_POINTS / 8]).toBeCloseTo(0.5, 5);
  const european = readTable('t;U\n0,0;0,5\n0,1;1,5\n0,2;0,5\n0,3;-0,5\n');
  if ('problem' in european) throw new Error(european.problem);
  expect(european.duration).toBeCloseTo(0.4, 6);
});

test('says what is wrong with a file', () => {
  expect(readTable('hello')).toHaveProperty('problem');
  expect(readTable('1\n1\n1')).toHaveProperty('problem');
});
