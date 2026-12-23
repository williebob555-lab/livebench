import { catalog, type Point } from '@livebench/catalog';
import { addPart, addWire, type CircuitDocument, createDocument } from '@livebench/document';
import { expect, test } from 'vitest';
import { areOnOneWire, drawWire, takeWire } from './drawing.ts';
import {
  connect,
  freeSpot,
  mirrorItems,
  moveItems,
  moveSegment,
  rotateItems,
  type WireTarget,
} from './edits.ts';
import { placedTerminals, samePoint, wirePath, withoutLoops } from './geometry.ts';
import { Router } from './routing.ts';
import { shareWay, wiresOf } from './sharing.ts';

/** The same numbers in every run, so that a failure can be looked at again. */
function dice(seed: number) {
  let state = seed;
  return (sides: number) => {
    state = (state * 1103515245 + 12345) % 2147483648;
    return Math.floor((state / 2147483648) * sides);
  };
}

/** Which terminals are connected with each other by wires. */
function connections(circuit: CircuitDocument): string {
  const parents = new Map<string, string>();
  const root = (id: string): string => {
    const parent = parents.get(id);
    return parent === undefined || parent === id ? id : root(parent);
  };
  const idOf = (end: CircuitDocument['wires'][string]['from']) =>
    'junction' in end ? end.junction : `${end.part}/${end.terminal}`;
  for (const { from, to } of Object.values(circuit.wires))
    parents.set(root(idOf(from)), root(idOf(to)));
  const groups = new Map<string, string[]>();
  for (const part of Object.values(circuit.parts)) {
    for (const { id } of catalog.get(part.type)?.terminals ?? []) {
      const key = `${part.id}/${id}`;
      groups.set(root(key), [...(groups.get(root(key)) ?? []), key]);
    }
  }
  return [...groups.values()]
    .map((group) => group.sort().join())
    .sort()
    .join(' ');
}

const TYPES = ['resistor', 'capacitor', 'npn', 'led', 'battery', 'ground'];

function buildRandomly(seed: number): void {
  const roll = dice(seed);
  const somewhere = (): Point => ({ x: roll(30), y: roll(20) });
  const circuit = createDocument('Random');
  for (let count = 3 + roll(6); count > 0; count -= 1) {
    const definition = catalog.get(TYPES[roll(TYPES.length)] as string);
    if (definition)
      addPart(circuit, definition, freeSpot(circuit, catalog, definition, somewhere()));
  }
  const targets = (): WireTarget[] =>
    Object.values(circuit.parts).flatMap((part) => {
      const definition = catalog.get(part.type);
      return definition
        ? placedTerminals(part, definition).map(
            ({ end, at }): WireTarget => ({ kind: 'end', end, at }),
          )
        : [];
    });
  const any = <T>(items: readonly T[]): T => items[roll(items.length)] as T;
  const oneOf = (ids: string[]) => new Set(ids.filter(() => roll(3) === 0));

  for (let step = 0; step < 25; step += 1) {
    const action = roll(4);
    const wires = Object.values(circuit.wires);
    if (action <= 1) {
      const router = new Router(circuit, catalog);
      let hand = takeWire(circuit, catalog, any(targets()));
      for (let clicks = roll(3); clicks > 0; clicks -= 1) {
        hand = { ...hand, corners: drawWire(hand, somewhere(), router).slice(1), shaped: true };
      }
      const to = any(targets());
      if (areOnOneWire(circuit, hand.from, to)) continue;
      const path = drawWire(hand, to, router);
      expect(samePoint(path.at(-1) as Point, to.at)).toBe(true);
      const expected = structuredClone(circuit);
      if (hand.from.kind === 'end' && to.kind === 'end') addWire(expected, hand.from.end, to.end);
      connect(circuit, catalog, hand.from, to, path.slice(1, -1), { shaped: hand.shaped });
      expect(connections(circuit)).toBe(connections(expected));
      // The wires of this connection meet in joints and nowhere else.
      for (const end of to.kind === 'end' ? [to.end] : []) {
        const [any] = wiresOf(circuit, end);
        const known = JSON.stringify(circuit.wires);
        if (any) shareWay(circuit, catalog, any);
        expect(JSON.stringify(circuit.wires)).toBe(known);
      }
    } else {
      const before = connections(circuit);
      if (action === 2) {
        const ids = oneOf([...Object.keys(circuit.parts), ...Object.keys(circuit.junctions)]);
        const how = roll(3);
        if (how === 0) moveItems(circuit, catalog, ids, { x: roll(15) - 7, y: roll(15) - 7 });
        else if (how === 1) rotateItems(circuit, catalog, ids, 1);
        else mirrorItems(circuit, catalog, ids);
      } else if (wires.length > 0) {
        const wire = any(wires);
        const pieces = (wirePath(circuit, catalog, wire)?.length ?? 1) - 1;
        moveSegment(circuit, catalog, wire.id, roll(pieces), somewhere());
      }
      expect(connections(circuit)).toBe(before);
    }
    for (const wire of Object.values(circuit.wires)) {
      const path = wirePath(circuit, catalog, wire) ?? [];
      // It would come back shorter if it ran over itself, and with corners if it were slanted.
      expect(lengthOf(withoutLoops(path))).toBe(lengthOf(path));
      for (const [index, point] of path.slice(1).entries()) {
        const last = path[index] as Point;
        expect(point.x === last.x || point.y === last.y).toBe(true);
      }
    }
  }
}

const lengthOf = (path: readonly Point[]): number =>
  path.reduce((sum, point, index) => {
    const last = path[index - 1] ?? point;
    return sum + Math.abs(point.x - last.x) + Math.abs(point.y - last.y);
  }, 0);

test('wires stay square, connected and free of loops whatever is done to a circuit', () => {
  for (let seed = 1; seed <= 40; seed += 1) buildRandomly(seed);
}, 30_000);
