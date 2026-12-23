import { createRequire } from 'node:module';
import { join } from 'node:path';
import { catalog } from '@livebench/catalog';
import { compileNetlist, terminalKey } from '@livebench/document';
import type { TrialReport } from '@livebench/protocol';
import { expect, test } from 'vitest';
import { showpieces } from './showpieces.ts';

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

/** Two places between which the voltage keeps changing, and by how much at least. */
const lively: Record<string, [plus: string, minus: string, swing: number]> = {
  lights: ['chip.qh', 'chip.gnd', 4],
  meter: ['r5.a', 'r5.b', 0.5],
  relay: ['tock.a', 'tock.b', 10],
  speaker: ['speaker.plus', 'speaker.minus', 4],
  turns: ['q1.collector', 'q1.emitter', 6],
};

test.each(showpieces)(
  '$id keeps moving and burns nothing',
  async ({ id, create }) => {
    const { netlist, terminalNets } = compileNetlist(create(), catalog);
    const net = (place: string) => {
      const [part = '', terminal = ''] = place.split('.');
      return terminalNets.get(terminalKey(part, terminal));
    };
    const [plus, minus, least] = lively[id] ?? ['', '', 0];
    const signal = { kind: 'voltage', plus: net(plus), minus: net(minus) };
    const reply = await core.runTrial(
      JSON.stringify({
        netlist,
        runs: [
          {
            id: 'run',
            set: [],
            begin: 'power_on',
            // Well into it, so that it does not just settle.
            settle: 8,
            window: 4,
            actions: [],
            measures: [{ id: 'swing', quantity: 'peak_to_peak', signal }],
          },
        ],
      }),
    );
    if (!reply.ok) throw new Error(reply.json);
    const [run] = (JSON.parse(reply.json) as TrialReport).runs;
    expect(run?.error).toBeNull();
    expect(run?.failures).toEqual([]);
    expect(run?.worn).toEqual([]);
    expect(run?.values.swing).toBeGreaterThan(least);
  },
  60_000,
);
