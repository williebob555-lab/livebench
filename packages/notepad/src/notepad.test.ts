import { type BenchContext, type PartValue, References, ValueInHand } from '@livebench/module';
import { Observable } from '@livebench/ui';
import { afterEach, expect, test, vi } from 'vitest';
import { Notepad, withNumbersFor } from './notepad.ts';

afterEach(() => vi.unstubAllGlobals());

test('a copied value is in the hand before the clipboard is written', async () => {
  let written = () => {};
  const writeText = () => new Promise<void>((resolve) => (written = resolve));
  vi.stubGlobal('navigator', { clipboard: { writeText } });
  vi.stubGlobal('window', { setTimeout: () => 0, clearTimeout: () => {} });
  const valueInHand = new ValueInHand();
  const page = new Observable('9V / 2mA');
  const settings = { watch: () => page };
  const notepad = new Notepad({
    valueInHand,
    settings,
    references: new References(),
  } as unknown as BenchContext);

  const copying = notepad.copy(0);
  expect(valueInHand.copied.get()).toMatch(/^4\.5.kΩ$/);

  // A click on the bench in the meantime ends the waiting, for good.
  valueInHand.copied.set(null);
  written();
  await copying;
  expect(valueInHand.copied.get()).toBe(null);
});

test('keeping a measured number leaves the rest of the line as it is', () => {
  const value: PartValue = {
    name: 'LED1.V',
    label: 'Voltage across',
    kind: 'measured',
    value: 2.01,
    unit: 'V',
  };
  const kept = (line: string) => withNumbersFor(line, [value]);
  expect(kept('R = (9V - LED1.V) / 10mA')).toBe('R = (9V - 2.01 V) / 10mA');
  expect(kept('LED1.V² / R1.R')).toBe('(2.01 V)² / R1.R');
  expect(kept('LED1.V + LED1.Vrms')).toBe('2.01 V + LED1.Vrms');
});
