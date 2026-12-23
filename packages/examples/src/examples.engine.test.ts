import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { catalog } from '@livebench/catalog';
import { compileNetlist, parseDocument, terminalKey } from '@livebench/document';
import type { SignalQuantity, TrialReport, TrialRun } from '@livebench/protocol';
import { expect, test } from 'vitest';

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

type Place = `${string}.${string}`;
type Measure = SignalQuantity<{ kind: 'voltage'; plus: Place; minus: Place }>;
type Conditions = Partial<Pick<TrialRun, 'begin' | 'settle' | 'window'>> & {
  set?: [part: string, param: string, value: number | boolean][];
};

/** Runs an example as it opens, or with some knobs turned, and fails if a part breaks. */
async function measure(id: string, measures: Measure[], conditions: Conditions = {}) {
  const text = readFileSync(join(import.meta.dirname, 'circuits', `${id}.json`), 'utf8');
  const { netlist, terminalNets } = compileNetlist(parseDocument(text), catalog);
  const net = (place: Place): number => {
    const [part = '', terminal = ''] = place.split('.');
    const found = terminalNets.get(terminalKey(part, terminal));
    if (found === undefined) throw new Error(`'${place}' is not connected`);
    return found;
  };
  const resolve = ({ plus, minus }: { plus: Place; minus: Place }) =>
    ({ kind: 'voltage', plus: net(plus), minus: net(minus) }) as const;
  const { set = [], begin = 'power_on', settle = 0.5, window = 0.1 } = conditions;
  const reply = await core.runTrial(
    JSON.stringify({
      netlist,
      runs: [
        {
          id: 'run',
          set: set.map(([device, param, value]) => ({ device, param, value })),
          begin,
          settle,
          window,
          actions: [],
          measures: measures.map((quantity, index) => ({
            id: String(index),
            ...(quantity.quantity === 'gain'
              ? { ...quantity, input: resolve(quantity.input), output: resolve(quantity.output) }
              : { ...quantity, signal: resolve(quantity.signal) }),
          })),
        },
      ],
    }),
  );
  if (!reply.ok) throw new Error(reply.json);
  const [run] = (JSON.parse(reply.json) as TrialReport).runs;
  expect(run?.error).toBeNull();
  expect(run?.failures).toEqual([]);
  // Nor would anything burn if it were left running.
  expect(run?.worn).toEqual([]);
  return measures.map((_, index) => run?.values[String(index)] ?? Number.NaN);
}

const at = (plus: Place, minus: Place) => ({ kind: 'voltage', plus, minus }) as const;
const swing = (plus: Place, minus: Place): Measure => ({
  quantity: 'peak_to_peak',
  signal: at(plus, minus),
});
const mean = (plus: Place, minus: Place): Measure => ({
  quantity: 'mean',
  signal: at(plus, minus),
});
const pitch = (plus: Place, minus: Place, level: number): Measure => ({
  quantity: 'frequency',
  signal: at(plus, minus),
  level,
});
const distortion = (plus: Place, minus: Place, frequency: number): Measure => ({
  quantity: 'distortion',
  signal: at(plus, minus),
  frequency,
});
/** Holds a source that sweeps at one note. */
const note = (frequency: number): NonNullable<Conditions['set']> => [
  ['src', 'sweep', 0],
  ['src', 'frequency', frequency],
];

test('the dimmer dims and never burns the LED', async () => {
  const across = [mean('r.a', 'r.b')];
  const [dim = 0] = await measure('dimmer', across, { set: [['pot', 'position', 0]] });
  const [bright = 0] = await measure('dimmer', across, { set: [['pot', 'position', 1]] });
  expect(dim / 330).toBeLessThan(0.001);
  expect(bright / 330).toBeGreaterThan(0.015);
});

test('the two lights take turns by themselves', async () => {
  const [rate, left, right] = await measure(
    'blinker',
    [
      pitch('q1.collector', 'g.gnd', 4),
      swing('q1.collector', 'g.gnd'),
      swing('q2.collector', 'g.gnd'),
    ],
    { settle: 2, window: 4 },
  );
  expect(rate).toBeGreaterThan(1);
  expect(rate).toBeLessThan(3);
  expect(Math.min(left ?? 0, right ?? 0)).toBeGreaterThan(6);
});

test('the preamp amplifies cleanly', async () => {
  const [input = 1, output = 0, dirt] = await measure('preamp', [
    swing('src.out', 'src.ref'),
    swing('vol.b', 'vol.a'),
    distortion('vol.b', 'vol.a', 440),
  ]);
  expect(output / input).toBeGreaterThan(20);
  expect(dirt).toBeLessThan(0.01);
});

test('the overdrive is clean with Drive down and sings with it up', async () => {
  const drive = (position: number) =>
    measure('overdrive', [distortion('vol.b', 'vol.a', 220), mean('vol.b', 'vol.a')], {
      settle: 2,
      set: [['drive', 'position', position]],
    });
  const [clean, offset = 1] = await drive(0);
  const [dirty] = await drive(1);
  expect(clean).toBeLessThan(0.01);
  expect(dirty).toBeGreaterThan(0.2);
  expect(Math.abs(offset)).toBeLessThan(0.02);
});

test('the LM386 drives its speaker, and the switch adds gain', async () => {
  const play = (closed: boolean) =>
    measure('lm386', [swing('ls.plus', 'ls.minus'), mean('ls.plus', 'ls.minus')], {
      settle: 3,
      set: [
        ['vol', 'position', 0.05],
        ['boost', 'closed', closed],
      ],
    });
  const [quiet = 1, offset = 1] = await play(false);
  const [loud = 0] = await play(true);
  expect(loud / quiet).toBeGreaterThan(8);
  expect(Math.abs(offset)).toBeLessThan(0.02);
});

test('bass and treble each rule their own end', async () => {
  const level = async (frequency: number, bass: number, treble: number) => {
    const [value = 0] = await measure('tone', [swing('load.a', 'load.b')], {
      settle: 0.3,
      set: [...note(frequency), ['bass', 'position', bass], ['treb', 'position', treble]],
    });
    return value;
  };
  expect(await level(50, 1, 0.5)).toBeGreaterThan(10 * (await level(50, 0, 0.5)));
  expect(await level(8000, 0.5, 1)).toBeGreaterThan(10 * (await level(8000, 0.5, 0)));
  expect((await level(700, 1, 1)) / (await level(700, 0, 0))).toBeLessThan(2);
});

test('the Atari Punk Console plays at every setting', async () => {
  for (const position of [0, 0.5, 1]) {
    const [rate = 0, sound = 0] = await measure(
      'punk',
      [pitch('u2.out', 'g.gnd', 4), swing('vol.wiper', 'vol.a')],
      {
        set: [
          ['p1', 'position', position],
          ['p2', 'position', position],
        ],
      },
    );
    expect(rate).toBeGreaterThan(30);
    expect(rate).toBeLessThan(10_000);
    expect(sound).toBeGreaterThan(1);
  }
});

test('more light plays a higher note', async () => {
  const played = async (light: number) => {
    const [rate = 0] = await measure('theremin', [pitch('u.out', 'g.gnd', 4)], {
      set: [['ldr', 'light', light]],
    });
    return rate;
  };
  const [dark, bright] = [await played(0.2), await played(0.8)];
  expect(dark).toBeGreaterThan(60);
  expect(bright).toBeGreaterThan(4 * dark);
});

test('the drone has three voices, two of them almost alike', async () => {
  const [one = 0, two = 0, three = 0, sound] = await measure(
    'drone',
    [
      pitch('u.6y', 'g.gnd', 2.5),
      pitch('u.5y', 'g.gnd', 2.5),
      pitch('u.4y', 'g.gnd', 2.5),
      swing('vol.wiper', 'vol.a'),
    ],
    { window: 0.5 },
  );
  expect(Math.abs(one - two)).toBeGreaterThan(1);
  expect(Math.abs(one - two)).toBeLessThan(10);
  expect(three).toBeGreaterThan(50);
  expect(sound).toBeGreaterThan(0.3);
});

test('the supply gives a steady 5 V', async () => {
  const [voltage, ripple] = await measure(
    'supply',
    [mean('load.a', 'g.gnd'), swing('load.a', 'g.gnd')],
    { settle: 1 },
  );
  expect(voltage).toBeCloseTo(5, 1);
  expect(ripple).toBeLessThan(0.02);
});

test('the power stage drives a speaker without a gap', async () => {
  const [output, dirt, offset = 1] = await measure('power-stage', [
    swing('ls.plus', 'ls.minus'),
    distortion('ls.plus', 'ls.minus', 440),
    mean('ls.plus', 'ls.minus'),
  ]);
  expect(output).toBeGreaterThan(5);
  expect(dirt).toBeLessThan(0.01);
  expect(Math.abs(offset)).toBeLessThan(0.05);
});

test('the crossover sends each speaker its notes', async () => {
  const both = [swing('tw.plus', 'tw.minus'), swing('wo.plus', 'wo.minus')];
  const [highInBass = 1, bass = 0] = await measure('crossover', both, { set: note(100) });
  const [treble = 0, lowInTreble = 1] = await measure('crossover', both, { set: note(8000) });
  expect(bass).toBeGreaterThan(50 * highInBass);
  expect(treble).toBeGreaterThan(10 * lowInTreble);
});
