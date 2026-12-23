import { oscilloscope } from '@livebench/catalog';
import type { Part } from '@livebench/document';
import type { ScopeMeasurements } from '@livebench/protocol';
import { expect, test } from 'vitest';
import { merge } from '../shared/listen.ts';
import { autoset } from './autoset.ts';
import { readScope } from './params.ts';

const params = readScope({ id: 'scope', type: oscilloscope.type, params: {} } as unknown as Part);
const signal = (min: number, max: number, period = Number.NaN) =>
  ({ min, max, base: min, top: max, period }) as ScopeMeasurements;

test('a slow signal that looked steady is shown at its own pace', () => {
  const measured = merge([signal(0.96, 0.96), null], [signal(0, 5, 1 / 1.5), null]);
  expect(autoset(params, measured)).toMatchObject({ secondsPerDiv: 0.2, triggerLevel: 2.5 });
});

test('a fast signal is not judged by what happened long ago', () => {
  const fast = signal(-1, 1, 1e-3);
  expect(merge([fast, null], [signal(0, 30, 4), null])).toEqual([fast, null]);
});

test('a signal without a rhythm yet scrolls by, and a steady one keeps the time base', () => {
  expect(autoset(params, [signal(0, 5), null])).toMatchObject({ secondsPerDiv: 0.5 });
  expect(autoset(params, [signal(4.99, 5), null])).not.toHaveProperty('secondsPerDiv');
});
