import { catalog } from '@livebench/catalog';
import { compileNetlist, endpointPosition, placedLeads } from '@livebench/document';
import { describe, expect, test } from 'vitest';
import { examples } from './library.ts';

describe.each(examples)('$id', ({ document }) => {
  test('has only parts that exist, each with a name of its own', () => {
    const parts = Object.values(document.parts);
    for (const part of parts) expect(catalog.get(part.type), part.type).toBeDefined();
    const names = parts.filter(({ type }) => type !== 'ground').map(({ name }) => name);
    expect(new Set(names).size).toBe(names.length);
  });

  test('has nothing left to complain about', () => {
    expect(compileNetlist(document, catalog).problems).toEqual([]);
  });

  test('has only straight wires with square corners', () => {
    for (const wire of Object.values(document.wires)) {
      const points = [
        endpointPosition(document, catalog, wire.from),
        ...wire.via,
        endpointPosition(document, catalog, wire.to),
      ];
      points.slice(1).forEach((to, index) => {
        const from = points[index];
        expect(from?.x === to?.x || from?.y === to?.y, wire.id).toBe(true);
      });
    }
  });

  test('has every cable plugged in where its tip is', () => {
    for (const { lead } of placedLeads(document)) {
      expect(lead.on).toBeDefined();
      if (!lead.on || 'wire' in lead.on) continue;
      expect(endpointPosition(document, catalog, lead.on)).toEqual(lead.at);
    }
  });
});
