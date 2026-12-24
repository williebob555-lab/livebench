import { catalog, type PartDefinition } from '@livebench/catalog';
import { describe, expect, test } from 'vitest';
import {
  addPart,
  DocumentStore,
  formulaOf,
  linkProblem,
  parseDocument,
  readLink,
  removeItems,
  serializeDocument,
  setParam,
} from './index.ts';
import { createDocument } from './types.ts';

const definition = (type: string): PartDefinition => {
  const found = catalog.get(type);
  if (!found) throw new Error(`There is no ${type}`);
  return found;
};

/** R1 to R3 and a capacitor C1, with ids like their names in small letters. */
function bench() {
  const store = new DocumentStore(createDocument('Test'));
  store.edit('Build', (draft) => {
    for (const id of ['r1', 'r2', 'r3']) {
      addPart(draft, definition('resistor'), { x: 0, y: 0 }, { id, params: { resistance: 1000 } });
    }
    addPart(draft, definition('capacitor'), { x: 0, y: 0 }, { id: 'c1' });
  });
  const link = (id: string, formula: string, param = 'resistance') => {
    const { link } = readLink(store.get(), id, param, formula);
    store.edit('Link', (draft) => {
      const part = draft.parts[id];
      if (part) part.links = { ...part.links, [param]: link };
    });
  };
  const set = (id: string, value: number) =>
    store.edit('Set', (draft) => setParam(draft, id, 'resistance', value));
  const value = (id: string) => store.get().parts[id]?.params.resistance;
  return { store, link, set, value };
}

describe('a linked setting', () => {
  test('follows the other part, also through several parts, as one step to undo', () => {
    const { store, link, set, value } = bench();
    link('r2', '2 * R1.R');
    link('r3', 'R2.R + 470');
    set('r1', 4700);
    expect([value('r2'), value('r3')]).toEqual([9400, 9870]);
    store.undo();
    expect([value('r1'), value('r2'), value('r3')]).toEqual([1000, 2000, 2470]);
    store.redo();
    expect(value('r3')).toBe(9870);
  });

  test('follows while a slider moves', () => {
    const { store, link, value } = bench();
    link('r2', 'R1.R / 2');
    const gesture = store.gesture('Change R1');
    gesture.update((draft) => setParam(draft, 'r1', 'resistance', 300));
    expect(value('r2')).toBe(150);
    gesture.cancel();
    expect(value('r2')).toBe(500);
  });

  test('keeps following a part with a new name', () => {
    const { store, link, set, value } = bench();
    link('r2', '2 R1');
    store.edit('Rename', (draft) => {
      if (draft.parts.r1) draft.parts.r1.name = 'Upper one';
    });
    expect(formulaOf(store.get(), 'r2', 'resistance')).toBe('2 Upper_one.R');
    set('r1', 50);
    expect(value('r2')).toBe(100);
    link('r3', 'Upper_one.R');
    expect(value('r3')).toBe(50);
  });

  test('becomes a plain value when it is set by hand', () => {
    const { store, link, set, value } = bench();
    link('r2', '2 * R1.R');
    set('r2', 330);
    set('r1', 10);
    expect(value('r2')).toBe(330);
    expect(store.get().parts.r2?.links).toBeUndefined();
  });

  test('keeps its last value when the other part is deleted, and undo links it again', () => {
    const { store, link, set, value } = bench();
    link('r2', '2 * R1.R');
    link('r3', 'R2.R');
    store.edit('Delete', (draft) => removeItems(draft, ['r1']));
    expect(value('r2')).toBe(2000);
    expect(formulaOf(store.get(), 'r2', 'resistance')).toBeUndefined();
    // It still follows R2, which is there.
    expect(formulaOf(store.get(), 'r3', 'resistance')).toBe('R2.R');
    store.undo();
    set('r1', 20);
    expect(value('r3')).toBe(40);
  });

  test('keeps its value where the formula has none that fits, and says why', () => {
    const { store, link, set, value } = bench();
    link('r2', '1Mohm / (R1.R - 500)* 1ohm');
    const before = value('r2');
    set('r1', 500);
    expect(value('r2')).toBe(before);
    expect(linkProblem(store.get(), 'r2', 'resistance')).toBeDefined();
    set('r1', 1000);
    expect(linkProblem(store.get(), 'r2', 'resistance')).toBeUndefined();
  });

  test('is saved with the circuit', () => {
    const { store, link } = bench();
    link('r2', '2 * R1.R');
    const read = parseDocument(serializeDocument(store.get()));
    expect(formulaOf(read, 'r2', 'resistance')).toBe('2 * R1.R');
  });

  test.each([
    ['R2.R', 'circle'],
    ['R1.R + R3.R', 'circle'],
    ['2 * R1.R + R9.R', 'no setting R9.R'],
    ['C1.C', 'in F'],
    ['R1.R * 1000000000000', 'out of range'],
    ['R1.R *', 'not a value'],
  ])('cannot be %s', (formula, reason) => {
    const { store, link } = bench();
    link('r3', 'R2.R');
    expect(() => readLink(store.get(), 'r2', 'resistance', formula)).toThrow(reason);
  });
});
