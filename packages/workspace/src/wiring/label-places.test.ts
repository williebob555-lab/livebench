import { readdirSync, readFileSync } from 'node:fs';
import { catalog } from '@livebench/catalog';
import {
  addPart,
  addWire,
  type CircuitDocument,
  createDocument,
  type Rotation,
} from '@livebench/document';
import { expect, test } from 'vitest';
import { boxesOverlap, wirePath } from './geometry.ts';
import { placeLabels, visibleBox } from './label-places.ts';

function circuitWith(...parts: [type: string, x: number, y: number, rotation?: Rotation][]) {
  const circuit = createDocument('Test');
  const ids = parts.map(([type, x, y, rotation = 0]) => {
    const definition = catalog.get(type);
    if (!definition) throw new Error(`No part type ${type}`);
    return addPart(circuit, definition, { x, y }, { rotation }).id;
  });
  return { circuit, ids };
}

test('text is above a lying part and to the right of an upright one', () => {
  const { circuit, ids } = circuitWith(['resistor', 0, 0], ['resistor', 10, 0, 90]);
  const places = placeLabels(circuit, catalog);
  expect(ids.map((id) => places.get(id)?.side)).toEqual(['above', 'right']);
});

test('text is beside a transistor, on the side without a leg', () => {
  const { circuit, ids } = circuitWith(['npn', 0, 0], ['npn', 20, 0, 180]);
  const places = placeLabels(circuit, catalog);
  expect(ids.map((id) => places.get(id)?.side)).toEqual(['right', 'left']);
});

test('text moves to the other side of a part rather than over its neighbor', () => {
  const { circuit, ids } = circuitWith(['resistor', 0, 0, 90], ['resistor', 2, 0, 90]);
  const places = placeLabels(circuit, catalog);
  expect(ids.map((id) => places.get(id)?.side)).toEqual(['left', 'right']);
  for (const id of ids) {
    for (const part of Object.values(circuit.parts)) {
      const definition = catalog.get(part.type);
      const label = places.get(id);
      if (part.id === id || !definition || !label) continue;
      const body = visibleBox(part, definition);
      expect(label.boxes.some((box) => boxesOverlap(box, body))).toBe(false);
    }
  }
});

test('stacked parts keep their text apart', () => {
  const { circuit, ids } = circuitWith(['resistor', 0, 0], ['resistor', 0, 2]);
  const places = placeLabels(circuit, catalog);
  expect(ids.map((id) => places.get(id)?.side)).toEqual(['above', 'below']);
});

test('text in a tall stack goes into one line between the parts', () => {
  const { circuit, ids } = circuitWith(
    ['resistor', 0, 0],
    ['resistor', 0, 2],
    ['resistor', 0, 4],
    ['resistor', 0, 6],
  );
  const places = placeLabels(circuit, catalog);
  const boxes = ids.flatMap((id) => (places.get(id)?.boxes ?? []).map((box) => ({ id, box })));
  for (const [index, { id, box }] of boxes.entries()) {
    expect(boxes.slice(index + 1).some((other) => boxesOverlap(box, other.box))).toBe(false);
    for (const part of Object.values(circuit.parts)) {
      const definition = catalog.get(part.type);
      if (definition && part.id !== id)
        expect(boxesOverlap(box, visibleBox(part, definition))).toBe(false);
    }
  }
});

test('text beside a potentiometer makes room for the wire to its slider', () => {
  const { circuit, ids } = circuitWith(['potentiometer', 0, 0, 90], ['resistor', -3, 0, 90]);
  const [part = '', neighbor = ''] = ids;
  const slider = catalog.get('potentiometer')?.terminals.find(({ id }) => id === 'wiper');
  expect(slider).toBeDefined();
  addWire(circuit, { part, terminal: 'wiper' }, { part: neighbor, terminal: 'a' }, [
    { x: 5, y: 0 },
    { x: 5, y: -6 },
    { x: -3, y: -6 },
  ]);
  const place = placeLabels(circuit, catalog).get(part);
  expect(place?.boxes.some(({ y, height }) => y < 0 && y + height > 0)).toBe(false);
});

const circuits = new URL('../../../examples/src/circuits/', import.meta.url);

test.each(readdirSync(circuits))(
  'no wire runs through a name in the ready-made %s',
  (file: string) => {
    const circuit: CircuitDocument = JSON.parse(readFileSync(new URL(file, circuits), 'utf8'));
    const crossed = [...placeLabels(circuit, catalog)].filter(([, { boxes }]) =>
      Object.values(circuit.wires).some((wire) => {
        const path = wirePath(circuit, catalog, wire) ?? [];
        return path.slice(1).some((to, index) => {
          const from = path[index] ?? to;
          const line = {
            x: Math.min(from.x, to.x),
            y: Math.min(from.y, to.y),
            width: Math.abs(from.x - to.x),
            height: Math.abs(from.y - to.y),
          };
          return boxes.some((box) => boxesOverlap(box, line));
        });
      }),
    );
    expect(crossed.map(([id]) => circuit.parts[id]?.name)).toEqual([]);
  },
);
