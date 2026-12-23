import { catalog, kitParts } from '@livebench/catalog';
import { expect, test } from 'vitest';
import { nameInList, ownParts, searchParts } from './search.ts';

const kit = new Set(kitParts);

test('a part is found by its number, as the chip that the user has', () => {
  const [first, ...others] = searchParts(catalog, 'lm358', kit);
  expect(first).toMatchObject({ preset: 'LM358', definition: { type: 'opamp-dual' } });
  expect(others.filter(({ preset }) => preset === 'LM358')).toEqual([]);
  expect(searchParts(catalog, 'c1815', kit)[0]?.preset).toBe('C1815');
});

test("the user's own parts are listed by number, with a ground to connect them to", () => {
  const names = ownParts(catalog, kit).map(nameInList);
  expect(names).toEqual(expect.arrayContaining(['Ground', '2N3904', 'IRF540N', 'Red LED']));
  expect(names).not.toContain('2N2222');
  // Too many to list one by one.
  expect(names.filter((name) => name.startsWith('Zener'))).toEqual(['Zener diode']);
});

test.each([
  ['film capacitor', 'capacitor'],
  ['ceramic', 'capacitor'],
  ['mylar', 'capacitor'],
  ['pot', 'potentiometer'],
  ['tactile', 'push-button'],
])('%s finds its part', (words, type) => {
  expect(searchParts(catalog, words, kit).map(({ definition }) => definition.type)).toContain(type);
});
