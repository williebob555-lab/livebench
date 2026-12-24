import { catalog, type PartDefinition } from '@livebench/catalog';
import { beforeEach, describe, expect, test } from 'vitest';
import {
  addPart,
  addWire,
  type CircuitDocument,
  compileNetlist,
  createDocument,
  DocumentStore,
  deviceId,
  endpointPosition,
  parseDocument,
  partToBench,
  removeItems,
  serializeDocument,
  setParam,
  splitWire,
  terminalKey,
} from './index.ts';

const definition = (type: string): PartDefinition => {
  const found = catalog.get(type);
  if (!found) throw new Error(`No part type ${type}`);
  return found;
};

let store: DocumentStore;
beforeEach(() => {
  store = new DocumentStore(createDocument('Test'));
});

const place = (type: string, x = 0, y = 0): string => {
  let id = '';
  store.edit(`Add ${type}`, (draft) => {
    id = addPart(draft, definition(type), { x, y }).id;
  });
  return id;
};
const connect = (a: string, ta: string, b: string, tb: string): string => {
  let id = '';
  store.edit('Add wire', (draft) => {
    id = addWire(draft, { part: a, terminal: ta }, { part: b, terminal: tb })?.id ?? '';
  });
  return id;
};
const wires = (document: CircuitDocument) => Object.values(document.wires);

describe('store', () => {
  test('undoes and redoes with labels', () => {
    const id = place('resistor');
    expect(store.history()).toEqual({ undo: 'Add resistor', redo: null });
    store.undo();
    expect(store.get().parts).toEqual({});
    expect(store.history()).toEqual({ undo: null, redo: 'Add resistor' });
    store.redo();
    expect(store.get().parts[id]?.name).toBe('R1');
  });

  test('turns a gesture into one step, measured from where it began', () => {
    const id = place('resistor');
    const drag = store.gesture('Move R1');
    for (let x = 1; x <= 5; x += 1) {
      drag.update((draft) => {
        const part = draft.parts[id];
        if (part) part.at.x += x;
      });
    }
    drag.commit();
    expect(store.get().parts[id]?.at.x).toBe(5);
    store.undo();
    expect(store.get().parts[id]?.at.x).toBe(0);
    store.undo();
    expect(store.get().parts).toEqual({});
  });

  test('cancelling a gesture restores the document exactly', () => {
    const id = place('resistor');
    const before = store.get();
    const turn = store.gesture('Change resistance');
    turn.update((draft) => setParam(draft, id, 'resistance', 5));
    turn.cancel();
    expect(store.get()).toBe(before);
    turn.update((draft) => setParam(draft, id, 'resistance', 6));
    expect(store.get()).toBe(before);
  });

  test('an edit that changes nothing leaves no history', () => {
    store.edit('Nothing', () => {});
    expect(store.history().undo).toBeNull();
  });

  test('tracks unsaved changes, including edits made while saving', () => {
    expect(store.isModified()).toBe(false);
    place('resistor');
    const written = store.get();
    place('capacitor');
    store.markSaved(written);
    expect(store.isModified()).toBe(true);
    store.markSaved(store.get());
    expect(store.isModified()).toBe(false);
  });
});

describe('operations', () => {
  test('names fill the first gap', () => {
    const first = place('resistor');
    place('resistor');
    store.edit('Delete', (draft) => removeItems(draft, [first]));
    const third = place('resistor');
    expect(store.get().parts[third]?.name).toBe('R1');
  });

  test('refuses to wire a terminal to itself and never duplicates a wire', () => {
    const a = place('resistor');
    const b = place('resistor', 6);
    expect(connect(a, 'a', a, 'a')).toBe('');
    expect(connect(a, 'b', b, 'a')).toBe(connect(b, 'a', a, 'b'));
    expect(wires(store.get())).toHaveLength(1);
  });

  test('removing a part removes its wires', () => {
    const a = place('resistor');
    const b = place('resistor', 6);
    connect(a, 'b', b, 'a');
    store.edit('Delete', (draft) => removeItems(draft, [b]));
    expect(wires(store.get())).toEqual([]);
  });

  test('splitting a wire and removing the branch gives the original path back', () => {
    const a = place('resistor');
    const b = place('resistor', 10, 4);
    const c = place('resistor', 5, 8);
    const wire = connect(a, 'b', b, 'a');
    store.edit('Bend', (draft) => {
      const target = draft.wires[wire];
      if (target)
        target.via = [
          { x: 5, y: 0 },
          { x: 5, y: 4 },
        ];
    });
    store.edit('Branch', (draft) => {
      const end = splitWire(draft, wire, 1, { x: 5, y: 2 });
      if (end) addWire(draft, end, { part: c, terminal: 'a' });
    });
    expect(wires(store.get())).toHaveLength(3);
    const { terminalNets } = compileNetlist(store.get(), catalog);
    const nets = [terminalKey(a, 'b'), terminalKey(b, 'a'), terminalKey(c, 'a')];
    expect(new Set(nets.map((key) => terminalNets.get(key))).size).toBe(1);

    store.edit('Delete', (draft) => removeItems(draft, [c]));
    expect(store.get().junctions).toEqual({});
    const [merged] = wires(store.get());
    expect([merged?.from, merged?.to]).toEqual([
      { part: a, terminal: 'b' },
      { part: b, terminal: 'a' },
    ]);
    expect(merged?.via).toEqual([
      { x: 5, y: 0 },
      { x: 5, y: 2 },
      { x: 5, y: 4 },
    ]);
  });
});

describe('instruments', () => {
  test('become several devices with ids of their own', () => {
    const scope = place('hantek-dso2d15');
    const r = place('resistor');
    connect(scope, 'ch2', r, 'a');
    const { netlist, terminalNets, problems } = compileNetlist(store.get(), catalog);
    const devices = netlist.devices.filter((device) => device.id !== r);
    expect(devices.map((device) => device.id)).toEqual(
      ['ch1', 'ch2', 'generator', 'calibrator'].map((id) => deviceId(scope, id)),
    );
    expect(devices[1]?.nets).toEqual([terminalNets.get(terminalKey(r, 'a')), 0]);
    // The resistor's other end is open; unused sockets are not worth a warning.
    expect(problems.filter((problem) => problem.kind === 'unconnected')).toHaveLength(1);
  });

  test('ground clips are earth, so they ground the circuit once connected', () => {
    const scope = place('hantek-dso2d15');
    const supply = place('korad-u202');
    connect(supply, 'plus', scope, 'ch1');
    const kinds = () => compileNetlist(store.get(), catalog).problems.map(({ kind }) => kind);
    expect(kinds()).toContain('no-ground');
    connect(supply, 'minus', scope, 'ch1Ground');
    expect(kinds()).toEqual([]);
    expect(
      compileNetlist(store.get(), catalog).terminalNets.get(terminalKey(supply, 'minus')),
    ).toBe(0);
  });
});

describe('geometry', () => {
  test('mirrors, then rotates clockwise, then moves', () => {
    const at = { x: 10, y: 10 };
    const point = { x: 2, y: 0 };
    expect(partToBench({ at, rotation: 90, mirrored: false }, point)).toEqual({ x: 10, y: 12 });
    expect(partToBench({ at, rotation: 90, mirrored: true }, point)).toEqual({ x: 10, y: 8 });
  });

  test('finds terminals on the bench', () => {
    const id = place('resistor', 4, 1);
    const end = { part: id, terminal: 'b' };
    expect(endpointPosition(store.get(), catalog, end)).toEqual({ x: 6, y: 1 });
    expect(endpointPosition(store.get(), catalog, { junction: 'none' })).toBeUndefined();
  });
});

describe('netlist', () => {
  test('a clamp joins its wires, and the one beside it stays apart', () => {
    const [battery, block, r] = [place('battery'), place('screw-terminal-2'), place('resistor')];
    connect(battery, 'plus', block, '1');
    connect(r, 'a', block, '1');
    connect(r, 'b', block, '2');
    const { terminalNets, netlist } = compileNetlist(store.get(), catalog);
    const net = (part: string, terminal: string) => terminalNets.get(terminalKey(part, terminal));
    expect(net(r, 'a')).toBe(net(battery, 'plus'));
    expect(net(r, 'b')).not.toBe(net(r, 'a'));
    expect(netlist.devices.map(({ id }) => id)).toEqual([battery, r]);
  });

  test('the size of an LED is no business of the engine', () => {
    const led = place('led');
    store.edit('Size', (draft) => setParam(draft, led, 'size', 3));
    const [device] = compileNetlist(store.get(), catalog).netlist.devices;
    expect(device?.params).not.toHaveProperty('size');
  });

  test('puts everything joined to any ground on net 0', () => {
    const r = place('resistor');
    const c = place('capacitor', 6);
    const g1 = place('ground', 0, 4);
    const g2 = place('ground', 8, 4);
    connect(r, 'b', c, 'a');
    const toGround = connect(r, 'a', g1, 'gnd');
    connect(c, 'b', g2, 'gnd');
    const { netlist, netCount, wireNets, problems } = compileNetlist(store.get(), catalog);
    expect(netCount).toBe(2);
    expect(netlist.devices.map((device) => device.nets)).toEqual([
      [0, 1],
      [1, 0],
    ]);
    expect(netlist.devices[0]).toEqual({
      id: r,
      model: 'resistor',
      preset: null,
      nets: [0, 1],
      params: { resistance: 1000, power_rating: 0.25 },
    });
    expect(wireNets.get(toGround)).toBe(0);
    expect(problems).toEqual([]);
  });

  test('a wire between two empty holes is not a net of the simulation', () => {
    const r = place('resistor');
    const ground = place('ground', 0, 4);
    connect(r, 'a', ground, 'gnd');
    const before = compileNetlist(store.get(), catalog);
    const board = place('breadboard-mini', 0, 20);
    const holes = catalog.get('breadboard-mini')?.board?.holes ?? [];
    const [one] = holes;
    const other = holes.find(({ strip }) => strip !== one?.strip);
    if (!one || !other) throw new Error('No holes');
    const jumper = connect(board, one.id, board, other.id);
    const after = compileNetlist(store.get(), catalog);
    expect(after.netCount).toBe(before.netCount);
    expect(after.wireNets.get(jumper)).toBeGreaterThanOrEqual(after.netCount);
  });

  test('a part in the component tester needs no ground', () => {
    const tester = place('lcr-t4');
    const resistor = place('resistor');
    connect(resistor, 'a', tester, '1-11');
    connect(resistor, 'b', tester, '2-12');
    const problems = () => compileNetlist(store.get(), catalog).problems;
    expect(problems()).toEqual([]);
    place('battery');
    expect(problems().map(({ kind }) => kind)).toContain('no-ground');
  });

  test('a part that is tested with a multimeter needs no ground', () => {
    const meter = place('multimeter');
    const chain = [place('resistor'), place('resistor'), place('resistor')] as const;
    connect(meter, 'volts', chain[0], 'a');
    connect(chain[0], 'b', chain[1], 'a');
    connect(chain[1], 'b', chain[2], 'a');
    connect(chain[2], 'b', meter, 'common');
    const kinds = () => compileNetlist(store.get(), catalog).problems.map(({ kind }) => kind);
    expect(kinds()).toEqual(['no-ground']);
    store.edit('Turn', (draft) => {
      const part = draft.parts[meter];
      if (part) part.params.mode = 'ohms';
    });
    expect(kinds()).toEqual([]);
  });

  test('names a supply whose two ends are wired together, before anything else', () => {
    const battery = place('battery');
    const ground = place('ground');
    place('resistor');
    connect(battery, 'minus', ground, 'gnd');
    const kinds = () => compileNetlist(store.get(), catalog).problems.map(({ kind }) => kind);
    expect(kinds()).not.toContain('shorted');
    connect(battery, 'plus', ground, 'gnd');
    expect(kinds()[0]).toBe('shorted');
  });

  test('reports a missing ground and loose terminals', () => {
    place('resistor');
    const { problems } = compileNetlist(store.get(), catalog);
    expect(problems.map((problem) => problem.kind)).toEqual([
      'no-ground',
      'unconnected',
      'unconnected',
    ]);
  });
});

describe('file', () => {
  test('survives a round trip', () => {
    const a = place('resistor');
    const b = place('ground', 0, 4);
    connect(a, 'a', b, 'gnd');
    expect(parseDocument(serializeDocument(store.get()))).toEqual(store.get());
  });

  test.each([
    ['not JSON', '{', 'damaged'],
    ['another format', '{"format":"other","version":1}', 'not a LiveBench circuit'],
    ['a newer version', '{"format":"livebench","version":99}', 'newer version'],
    ['missing content', '{"format":"livebench","version":1,"id":"x","title":"y"}', 'damaged'],
  ])('refuses %s with an explanation', (_, text, message) => {
    expect(() => parseDocument(text)).toThrow(message);
  });

  test('leaves out a wire that leads nowhere, and says so', () => {
    const [a, b] = [place('resistor'), place('ground', 0, 4)];
    const good = connect(a, 'a', b, 'gnd');
    const document = structuredClone(store.get()) as CircuitDocument;
    document.wires.w = {
      id: 'w',
      from: { junction: 'x' },
      to: { part: a, terminal: 'b' },
      via: [],
    };
    const part = document.parts[a];
    if (part) part.leads = { tip: { at: { x: 1, y: 2 }, on: { wire: 'w' } } } as typeof part.leads;
    let lost = 0;
    const read = parseDocument(serializeDocument(document), (count) => (lost = count));
    expect(lost).toBe(1);
    expect(Object.keys(read.wires)).toEqual([good]);
    expect(read.parts[a]?.leads).toEqual({ tip: { at: { x: 1, y: 2 } } });

    // The lead alone can be wrong too.
    delete document.wires.w;
    const again = parseDocument(serializeDocument(document));
    expect(again.parts[a]?.leads).toEqual({ tip: { at: { x: 1, y: 2 } } });
  });
});
