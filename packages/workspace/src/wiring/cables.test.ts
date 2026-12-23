import { catalog } from '@livebench/catalog';
import { createDocument } from '@livebench/document';
import { expect, test } from 'vitest';
import { layCables } from './cables.ts';

test('an empty bench has no cables to lay', () => {
  expect(layCables(createDocument('Empty'), catalog, [])).toEqual([]);
});
