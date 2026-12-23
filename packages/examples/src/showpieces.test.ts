import { catalog } from '@livebench/catalog';
import { compileNetlist, endpointPosition } from '@livebench/document';
import { describe, expect, test } from 'vitest';
import { showpieces } from './showpieces.ts';

describe.each(showpieces)('$id', ({ create }) => {
  const document = create();

  test('has nothing left to complain about', () => {
    expect(compileNetlist(document, catalog).problems).toEqual([]);
  });

  test('has a switch to play with', () => {
    const kinds = Object.values(document.parts).flatMap(
      ({ type }) => catalog.get(type)?.controls?.map(({ kind }) => kind) ?? [],
    );
    expect(kinds).toContain('toggle');
  });

  test('has only straight wires with square corners', () => {
    for (const wire of Object.values(document.wires)) {
      const points = [
        endpointPosition(document, catalog, wire.from),
        ...wire.via,
        endpointPosition(document, catalog, wire.to),
      ];
      expect(points).not.toContain(undefined);
      points.slice(1).forEach((to, index) => {
        const from = points[index];
        const ends = JSON.stringify([wire.from, wire.to]);
        expect(from?.x === to?.x || from?.y === to?.y, ends).toBe(true);
      });
    }
  });
});
