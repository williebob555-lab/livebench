import type { ScopeSweep } from '@livebench/protocol';
import { expect, test } from 'vitest';
import { fitTrace, keepSweep, keptSetting, toSetup } from './storage.ts';

const COLUMNS = 1540;

/** A ramp of 1 V per millisecond, triggered 5 ms in. The second channel is off. */
const sweep = (trigger: number | null): ScopeSweep => ({
  from: 100e-3,
  to: 110e-3,
  trigger,
  complete: true,
  channels: [
    Float32Array.from({ length: 2 * COLUMNS }, (_, i) => (10 * Math.ceil(i / 2)) / COLUMNS),
    new Float32Array(2 * COLUMNS).fill(Number.NaN),
  ],
});

const middle = (columns: Float32Array | null, i: number) =>
  ((columns?.[2 * i] ?? Number.NaN) + (columns?.[2 * i + 1] ?? Number.NaN)) / 2;

test('a kept trace comes back in the same place, also from a file', () => {
  const kept = JSON.parse(JSON.stringify(keepSweep(sweep(105e-3), 2, 0.5)));
  expect(keptSetting.accepts({ trace: kept, shown: true })).toBe(true);
  expect(kept.from).toBeCloseTo(-5e-3);
  expect(kept.channels[1]).toBeNull();
  const shown = fitTrace(kept, 0, -5e-3, 5e-3, COLUMNS);
  for (const i of [100, 770, 1400]) {
    expect(middle(shown, i)).toBeCloseTo((10 * (i + 0.5)) / COLUMNS, 1);
  }
  expect(fitTrace(kept, 1, -5e-3, 5e-3, COLUMNS)).toBeNull();
});

test('a kept trace follows the time base', () => {
  const kept = keepSweep(sweep(null), 2, 0.5);
  // Ten times closer around the trigger, where the ramp is at 5 V.
  const near = fitTrace(kept, 0, -0.5e-3, 0.5e-3, 1000);
  expect(middle(near, 0)).toBeCloseTo(4.5, 1);
  expect(middle(near, 999)).toBeCloseTo(5.5, 1);
  // Neighbouring columns touch, so the line has no gaps.
  expect(near?.[2 * 501]).toBeCloseTo(near?.[2 * 500 + 1] ?? Number.NaN, 5);
  // Ten times further, the trace covers only a tenth of the screen.
  const far = fitTrace(kept, 0, -50e-3, 50e-3, 1000);
  expect(middle(far, 400)).toBeNaN();
  expect(middle(far, 500)).toBeCloseTo(5, 0);
  expect(middle(far, 600)).toBeNaN();
});

test('a setup leaves the probes alone', () => {
  expect(toSetup({ power: true, ch1ProbeSwitch: '1', ch1Probe: '10' })).toEqual({ ch1Probe: '10' });
});
