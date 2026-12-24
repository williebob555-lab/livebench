import { type BenchContext, ValueInHand } from '@livebench/module';
import { Observable } from '@livebench/ui';
import { afterEach, expect, test, vi } from 'vitest';
import { Notepad } from './notepad.ts';

afterEach(() => vi.unstubAllGlobals());

test('a copied value is in the hand before the clipboard is written', async () => {
  let written = () => {};
  const writeText = () => new Promise<void>((resolve) => (written = resolve));
  vi.stubGlobal('navigator', { clipboard: { writeText } });
  vi.stubGlobal('window', { setTimeout: () => 0, clearTimeout: () => {} });
  const valueInHand = new ValueInHand();
  const page = new Observable('9V / 2mA');
  const settings = { watch: () => page };
  const notepad = new Notepad({ valueInHand, settings } as unknown as BenchContext);

  const copying = notepad.copy(0);
  expect(valueInHand.copied.get()).toMatch(/^4\.5.kΩ$/);

  // A click on the bench in the meantime ends the waiting, for good.
  valueInHand.copied.set(null);
  written();
  await copying;
  expect(valueInHand.copied.get()).toBe(null);
});
