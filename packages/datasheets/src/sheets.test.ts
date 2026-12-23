import { catalog, kitParts } from '@livebench/catalog';
import { describe, expect, it } from 'vitest';
import { isOnBench, sheetFor, sheets } from './library.ts';
import { measuredValues } from './measured.ts';

/** Things of the kit that are tools, not components. */
const TOOLS = new Set([
  'breadboard',
  'breadboard-full',
  'breadboard-mini',
  'hantek-dso2d15',
  'korad-u202',
  'lcr-t4',
  'multimeter',
]);

/**
 * Where the simulated part is known to miss the maker's limits. The sheet marks these values. Take
 * a line out once the model is right.
 */
const KNOWN: [part: RegExp, row: string][] = [
  // The resistance of the breakdown also acts in the forward direction.
  [/^BZX55/, 'Forward voltage'],
  [/^C1815$/, 'Base voltage when fully on'],
  // The limit is that of the RC4558. The simulated one is slower.
  [/^JRC4558$/, 'Slew rate'],
];

it('has a sheet for every part of the kit', () => {
  const missing = kitParts.filter((key) => {
    const [type = '', preset] = key.split('/');
    return !TOOLS.has(type) && !type.startsWith('perfboard-') && !sheetFor(type, preset);
  });
  expect(missing).toEqual([]);
});

it('gives every sheet its own name', () => {
  expect(new Set(sheets.map(({ id }) => id)).size).toBe(sheets.length);
});

describe.each(sheets.map((sheet) => [sheet.id, sheet] as const))('%s', (_, sheet) => {
  const rows = [...sheet.ratings, ...sheet.characteristics];

  it('names a source for every value', () => {
    for (const source of sheet.sources) {
      expect(new URL(source.url).protocol).toBe('https:');
      expect(source.edition).not.toBe('');
    }
    const cited = [...rows, ...(sheet.variants ?? [])].map(({ source }) => source ?? 0);
    for (const index of cited) expect(sheet.sources[index]).toBeDefined();
  });

  it('has rows that make sense', () => {
    for (const { name, min, typ, max } of sheet.characteristics) {
      const values = [min, typ, max].filter((value) => value !== undefined);
      expect(values.length, name).toBeGreaterThan(0);
      expect(values, name).toEqual([...values].sort((a, b) => a - b));
    }
    const names = sheet.characteristics.map(({ name, at }) => `${name}|${at}`);
    expect(names).toEqual([...new Set(names)]);
    const limits = sheet.ratings.map(({ name }) => name);
    expect(limits).toEqual([...new Set(limits)]);
  });

  const definition = sheet.part && isOnBench(sheet) ? catalog.get(sheet.part.type) : undefined;
  if (!definition) return;

  it('uses terminals that the part has', () => {
    const terminals = new Set(definition.terminals.map(({ id }) => id));
    const used = [
      ...sheet.pins.flatMap(({ terminal }) => terminal ?? []),
      ...sheet.ratings.flatMap(({ probe }) => {
        if (!probe || 'reading' in probe) return [];
        return 'into' in probe ? [probe.into] : probe.across;
      }),
    ];
    expect(used.filter((id) => !terminals.has(id))).toEqual([]);
  });

  it('has its pins where the part has them on a breadboard', () => {
    // The bench has the TDA2030 as a plain op-amp, which plugs in like an eight-legged one.
    if (sheet.id === 'TDA2030') return;
    const place = definition.packageFor?.({}, sheet.part?.preset);
    if (!place) return;
    const at = (terminal: string | undefined) => (terminal ? place.terminals[terminal] : undefined);
    const legs = place.legs ?? Object.values(place.terminals).sort((a, b) => a.x - b.x);
    expect(sheet.pins).toHaveLength(legs.length);
    sheet.pins.forEach((pin, index) => {
      if (pin.terminal) expect(at(pin.terminal), pin.name).toEqual(legs[index]);
    });
  });

  it('is simulated within the limits of the maker', () => {
    const measured = measuredValues(sheet);
    const outside = sheet.characteristics.flatMap(({ name, at, min, max }, index) => {
      const value = measured[index];
      if (value === undefined) return [];
      if (KNOWN.some(([part, row]) => part.test(sheet.id) && row === name)) return [];
      // The last digits differ a little, and are not worth a report.
      const [low, high] = [(min ?? -Infinity) * 0.995, (max ?? Infinity) * 1.005];
      return value < low || value > high ? [`${name}, ${at}: ${value}, not ${min} to ${max}`] : [];
    });
    expect(outside).toEqual([]);
  });
});

it('finds the sheet for every class of a part, and for one amplifier out of a chip', () => {
  expect(sheetFor('optocoupler', 'PC817A')?.id).toBe('PC817');
  expect(sheetFor('opamp', 'LM358')?.id).toBe('LM358');
  expect(sheetFor('npn', '2N3055')).toBeUndefined();
});
