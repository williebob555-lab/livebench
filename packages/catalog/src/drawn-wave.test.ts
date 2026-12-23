import { expect, test } from 'vitest';
import { readWave, WAVE_PARAMS, WAVE_POINTS, waveParams, writeWave } from './drawn-wave.ts';
import { engineModel } from './models.ts';

test('a drawing survives being stored', () => {
  const points = Array.from({ length: WAVE_POINTS }, (_, i) => Math.cos(i) * 0.9);
  const text = writeWave(points);
  expect(text).toHaveLength(256);
  readWave(text).forEach((value, i) => {
    expect(value).toBeCloseTo(points[i] ?? 0, 3);
  });
  expect(writeWave(readWave(text))).toBe(text);
  expect(writeWave([2, -2]).slice(0, 4)).toBe('__AA');
});

test('without a drawing it is a sine', () => {
  expect(readWave('')[WAVE_POINTS / 4]).toBe(1);
  expect(readWave('damaged')).toEqual(readWave(''));
});

test('the engine knows every parameter and gets four points in each', () => {
  const known = engineModel('function_generator').params.map(({ name }) => name);
  expect(known.filter((name) => name.startsWith('wave_'))).toEqual(WAVE_PARAMS);
  const params = waveParams(writeWave([-1, 1]));
  expect(params.wave_00).toBe(4095 * 4096 + 2048 * 4096 ** 2 + 2048 * 4096 ** 3);
});
