import { catalog, type Point } from '@livebench/catalog';
import {
  addPart,
  addWire,
  type CircuitDocument,
  compileNetlist,
  createDocument,
  type Endpoint,
  type Part,
  removeItems,
} from '@livebench/document';
import { beforeEach, describe, expect, test } from 'vitest';
import { hitTest } from '../hit.ts';
import { bridgedParts, plugIn, riders, towardsHoles } from './boards.ts';
import { wireShares } from './currents.ts';
import {
  connect,
  copyItems,
  mirrorItems,
  moveItems,
  pasteFragment,
  rotateItems,
  targetAt,
  type WireTarget,
} from './edits.ts';
import { placedTerminals, wirePath } from './geometry.ts';
import { Router } from './routing.ts';

let circuit: CircuitDocument;
let board: Part;

const put = (
  type: string,
  at: Point,
  options: { preset?: string; rotation?: 0 | 90 } = {},
): Part => {
  const definition = catalog.get(type);
  if (!definition) throw new Error(`No ${type}`);
  const part = addPart(circuit, definition, at, options);
  plugIn(circuit, catalog, new Set([part.id]));
  return part;
};
const net = (part: Part, terminal: string) =>
  compileNetlist(circuit, catalog).terminalNets.get(`${part.id}/${terminal}`);
const terminal = (part: Part, id: string): Point => {
  const definition = catalog.get(part.type);
  const found =
    definition && placedTerminals(part, definition).find(({ end }) => end.terminal === id);
  if (!found) throw new Error(`No terminal ${id}`);
  return found.at;
};
const holesOf = (part: Part): Record<string, string> =>
  Object.fromEntries(
    Object.values(circuit.wires).flatMap(({ plugged, from, to }) =>
      plugged && 'part' in from && 'part' in to && from.part === part.id
        ? [[from.terminal, to.terminal]]
        : [],
    ),
  );

beforeEach(() => {
  circuit = createDocument('Test');
  board = put('breadboard', { x: 0, y: 0 });
});

describe('the board', () => {
  test('has 300 holes in 60 strips and four rails', () => {
    const { joined = [], terminals } = catalog.get('breadboard') ?? {};
    expect(terminals).toHaveLength(400);
    expect(joined.filter((strip) => strip.length === 5)).toHaveLength(60);
    expect(joined.filter((strip) => strip.length === 25)).toHaveLength(4);
  });

  test('adds no nets and no complaints by itself', () => {
    const { netCount, netlist, problems } = compileNetlist(circuit, catalog);
    expect(netCount).toBe(0);
    expect(netlist.devices).toEqual([]);
    expect(problems).toEqual([]);
  });
});

describe('plugged-in parts', () => {
  test('share a net when their pins are in one column, but not across the channel', () => {
    const a = put('resistor', { x: 0, y: 3 });
    const b = put('resistor', { x: 4, y: 5 });
    const c = put('resistor', { x: 4, y: -2 });
    expect(holesOf(a)).toEqual({ a: 'd13', b: 'd17' });
    expect(net(a, 'b')).toBe(net(b, 'a'));
    expect(net(a, 'b')).not.toBe(net(c, 'a'));
    expect(net(board, 'a17')).toBe(net(a, 'b'));
    expect(net(board, 'a30')).toBeUndefined();
  });

  test('come out when they are moved, and go into the new holes', () => {
    const a = put('resistor', { x: 0, y: 3 });
    moveItems(circuit, catalog, new Set([a.id]), { x: 1, y: 1 });
    expect(holesOf(a)).toEqual({ a: 'c14', b: 'c18' });
    moveItems(circuit, catalog, new Set([a.id]), { x: 0, y: 40 });
    expect(circuit.wires).toEqual({});
    expect(a.onBoard).toBeUndefined();
  });

  test('stay in their holes when the board is moved or turned', () => {
    const a = put('resistor', { x: 0, y: 3 });
    const before = holesOf(a);
    expect([...riders(circuit, catalog, new Set([board.id]))]).toEqual([a.id]);
    moveItems(circuit, catalog, new Set([board.id]), { x: 5, y: -7 });
    expect(a.at).toEqual({ x: 5, y: -4 });
    expect(holesOf(a)).toEqual(before);
    rotateItems(circuit, catalog, new Set([board.id]), 1);
    expect(holesOf(a)).toEqual(before);
    mirrorItems(circuit, catalog, new Set([board.id, a.id]));
    expect(holesOf(a)).toEqual(before);
  });

  test('keep the wires that were drawn to them', () => {
    const a = put('resistor', { x: 0, y: 3 });
    const ground = put('ground', { x: 0, y: 30 });
    addWire(circuit, { part: a.id, terminal: 'a' }, { part: ground.id, terminal: 'gnd' });
    moveItems(circuit, catalog, new Set([a.id]), { x: 1, y: 0 });
    expect(net(a, 'a')).toBe(0);
  });

  test('are copied together with their board', () => {
    const a = put('resistor', { x: 0, y: 3 });
    const fragment = copyItems(circuit, new Set([board.id, a.id]));
    const ids = pasteFragment(circuit, catalog, fragment, { x: 0, y: 40 });
    const copy = Object.values(circuit.parts).find(
      (part) => ids.has(part.id) && part.name === 'R2',
    );
    expect(copy && holesOf(copy)).toEqual(holesOf(a));
  });

  test('that bridge a strip are pointed out', () => {
    put('resistor', { x: 0, y: 3 });
    const upright = put('resistor', { x: 3, y: 4 }, { rotation: 90 });
    expect(bridgedParts(circuit, catalog)).toEqual([upright]);
  });
});

describe('other boards', () => {
  test.each([
    ['breadboard-full', 830, 126 + 4],
    ['breadboard-mini', 170, 34],
    ['perfboard-2x8', 168, 168],
    ['perfboard-3x7', 240, 240],
    ['perfboard-4x6', 280, 280],
    ['perfboard-5x7', 432, 432],
  ])('%s has %i holes in %i groups', (type, holes, groups) => {
    const definition = catalog.get(type);
    expect(definition?.board?.holes).toHaveLength(holes);
    expect(new Set(definition?.terminals.map(({ id }) => id)).size).toBe(holes);
    expect(definition?.joined).toHaveLength(groups);
    const { x = 0, y = 0, width = 0, height = 0 } = definition?.symbol.bounds ?? {};
    for (const { at } of definition?.board?.holes ?? []) {
      expect(Number.isInteger(at.x) && Number.isInteger(at.y)).toBe(true);
      expect(at.x > x && at.x < x + width && at.y > y && at.y < y + height).toBe(true);
    }
  });

  test('a prototype board connects nothing by itself, and a wire between two holes does', () => {
    const plate = put('perfboard-4x6', { x: 0, y: 40 });
    const a = put('resistor', { x: -4, y: 40 });
    const b = put('resistor', { x: 4, y: 40 });
    const [left, right] = [holesOf(a).b, holesOf(b).a] as [string, string];
    expect(net(a, 'b')).not.toBe(net(b, 'a'));
    addWire(circuit, { part: plate.id, terminal: left }, { part: plate.id, terminal: right });
    expect(net(a, 'b')).toBe(net(b, 'a'));
  });
});

describe('drawn wires on a board', () => {
  test('outlive a pin that was put into the hole they go to', () => {
    const part = put('resistor', { x: 0, y: 3 });
    addWire(circuit, { part: part.id, terminal: 'b' }, { part: board.id, terminal: 'd20' });
    const ids = new Set([part.id]);
    moveItems(circuit, catalog, ids, { x: 3, y: 0 });
    expect(holesOf(part).b).toBe('d20');
    moveItems(circuit, catalog, ids, { x: 0, y: 1 });
    const drawn = Object.values(circuit.wires).filter(({ plugged }) => !plugged);
    expect(drawn).toHaveLength(1);
    expect(net(part, 'b')).toBe(net(board, 'd20'));
  });

  test('stay square when a part becomes its real package', () => {
    const led = put('npn', { x: 30, y: 3 });
    const other = put('resistor', { x: 30, y: -20 });
    connect(
      circuit,
      catalog,
      targetAt(circuit, catalog, terminal(led, 'emitter')) as WireTarget,
      targetAt(circuit, catalog, terminal(other, 'a')) as WireTarget,
      [{ x: terminal(led, 'emitter').x, y: terminal(other, 'a').y }],
      { shaped: true },
    );
    moveItems(circuit, catalog, new Set([led.id, other.id]), { x: -30, y: 0 });
    expect(circuit.parts[led.id]?.onBoard).toBe(true);
    const [wire] = Object.values(circuit.wires).filter(({ plugged }) => !plugged);
    const path = (wire && wirePath(circuit, catalog, wire)) ?? [];
    expect(path.length).toBeGreaterThan(1);
    for (const [index, { x, y }] of path.slice(1).entries()) {
      expect(path[index]?.x === x || path[index]?.y === y).toBe(true);
    }
  });
});

describe('real packages', () => {
  test('a chip straddles the channel with pin 1 at the lower left', () => {
    const chip = put('timer-555', { x: 0, y: 0 });
    expect(holesOf(chip)).toEqual({
      gnd: 'e14',
      trigger: 'e15',
      out: 'e16',
      reset: 'e17',
      control: 'f17',
      threshold: 'f16',
      discharge: 'f15',
      vcc: 'f14',
    });
    const nets = placedTerminals(chip, catalog.get('timer-555') as never).map(({ end }) =>
      net(chip, end.terminal),
    );
    expect(new Set(nets).size).toBe(8);
  });

  test('a transistor shows the pin order of its type, and is a symbol elsewhere', () => {
    const q = put('npn', { x: 0, y: 3 }, { preset: '2N3904' });
    expect(holesOf(q)).toEqual({ emitter: 'd14', base: 'd15', collector: 'd16' });
    q.preset = 'BC547B';
    plugIn(circuit, catalog, new Set([q.id]));
    expect(holesOf(q)).toEqual({ collector: 'd14', base: 'd15', emitter: 'd16' });
    removeItems(circuit, [board.id]);
    plugIn(circuit, catalog, new Set([q.id]));
    expect(q.onBoard).toBeUndefined();
    expect(circuit.wires).toEqual({});
  });

  test.each(catalog.all().filter((definition) => definition.packageFor))(
    'every pin of $type is placed once, on the grid',
    (definition) => {
      const presets = [undefined, ...(definition.presets ?? []).map(({ id }) => id)];
      for (const preset of presets) {
        const real = definition.packageFor?.({}, preset);
        if (!real) continue;
        const ids = definition.terminals.map(({ id }) => id).sort();
        expect(Object.keys(real.terminals).sort()).toEqual(ids);
        const places = Object.values(real.terminals).map(({ x, y }) => `${x},${y}`);
        expect(new Set(places).size).toBe(ids.length);
        expect(
          Object.values(real.terminals)
            .flatMap(({ x, y }) => [x, y])
            .every(Number.isInteger),
        ).toBe(true);
      }
    },
  );
});

describe('jumper wires', () => {
  const hole = (terminal: string): Endpoint => ({ part: board.id, terminal });

  test('run over the board', () => {
    const router = new Router(circuit, catalog);
    const from = router.end(hole('a5'));
    const to = router.end(hole('a20'));
    expect(from && to && router.route(from, to)).toEqual([]);
  });

  test('go around holes that are in use', () => {
    put('resistor', { x: 0, y: 3 });
    const router = new Router(circuit, catalog);
    const from = router.end(hole('d5'));
    const to = router.end(hole('d20'));
    const path = from && to ? [from.at, ...router.route(from, to), to.at] : [];
    expect(path.length).toBeGreaterThan(2);
  });

  test('carry the current that passes from strip to strip', () => {
    const a = put('resistor', { x: 0, y: 3 });
    const b = put('resistor', { x: 8, y: 3 });
    const jumper = addWire(circuit, hole('a17'), hole('a21'));
    const share = wireShares(circuit, catalog).find(({ wire }) => wire === jumper?.id);
    expect(share?.terminals).toHaveLength(1);
    expect(Math.abs(share?.terminals[0]?.share ?? 0)).toBe(1);
    expect(net(a, 'b')).toBe(net(b, 'a'));
  });
});

test('the pointer finds pins before holes, and the board between them', () => {
  const a = put('resistor', { x: 0, y: 3 });
  const at = (x: number, y: number) => hitTest(circuit, catalog, { x, y }, 0.8);
  expect(at(-2, 3)).toMatchObject({ kind: 'terminal', end: { part: a.id, terminal: 'a' } });
  expect(at(5.1, 5.1)).toMatchObject({
    kind: 'terminal',
    end: { part: board.id, terminal: 'b20' },
  });
  expect(at(5, 0.5)).toEqual({ kind: 'part', id: board.id });
  expect(wirePath(circuit, catalog, Object.values(circuit.wires)[0] as never)).toHaveLength(2);
});

describe('a chip dropped on a board', () => {
  test.each([-4, -2, 0, 1, 2, 5])('%i rows from the groove goes across it', (y) => {
    const chip = put('timer-555', { x: 1, y });
    const by = towardsHoles(circuit, catalog, chip.id);
    moveItems(circuit, catalog, new Set([chip.id]), by);
    const holes = Object.values(holesOf(chip));
    expect(holes.filter((hole) => /^e\d+$/.test(hole))).toHaveLength(4);
    expect(holes.filter((hole) => /^f\d+$/.test(hole))).toHaveLength(4);
  });

  test('a part with one leg beside the holes goes to where both are in one', () => {
    const board = Object.values(circuit.parts).find(({ type }) => type === 'breadboard');
    if (!board) throw new Error('No board');
    const holes = catalog.get('breadboard')?.board?.holes.map(({ at }) => at.x) ?? [];
    const edge = board.at.x + Math.max(...holes);
    const resistor = put('resistor', { x: edge - 1, y: 3 });
    const by = towardsHoles(circuit, catalog, resistor.id);
    expect(by).toEqual({ x: -1, y: 0 });
    moveItems(circuit, catalog, new Set([resistor.id]), by);
    expect(Object.values(holesOf(resistor))).toHaveLength(2);
    expect(towardsHoles(circuit, catalog, resistor.id)).toEqual({ x: 0, y: 0 });
  });

  test('stays where it is off the board, or where it fits', () => {
    const chip = put('timer-555', { x: 60, y: 3 });
    const resistor = put('resistor', { x: 0, y: 3 });
    for (const { id } of [chip, resistor]) {
      expect(towardsHoles(circuit, catalog, id)).toEqual({ x: 0, y: 0 });
    }
  });
});
