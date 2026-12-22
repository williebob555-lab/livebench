import { Catalog, catalog, type PartDefinition } from '@livebench/catalog';
import {
  addPart,
  addWire,
  type CircuitDocument,
  compileNetlist,
  createDocument,
  DocumentStore,
  parseDocument,
  removeItems,
  serializeDocument,
  terminalKey,
} from '@livebench/document';
import { beforeEach, describe, expect, test } from 'vitest';
import { copyItems, pasteFragment } from './edits.ts';
import { contactAt, parkLead, placedLeads, putLead } from './leads.ts';

/** A meter with a probe, its ground clip, a plug and a test point. */
const meter: PartDefinition = {
  type: 'test-meter',
  name: 'Meter',
  prefix: 'M',
  category: 'instrument',
  keywords: [],
  terminals: ['tip', 'clip', 'plug', 'point'].map((id) => ({
    id,
    label: id,
    at: { x: 0, y: 0 },
    leaves: 'down',
  })),
  params: [],
  symbol: { bounds: { x: 0, y: 0, width: 10, height: 5 } },
  face: {
    aspect: 2,
    width: { default: 10, min: 5, max: 20 },
    sockets: {
      tip: { at: { x: 0.5, y: 0.8 }, lead: 'probe' },
      clip: { at: { x: 0.5, y: 0.8 }, lead: 'clip' },
      plug: { at: { x: 0.8, y: 0.8 }, lead: 'plug' },
      point: { at: { x: 0.1, y: 0.2 } },
    },
  },
  explanation: { summary: '', howItWorks: '', inDepth: '' },
  simulation: { kind: 'devices', earthed: ['clip'], devices: () => [] },
};
const parts = new Catalog([...catalog.all(), meter]);

let store: DocumentStore;
let meterId: string;
let wire: string;
const tip = () => ({ part: meterId, terminal: 'tip' });
const plug = () => ({ part: meterId, terminal: 'plug' });
const get = (): CircuitDocument => store.get();
const put = (lead: { part: string; terminal: string }, x: number, y: number) => {
  const contact = contactAt(get(), parts, { x, y }, 0.5, lead);
  store.edit('put', (draft) => putLead(draft, parts, lead, { x, y }, contact));
  return contact;
};
const net = (part: string, terminal: string) =>
  compileNetlist(get(), parts).terminalNets.get(terminalKey(part, terminal));

let r1: string;
let r2: string;
beforeEach(() => {
  store = new DocumentStore(createDocument('test'));
  store.edit('build', (draft) => {
    const place = (type: string, x: number, y: number) =>
      addPart(draft, parts.get(type) as PartDefinition, { x, y }).id;
    r1 = place('resistor', 0, 0);
    r2 = place('resistor', 10, 0);
    meterId = place('test-meter', 0, 10);
    wire = addWire(draft, { part: r1, terminal: 'b' }, { part: r2, terminal: 'a' })?.id as string;
  });
});

describe('leads', () => {
  test('hang below the instrument until they are used', () => {
    const [first, second] = placedLeads(get(), parts, get().parts[meterId] as never);
    expect(first).toMatchObject({ terminal: 'tip', parked: true, from: { x: 5, y: 14 } });
    expect(second?.tip.x).toBeGreaterThan(first?.tip.x as number);
    expect(placedLeads(get(), parts, get().parts[meterId] as never)).toHaveLength(3);
  });

  test('a probe connects anywhere along a wire and leaves the wire whole', () => {
    expect(put(tip(), 4.3, 0.2)?.on).toEqual({ wire });
    expect(net(meterId, 'tip')).toBe(net(r1, 'b'));
    expect(Object.keys(get().wires)).toHaveLength(1);
  });

  test('a clip on the middle of a wire gets a junction, which goes when it is taken off', () => {
    put(plug(), 5, 0);
    expect(Object.keys(get().junctions)).toHaveLength(1);
    expect(net(meterId, 'plug')).toBe(net(r1, 'b'));
    store.edit('park', (draft) => parkLead(draft, plug()));
    expect(Object.keys(get().junctions)).toHaveLength(0);
    expect(Object.keys(get().wires)).toHaveLength(1);
    expect(net(meterId, 'plug')).not.toBe(net(r1, 'b'));
  });

  test('a probe keeps its contact when wires merge', () => {
    put(plug(), 5, 0);
    put(tip(), 7, 0);
    store.edit('park', (draft) => parkLead(draft, plug()));
    expect(net(meterId, 'tip')).toBe(net(r1, 'b'));
  });

  test('a probe can be put into a socket of an instrument, but not through its case', () => {
    expect(put(tip(), 1.1, 11.1)?.on).toEqual({ part: meterId, terminal: 'point' });
    expect(net(meterId, 'tip')).toBe(net(meterId, 'point'));
    expect(contactAt(get(), parts, { x: 5, y: 12 }, 0.5)).toBeUndefined();
  });

  test('a tip lies loose when what it touched is deleted', () => {
    put(tip(), 5, 0);
    store.edit('delete', (draft) => removeItems(draft, [wire]));
    expect(get().parts[meterId]?.leads?.tip).toEqual({ at: { x: 5, y: 0 } });
  });

  test('are copied together with what they touch', () => {
    put(tip(), 5, 0);
    put(plug(), 2, 0);
    const fragment = copyItems(get(), new Set([meterId, r1]));
    let copies = new Set<string>();
    store.edit('paste', (draft) => {
      copies = pasteFragment(draft, parts, fragment, { x: 0, y: 30 });
    });
    const copy = [...copies].find((id) => get().parts[id]?.type === 'test-meter') as string;
    const other = [...copies].find((id) => get().parts[id]?.type === 'resistor') as string;
    expect(get().parts[copy]?.leads).toEqual({
      plug: { at: { x: 2, y: 30 }, on: { part: other, terminal: 'b' } },
    });
  });

  test('survive saving and opening', () => {
    put(tip(), 4.3, 0.2);
    put(plug(), 2, 0);
    expect(parseDocument(serializeDocument(get()))).toEqual(get());
  });
});
