import { oscilloscope } from '@livebench/catalog';
import { expect, test } from 'vitest';
import { goodTrace, toMask } from './mask.ts';
import { readScope } from './params.ts';

const params = readScope({
  id: 'a',
  type: oscilloscope.type,
  params: { maskX: 100, maskY: 50 },
} as never);
/** Ten columns, one per division, with a step in the middle. */
const step = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 5, 5, 5, 5, 5, 5, 5, 5, null, null];
const good = {
  ...goodTrace({ from: -5e-3, to: 5e-3, channels: [step, null] }, params),
  secondsPerDiv: 1e-3,
  voltsPerDiv: [1, 1],
};

test('leaves room around the trace in both directions', () => {
  const mask = toMask(good, params, 3);
  expect(mask).toMatchObject({ channel: 0, since: 3, from: -5e-3, to: 5e-3, stopOnFail: false });
  expect(mask?.high).toEqual([0.5, 0.5, 0.5, 0.5, 5.5, 5.5, 5.5, 5.5, 5.5, 5.5]);
  expect(mask?.low).toEqual([-0.5, -0.5, -0.5, -0.5, -0.5, -0.5, 4.5, 4.5, 4.5, 4.5]);
});

test('has no limits for a channel that was off', () => {
  expect(toMask(good, { ...params, maskSource: 'ch2' }, 0)).toBeNull();
});
