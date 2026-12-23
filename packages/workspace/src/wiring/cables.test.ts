import { catalog } from '@livebench/catalog';
import { createDocument, type Lead, type Part } from '@livebench/document';
import { expect, test } from 'vitest';
import { CableRouter } from './cables.ts';
import { placedLeads } from './leads.ts';

const part = (
  id: string,
  type: string,
  x: number,
  y: number,
  leads?: Record<string, Lead>,
): Part => ({
  id,
  type,
  name: id,
  at: { x, y },
  rotation: 0,
  mirrored: false,
  params: {},
  ...(leads && { leads }),
});

const bench = (probe: { x: number; y: number }, resistor = 45) => ({
  ...createDocument('Test'),
  parts: {
    scope: part('scope', 'hantek-dso2d15', 0, 0, {
      ch1: { at: probe },
      ch2: { at: { x: 26, y: 24 } },
    }),
    r1: part('r1', 'resistor', resistor, 20),
  },
});

const lay = (router: CableRouter, document: ReturnType<typeof bench>, isMoving = false) => {
  const leads = placedLeads(document, catalog, document.parts.scope);
  const paths = router.lay(document, catalog, leads, isMoving);
  return Object.fromEntries(leads.map(({ terminal }, index) => [terminal, paths[index]]));
};

test('an empty bench has no cables to lay', () => {
  expect(new CableRouter().lay(createDocument('Empty'), catalog, [])).toEqual([]);
});

test('only the cable whose probe moves finds a new way', () => {
  const router = new CableRouter();
  const before = lay(router, bench({ x: 8, y: 20 }));
  const after = lay(router, bench({ x: 9, y: 21 }), true);
  expect(after.ch1).not.toBe(before.ch1);
  expect(after.ch2).toBe(before.ch2);
});

test('the other cables make room once a part has been put down', () => {
  const router = new CableRouter();
  const before = lay(router, bench({ x: 8, y: 20 }));
  const during = lay(router, bench({ x: 8, y: 20 }, 18), true);
  expect(during.ch2).toBe(before.ch2);
  const after = lay(router, bench({ x: 8, y: 20 }, 18));
  expect(after.ch2).not.toBe(before.ch2);
});
