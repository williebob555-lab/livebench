import { createRequire } from 'node:module';
import { join } from 'node:path';
import { catalog, type ParamValue } from '@livebench/catalog';
import {
  addPart,
  addWire,
  type CircuitDocument,
  compileNetlist,
  createDocument,
} from '@livebench/document';
import type { LiveCircuit } from '@livebench/module';
import { decodeFrame, type ScopeScreen } from '@livebench/protocol';
import { afterAll, expect, test } from 'vitest';
import { type OhmsReading, ohmsRequest, readOhms, sourcesNear } from './ohms.ts';

interface Core {
  request(command: string, args: string): { ok: boolean; json: string };
  frame(): ArrayBuffer | null;
}
/** The real simulation core. Build it with `pnpm core` first. */
const library: { Core: new () => Core } = createRequire(import.meta.url)(
  join(
    import.meta.dirname,
    '../../../../apps/desktop/build/core',
    process.platform === 'win32' ? 'win' : 'linux',
    'bench_core.node',
  ),
);
const core = new library.Core();

const send = (command: string, args: object) => {
  const reply = core.request(command, JSON.stringify(args));
  if (!reply.ok) throw new Error(reply.json);
};
afterAll(() => send('circuit.unload', {}));

const WINDOW = 0.1;

type Placed = [id: string, type: string, params?: Record<string, ParamValue>];

/** Wires up parts beside a meter in Ω, whose id is `meter`, and reads it after a while. */
async function measure(
  parts: Placed[],
  wires: [from: string, to: string][],
  seconds = 0.3,
): Promise<OhmsReading & { by: string | null }> {
  const document: CircuitDocument = createDocument('Test');
  for (const [id, type, params] of [
    ['meter', 'multimeter', { mode: 'ohms' }] as Placed,
    ...parts,
  ]) {
    const definition = catalog.get(type);
    if (!definition) throw new Error(`No ${type}`);
    addPart(document, definition, { x: 0, y: 0 }, { id, ...(params && { params }) });
  }
  const end = (place: string) => {
    const [part = '', terminal = ''] = place.split('.');
    return { part, terminal };
  };
  for (const [from, to] of wires) addWire(document, end(from), end(to));
  const compiled = compileNetlist(document, catalog);
  const live: LiveCircuit = { document, compiled, readings: [] };
  const sources = sourcesNear('meter', live);
  send('circuit.load', { netlist: compiled.netlist, keepState: false });
  send('scopes.set', { scopes: [ohmsRequest('meter', sources, WINDOW)] });
  send('transport.play', { direction: 'forward', speed: 1 });
  let screen: ScopeScreen | null = null;
  await expect
    .poll(
      () => {
        const data = core.frame();
        const frame = data && decodeFrame(data);
        screen = frame?.scopes[0] ?? null;
        return frame?.time ?? 0;
      },
      { timeout: 10_000 },
    )
    .toBeGreaterThan(seconds);
  const reading = readOhms(screen, sources);
  return { ...reading, by: reading.powered?.by ?? null };
}

const acrossR1: [string, string][] = [
  ['meter.volts', 'r1.a'],
  ['meter.common', 'r1.b'],
];

test.each([0.5, 47, 4700, 1e6, 10e6])('reads a loose resistor of %d Ω', async (resistance) => {
  const { ohms, powered } = await measure([['r1', 'resistor', { resistance }]], acrossR1);
  expect(powered).toBeNull();
  expect(ohms / resistance).toBeCloseTo(1, 3);
});

test('reads nothing without a connection, and next to 0 Ω through a wire', async () => {
  expect((await measure([], [])).ohms).toBeGreaterThan(1e9);
  expect((await measure([], [['meter.volts', 'meter.common']])).ohms).toBeLessThan(1e-3);
});

test('counts every path, but no silicon junction', async () => {
  const beside = await measure(
    [
      ['r1', 'resistor', { resistance: 1000 }],
      ['r2', 'resistor', { resistance: 1000 }],
      ['d1', 'diode'],
    ],
    [...acrossR1, ['r2.a', 'r1.a'], ['r2.b', 'r1.b'], ['d1.anode', 'r1.a'], ['d1.cathode', 'r1.b']],
  );
  expect(beside.ohms).toBeGreaterThan(495);
  expect(beside.ohms).toBeLessThan(501);
});

/** Two resistors across a source. The second one is measured. */
const divider = (source: Placed, plus: string, minus: string, r2 = 1000) =>
  measure(
    [
      source,
      ['r2', 'resistor', { resistance: 1000 }],
      ['r1', 'resistor', { resistance: r2 }],
      ['g', 'ground'],
    ],
    [...acrossR1, [plus, 'r2.a'], ['r2.b', 'r1.a'], ['r1.b', minus], [minus, 'g.gnd']],
  );

test('knows what powers the circuit, also when the voltage at the leads is small', async () => {
  expect((await divider(['bat', 'battery'], 'bat.plus', 'bat.minus')).by).toBe('bat');
  expect((await divider(['bat', 'battery'], 'bat.plus', 'bat.minus', 1)).by).toBe('bat');
  expect((await divider(['bat', 'battery'], 'bat.minus', 'bat.plus')).by).toBe('bat');
  const on = { on: true, voltage: 5 };
  expect((await divider(['psu', 'korad-u202', on], 'psu.plus', 'psu.minus')).by).toBe('psu');
});

test('trusts a circuit whose supply is off or not in a closed circuit', async () => {
  const off = await divider(['psu', 'korad-u202', { on: false }], 'psu.plus', 'psu.minus');
  expect(off.powered).toBeNull();
  expect(off.ohms).toBeGreaterThan(500);
  expect(off.ohms).toBeLessThan(1000);
  const open = await measure(
    [
      ['r1', 'resistor', { resistance: 1000 }],
      ['bat', 'battery'],
      ['g', 'ground'],
    ],
    [...acrossR1, ['bat.plus', 'r1.a'], ['r1.b', 'g.gnd']],
  );
  expect(open.powered).toBeNull();
  expect(open.ohms).toBeCloseTo(1000, 0);
});

test('a circuit that only shares the ground does not matter', async () => {
  const { powered, ohms } = await measure(
    [
      ['r1', 'resistor', { resistance: 1000 }],
      ['r2', 'resistor', { resistance: 1000 }],
      ['bat', 'battery'],
      ['g', 'ground'],
    ],
    [
      ...acrossR1,
      ['r1.b', 'g.gnd'],
      ['bat.minus', 'g.gnd'],
      ['bat.plus', 'r2.a'],
      ['r2.b', 'g.gnd'],
    ],
  );
  expect(powered).toBeNull();
  expect(ohms).toBeCloseTo(1000, 0);
});
