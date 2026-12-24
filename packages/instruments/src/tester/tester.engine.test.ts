import { createRequire } from 'node:module';
import { join } from 'node:path';
import { catalog, componentTester } from '@livebench/catalog';
import { addPart, addWire, createDocument } from '@livebench/document';
import type { TesterFinding, TesterReport } from '@livebench/protocol';
import { expect, test } from 'vitest';
import { requestFor, usedContacts } from './tester.ts';
import { breakdownOf } from './words.ts';

interface Core {
  runTester(args: string): Promise<{ ok: boolean; json: string }>;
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

/** Plugs a part's terminals into contacts 1, 2 and 3 in this order, and presses the button. */
async function find(type: string, terminals: string[], preset?: string): Promise<TesterFinding> {
  const document = createDocument('Test');
  const definition = catalog.get(type);
  if (!definition) throw new Error(`No ${type}`);
  const tester = addPart(document, componentTester, { x: 0, y: 0 }, { id: 'tester' });
  const part = addPart(document, definition, { x: 0, y: 40 }, { ...(preset && { preset }) });
  terminals.forEach((terminal, index) => {
    const hole = { part: tester.id, terminal: `${index + 1}-1${index + 1}` };
    addWire(document, { part: part.id, terminal }, hole);
  });
  expect(usedContacts(document, tester.id)).toHaveLength(terminals.length);
  const reply = await core.runTester(JSON.stringify(requestFor(document, tester.id)));
  if (!reply.ok) throw new Error(reply.json);
  return (JSON.parse(reply.json) as TesterReport).finding;
}

const presetsOf = (type: string): string[] =>
  (catalog.get(type)?.presets ?? []).map(({ id }) => id);

test('finds what the parts without print of the campaign are', async () => {
  expect(await find('unmarked-transistor-a', ['1', '2', '3'])).toMatchObject({
    kind: 'bipolar',
    npn: false,
    emitter: 1,
    collector: 2,
    base: 3,
  });
  // The hints and the theory of the challenge count on this gain.
  const other = await find('unmarked-transistor-b', ['1', '2', '3']);
  expect(other).toMatchObject({ kind: 'bipolar', npn: true, collector: 1, base: 2, emitter: 3 });
  expect(other.kind === 'bipolar' && other.gain).toBeCloseTo(274, -1);
  const capacitor = await find('worn-capacitor', ['a', 'b']);
  expect(capacitor.kind === 'capacitor' && capacitor.farads).toBeCloseTo(8.2e-8, 9);
});

test.each(['npn', 'pnp'])('finds the pins of every %s transistor in the catalog', async (type) => {
  for (const preset of presetsOf(type)) {
    expect(await find(type, ['emitter', 'collector', 'base'], preset), preset).toMatchObject({
      kind: 'bipolar',
      npn: type === 'npn',
      emitter: 1,
      collector: 2,
      base: 3,
    });
  }
});

test.each(['nmos', 'pmos'])('finds the pins of every %s in the catalog', async (type) => {
  for (const preset of presetsOf(type)) {
    expect(await find(type, ['gate', 'drain', 'source'], preset), preset).toMatchObject({
      kind: 'mosfet',
      nChannel: type === 'nmos',
      gate: 1,
      drain: 2,
      source: 3,
    });
  }
});

test.each(['diode', 'schottky', 'led'])('finds the direction of every %s', async (type) => {
  for (const preset of presetsOf(type)) {
    const found = await find(type, ['cathode', 'anode'], preset);
    expect(found, preset).toMatchObject({ kind: 'diodes', diodes: [{ anode: 2, cathode: 1 }] });
  }
});

test('measures Zener diodes that are for less than its own supply', async () => {
  for (const preset of presetsOf('zener')) {
    const found = await find('zener', ['anode', 'cathode'], preset);
    if (found.kind !== 'diodes') throw new Error(`${preset} is ${found.kind}`);
    const breakdown = breakdownOf(found.diodes);
    const volts = Number(
      preset
        .match(/C(\d+)V?(\d*)$/)
        ?.slice(1)
        .join('.') ?? 12,
    );
    if (volts < 4) expect(Math.abs((breakdown ?? 0) / volts - 1), preset).toBeLessThan(0.15);
    if (volts > 5.5) expect(breakdown, preset).toBeNull();
  }
});

test('a regulator is not mistaken for a battery', async () => {
  const found = await find('regulator', ['in', 'common', 'out'], presetsOf('regulator')[0]);
  expect(found.kind).not.toBe('cell');
});
