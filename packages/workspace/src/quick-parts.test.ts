import { catalog } from '@livebench/catalog';
import { expect, test } from 'vitest';
import { commands } from './commands.ts';

test('every key for a part leads to a part in the catalog', () => {
  const types = commands.flatMap(({ id }) => id.match(/^workspace\.place\.(.+)$/)?.[1] ?? []);
  expect(types.length).toBeGreaterThan(10);
  expect(types.filter((type) => !catalog.get(type))).toEqual([]);
});

test('no key does two things', () => {
  const keys = commands.flatMap(({ shortcut }) => shortcut ?? []);
  expect(new Set(keys).size).toBe(keys.length);
});
