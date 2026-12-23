import type { TesterFinding } from '@livebench/protocol';
import { expect, test } from 'vitest';
import { GLYPHS } from './font.ts';
import { COLUMNS, type Lcd, LETTER } from './lcd.ts';
import { chain, resultScreen } from './screens.ts';

/** Reads the display back, so that these tests see what a person would. */
function read(lcd: Lcd, left = 0): string[] {
  const letters = new Map([...GLYPHS].map(([letter, glyph]) => [glyph, letter]));
  return [0, 1, 2, 3].map((line) => {
    let text = '';
    for (let x = left; x + LETTER.width <= COLUMNS; x += LETTER.width) {
      let glyph = '';
      for (let row = 0; row < LETTER.height; row += 1) {
        let bits = 0;
        for (let column = 0; column < LETTER.width; column += 1) {
          bits = bits * 2 + Number(lcd.isOn(x + column, line * LETTER.height + row));
        }
        glyph += bits.toString(16).padStart(2, '0');
      }
      text += letters.get(glyph) ?? '~';
    }
    return text.trimEnd();
  });
}

const show = (finding: TesterFinding, left?: number) => read(resultScreen(finding), left);

test('writes values in the form the real one has', () => {
  expect(show({ kind: 'resistors', resistors: [{ contacts: [1, 2], ohms: 4690.2 }] })[1]).toBe(
    '4.69kΩ',
  );
  const capacitor: Extract<TesterFinding, { kind: 'capacitor' }> = {
    kind: 'capacitor',
    contacts: [1, 3],
    farads: 98.7e-9,
    esr: 0.5,
  };
  expect(show(capacitor).slice(1)).toEqual(['C=98.7nF', 'ESR=0.50Ω', '']);
  expect(show({ ...capacitor, esr: null })[2]).toBe('');
});

test('a potentiometer has its wiper in the middle', () => {
  expect(
    chain([
      [1, 3],
      [2, 3],
    ]),
  ).toEqual({ path: [1, 3, 2], order: [0, 1] });
  expect(
    chain([
      [2, 1],
      [1, 3],
    ]),
  ).toEqual({ path: [2, 1, 3], order: [0, 1] });
  expect(
    chain([
      [2, 3],
      [1, 2],
    ]),
  ).toEqual({ path: [1, 2, 3], order: [1, 0] });
});

test('names the pins of transistors in the order that is printed above them', () => {
  const [first, ...rest] = show({
    kind: 'bipolar',
    npn: true,
    emitter: 1,
    base: 2,
    collector: 3,
    gain: 287.4,
    volts: 0.683,
  });
  expect(first).toBe('NPN      EBC=123');
  expect(rest.every((line) => line !== '')).toBe(true);
  const mosfet = {
    kind: 'mosfet',
    nChannel: true,
    gate: 1,
    drain: 2,
    source: 3,
    threshold: 3.4,
    farads: 1.7e-9,
    diode: 0.6,
  } as const;
  expect(
    show(mosfet, 52)
      .slice(1)
      .map((line) => line.trim()),
  ).toEqual(['Vt=3.4V', 'C=1.7nF', 'Uf=600mV']);
});

test('every finding fits on the display', () => {
  const diode = { anode: 1, cathode: 2, volts: 0.71, farads: 12e-12 } as const;
  expect(show({ kind: 'diodes', diodes: [diode] }).slice(1, 3)).toEqual(['Uf=710mV', 'C=12pF']);
  expect(show({ kind: 'cell', plus: 2, minus: 1, volts: 1.5 }).slice(0, 3)).toEqual([
    'Cell!',
    '1.5V',
    '+ at 2, - at 1',
  ]);
});
