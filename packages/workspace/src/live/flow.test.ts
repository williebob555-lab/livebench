import { expect, test } from 'vitest';
import { VoltageScale } from './flow.ts';

test('the scale follows the highest voltage at once and lets go slowly', () => {
  const scale = new VoltageScale(1);
  expect(scale.update([0, 9, 4], 0.02)).toEqual({ voltage: 10, isExceeded: false });
  expect(scale.update([0, 0, 0], 0.5).voltage).toBe(10);
  expect(scale.update([0, 0, 0], 60).voltage).toBe(1);
});

test('mains does not take the colors from the low voltages beside it', () => {
  const scale = new VoltageScale(1);
  expect(scale.update([0, 120, 12, 16, 5], 0.02)).toEqual({ voltage: 20, isExceeded: true });
});

test('the scale holds while mains swings through zero', () => {
  const scale = new VoltageScale(1);
  scale.update([0, 170, 17, 5], 0.02);
  expect(scale.update([0, 0, 0, 5], 0.02)).toEqual({ voltage: 20, isExceeded: true });
});

test('high voltages without anything low beside them have the scale to themselves', () => {
  const scale = new VoltageScale(1);
  expect(scale.update([0, 120, 40, 0.01], 0.02)).toEqual({ voltage: 200, isExceeded: false });
});

test('a small signal next to an ordinary supply does not change the scale', () => {
  const scale = new VoltageScale(1);
  expect(scale.update([0, 30, 1.5], 0.02)).toEqual({ voltage: 50, isExceeded: false });
});
