import { catalog, type Point } from '@livebench/catalog';
import {
  addPart,
  addWire,
  type CircuitDocument,
  compileNetlist,
  createDocument,
  type Rotation,
  terminalKey,
} from '@livebench/document';
import { beforeEach, expect, test } from 'vitest';
import { connectLandings, findLandings, freeSpot, moveItems, removeAndSettle } from './edits.ts';
import { wirePath } from './geometry.ts';
import { pullOut } from './pulling.ts';
import { shareWays } from './sharing.ts';

let circuit: CircuitDocument;
beforeEach(() => {
  circuit = createDocument('Test');
});

const place = (type: string, x: number, y: number, rotation: Rotation = 0): string => {
  const definition = catalog.get(type);
  if (!definition) throw new Error(`No part type ${type}`);
  return addPart(circuit, definition, { x, y }, { rotation }).id;
};
const wire = (from: string, to: string, via: Point[] = []) => {
  const [a = '', b = ''] = from.split('.');
  const [c = '', d = ''] = to.split('.');
  return addWire(circuit, { part: a, terminal: b }, { part: c, terminal: d }, via);
};
const netOf = (part: string, terminal: string) =>
  compileNetlist(circuit, catalog).terminalNets.get(terminalKey(part, terminal));
const paths = () => Object.values(circuit.wires).map((its) => wirePath(circuit, catalog, its));
const take = (ids: string[], pull: 'open' | 'join') => {
  const isJoined = pullOut(circuit, catalog, new Set(ids), pull);
  moveItems(circuit, catalog, new Set(ids), { x: 0, y: 12 });
  return isJoined;
};

/** Three resistors in a row. Their legs are two to the left and right of their middle. */
function row() {
  const ids = [place('resistor', 0, 0), place('resistor', 8, 0), place('resistor', 16, 0)] as const;
  wire(`${ids[0]}.b`, `${ids[1]}.a`);
  wire(`${ids[1]}.b`, `${ids[2]}.a`);
  return ids;
}

test('a part comes out and leaves its wires open where its legs were', () => {
  const [a, b, c] = row();
  expect(take([b], 'open')).toBe(true);
  expect(Object.values(circuit.junctions).map(({ at }) => at)).toEqual([
    { x: 6, y: 0 },
    { x: 10, y: 0 },
  ]);
  expect(new Set([netOf(a, 'b'), netOf(b, 'a'), netOf(b, 'b'), netOf(c, 'a')]).size).toBe(4);
});

test('a part comes out and the wires it was between become one', () => {
  const [a, b, c] = row();
  expect(take([b], 'join')).toBe(true);
  expect(paths()).toEqual([
    [
      { x: 2, y: 0 },
      { x: 14, y: 0 },
    ],
  ]);
  expect(circuit.junctions).toEqual({});
  expect(netOf(a, 'b')).toBe(netOf(c, 'a'));
  expect(netOf(b, 'a')).not.toBe(netOf(a, 'b'));
});

test('several parts in a row come out together, still connected with each other', () => {
  const [a, b, c] = row();
  const d = place('resistor', 24, 0);
  wire(`${c}.b`, `${d}.a`);
  take([b, c], 'join');
  expect(netOf(a, 'b')).toBe(netOf(d, 'a'));
  expect(netOf(b, 'b')).toBe(netOf(c, 'a'));
  expect(netOf(b, 'a')).not.toBe(netOf(a, 'b'));
});

test('parts that are not connected with each other come out one by one', () => {
  const [a, b, c] = row();
  const d = place('resistor', 24, 0);
  const e = place('resistor', 32, 0);
  wire(`${c}.b`, `${d}.a`);
  wire(`${d}.b`, `${e}.a`);
  take([b, d], 'join');
  expect(netOf(a, 'b')).toBe(netOf(c, 'a'));
  expect(netOf(c, 'b')).toBe(netOf(e, 'a'));
  expect(netOf(a, 'b')).not.toBe(netOf(c, 'b'));
});

test('a part between three connections leaves all of them open', () => {
  const middle = place('npn', 0, 0);
  const others = ['base', 'collector', 'emitter'].map((leg, index) => {
    const other = place('resistor', 20, index * 6 - 6);
    wire(`${middle}.${leg}`, `${other}.a`, []);
    return other;
  });
  expect(
    catalog
      .get('npn')
      ?.terminals.map(({ id }) => id)
      .sort(),
  ).toEqual(['base', 'collector', 'emitter']);
  expect(take([middle], 'join')).toBe(false);
  expect(new Set(others.map((id) => netOf(id, 'a'))).size).toBe(3);
  expect(Object.keys(circuit.junctions)).toHaveLength(3);
});

test('two wires on one leg stay connected with each other', () => {
  const [a, b, c] = row();
  const d = place('resistor', 6, 8, 90);
  wire(`${b}.a`, `${d}.a`);
  take([b], 'open');
  expect(netOf(a, 'b')).toBe(netOf(d, 'a'));
  expect(netOf(a, 'b')).not.toBe(netOf(c, 'a'));
});

test('parts that touch leave no wire behind that nobody can see', () => {
  const a = place('resistor', 0, 0);
  const b = place('resistor', 4, 0);
  const c = place('resistor', 12, 0);
  wire(`${a}.b`, `${b}.a`);
  wire(`${b}.b`, `${c}.a`);
  const before = structuredClone(circuit);
  take([b], 'open');
  expect(paths()).toEqual([
    [
      { x: 6, y: 0 },
      { x: 10, y: 0 },
    ],
  ]);
  circuit = before;
  take([b], 'join');
  expect(netOf(a, 'b')).toBe(netOf(c, 'a'));
  expect(Object.keys(circuit.wires)).toHaveLength(1);
});

test('a part that is pulled out and deleted leaves its wires joined', () => {
  const [a, b, c] = row();
  pullOut(circuit, catalog, new Set([b]), 'join');
  removeAndSettle(circuit, catalog, new Set([b]));
  expect(netOf(a, 'b')).toBe(netOf(c, 'a'));
});

test('a probe on a wire stays on it when the wires join', () => {
  const [a, b] = row();
  const scope = place('hantek-dso2d15', 0, 20);
  const [, second] = Object.keys(circuit.wires);
  const probe = circuit.parts[scope];
  const [terminal] = Object.keys(catalog.get('hantek-dso2d15')?.face?.sockets ?? {});
  if (!probe || !second || !terminal) throw new Error('No probe');
  probe.leads = { [terminal]: { at: { x: 12, y: 0 }, on: { wire: second } } };
  take([b], 'join');
  expect(netOf(scope, terminal)).toBe(netOf(a, 'b'));
});

test('a part that sat on a wire leaves the wire behind when it is deleted', () => {
  const [a, b, c] = row();
  // Its upper leg is in the middle of the wire between the first two.
  const d = place('capacitor', 4, 2, 90);
  connectLandings(circuit, catalog, findLandings(circuit, catalog, new Set([d])));
  shareWays(circuit, catalog);
  const [top] = ['a', 'b'].filter((leg) => netOf(d, leg) === netOf(a, 'b'));
  expect(top).toBeDefined();
  removeAndSettle(circuit, catalog, new Set([d]));
  expect(netOf(a, 'b')).toBe(netOf(b, 'a'));
  expect(Object.keys(circuit.wires)).toHaveLength(2);
  expect(circuit.junctions).toEqual({});
  expect(netOf(b, 'b')).toBe(netOf(c, 'a'));
});

test('wires that met at a deleted part stay connected, and a single one goes with it', () => {
  const [a, b, c] = row();
  const d = place('resistor', 6, 8, 90);
  wire(`${b}.a`, `${d}.a`);
  removeAndSettle(circuit, catalog, new Set([b]));
  expect(netOf(a, 'b')).toBe(netOf(d, 'a'));
  expect(netOf(c, 'a')).not.toBe(netOf(a, 'b'));
  expect(Object.keys(circuit.wires)).toHaveLength(1);
});

test('a new part keeps its legs off wires', () => {
  const [a] = row();
  const definition = catalog.get('capacitor');
  if (!definition) throw new Error('No capacitor');
  // Between the first two resistors, right on their wire.
  const at = freeSpot(circuit, catalog, definition, { x: 4, y: 0 }, -0.5);
  const id = place('capacitor', at.x, at.y);
  expect(findLandings(circuit, catalog, new Set([id]))).toEqual([]);
  expect(a).not.toBe(id);
});
