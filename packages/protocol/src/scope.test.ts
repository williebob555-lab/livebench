/// <reference types="node" />
import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import { decodeScopeScreens } from './scope.ts';

/** Written by a test in crates/bench-scope: a 1 kHz, 2 V peak-to-peak triangle on channel 1. */
function golden(offset: number): ArrayBuffer {
  const file = readFileSync(new URL('./scope.golden.bin', import.meta.url));
  const data = new Uint8Array(offset + file.length);
  data.set(file, offset);
  return data.buffer;
}

// Frames place screens on any multiple of four bytes.
test.each([0, 4])('decodes what the core writes, at offset %i', (offset) => {
  const [screen, ...rest] = decodeScopeScreens(golden(offset), offset);
  expect(rest).toEqual([]);
  expect(screen).toMatchObject({ status: 'triggered', columns: 20, spectrum: null });
  const [measured, off] = screen?.measurements ?? [];
  expect(off).toBeNull();
  expect(measured?.max).toBeCloseTo(1, 6);
  expect(measured?.min).toBeCloseTo(-1, 6);
  expect(measured?.frequency).toBeCloseTo(1000, 3);
  expect(measured?.duty).toBeCloseTo(0.5, 6);
  expect(measured?.riseTime).toBeCloseTo(0.4e-3, 8);
  expect(measured?.riseSpan?.to).toBeGreaterThan(measured?.riseSpan?.from ?? Number.NaN);

  // Read as a UART at 16 kbaud, each half of the triangle lasts eight bits.
  const letters = screen?.symbols.filter(({ kind }) => kind === 'data') ?? [];
  expect(letters.length).toBeGreaterThan(0);
  expect(letters[0]).toMatchObject({ value: 0x80, bits: 8, fault: null, remote: false });
  expect((letters[0]?.to ?? 0) - (letters[0]?.from ?? 0)).toBeCloseTo(10 / 16e3, 9);

  const complete = screen?.sweeps.filter((sweep) => sweep.complete) ?? [];
  expect(complete).toHaveLength(2);
  for (const sweep of complete) {
    expect((sweep.trigger ?? 0) - sweep.from).toBeCloseTo(1e-3, 9);
    expect(sweep.channels.map((columns) => columns.length)).toEqual([40, 40]);
    expect(Math.max(...(sweep.channels[0] ?? []))).toBeCloseTo(1, 5);
    expect(sweep.channels[1]?.every(Number.isNaN)).toBe(true);
  }
});
