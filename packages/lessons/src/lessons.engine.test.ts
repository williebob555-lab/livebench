import { createRequire } from 'node:module';
import { join } from 'node:path';
import { catalog, effectiveParams } from '@livebench/catalog';
import { expect, test } from 'vitest';
import { type FigurePart, type HeightsView, solve } from './circuit.ts';
import { lessons } from './content/index.ts';

/** The real simulation core. Build it with `pnpm core` first. */
const core: { runTrial(args: string): Promise<{ ok: boolean; json: string }> } = createRequire(
  import.meta.url,
)(
  join(
    import.meta.dirname,
    '../../../apps/desktop/build/core',
    process.platform === 'win32' ? 'win' : 'linux',
    'bench_core.node',
  ),
);

const views = lessons.flatMap(({ id, steps }) =>
  steps.flatMap(({ id: step, answered: { view } }) =>
    view.kind === 'heights' ? [{ name: `${id}/${step}`, view }] : [],
  ),
);

const device = (id: string, part: FigurePart, nets: [number, number]) => {
  switch (part.kind) {
    case 'resistor':
    case 'sensor':
      return { id, model: 'resistor', nets, params: { resistance: part.ohms } };
    case 'lamp':
      return { id, model: 'lamp', nets, params: { voltage: part.volts, power: part.watts } };
    case 'switch':
      return { id, model: 'switch_spst', nets, params: { closed: part.isClosed ? 1 : 0 } };
    case 'gap':
      return { id, model: 'resistor', nets, params: { resistance: 1e9 } };
    case 'capacitor':
    case 'regulator':
      // One moment, or one load: what matters is what is left for the others.
      return { id, model: 'voltage_source', nets, params: { voltage: part.volts } };
  }
  const led = catalog.get('led');
  if (!led) throw new Error('There is no LED in the catalog');
  const { size: _, ...params } = effectiveParams(led, { params: {}, preset: part.color });
  return { id, model: 'led', nets, preset: part.color, params };
};

test.each(views)('$name is what the simulation gives', async ({ view }) => {
  const { chain, supply, beside }: HeightsView = view;
  // Net 1 is the plus of the supply, and the last one is ground.
  const net = (index: number) => (index === chain.length ? 0 : index + 1);
  const devices = [
    { id: 'supply', model: 'voltage_source', nets: [1, 0], params: { voltage: supply } },
    ...chain.map((part, i) => device(`part${i}`, part, [net(i), net(i + 1)])),
    ...(beside
      ? [device('beside', beside.part, beside.which === 'upper' ? [1, net(1)] : [net(1), 0])]
      : []),
  ];
  const measures = chain.map((_, i) => ({
    id: `level${i}`,
    quantity: 'mean',
    signal: { kind: 'voltage', plus: net(i), minus: 0 },
  }));
  const run = {
    id: 'run',
    set: [],
    begin: 'settled',
    settle: 0.1,
    window: 0.05,
    actions: [],
    measures,
  };
  const reply = await core.runTrial(JSON.stringify({ netlist: { devices }, runs: [run] }));
  if (!reply.ok) throw new Error(reply.json);
  const [result] = JSON.parse(reply.json).runs;
  expect(result.error).toBeNull();
  const { levels } = solve(view);
  chain.forEach((_, i) => {
    expect(Math.abs(result.values[`level${i}`] - (levels[i] ?? 0))).toBeLessThan(0.03);
  });
});
