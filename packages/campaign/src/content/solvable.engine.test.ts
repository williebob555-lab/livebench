import { createRequire } from 'node:module';
import { join } from 'node:path';
import { catalog } from '@livebench/catalog';
import { type CircuitDocument, compileNetlist, type Part, terminalKey } from '@livebench/document';
import type { TrialReport } from '@livebench/protocol';
import { describe, expect, test } from 'vitest';
import { applySolution, gradeReport, prepareCheck, startingCircuit } from '../model/check.ts';
import { conditionsOf, restoreSettings } from '../model/given.ts';
import { guideOf, judgeReading } from '../model/guide.ts';
import { calculate } from '../model/theory.ts';
import type { Challenge, Skill, Solution, TerminalName } from '../model/types.ts';
import { explainLoop } from '../ui/loop.tsx';
import { ledLoop } from './bench.ts';
import { skillById, skills } from './index.ts';
import { theory } from './theory/index.ts';

/** The real simulation core. Build it with `pnpm core` first. */
const core: { runTrial(args: string): Promise<{ ok: boolean; json: string }> } = createRequire(
  import.meta.url,
)(
  join(
    import.meta.dirname,
    '../../../../apps/desktop/build/core',
    process.platform === 'win32' ? 'win' : 'linux',
    'bench_core.node',
  ),
);

async function attempt(skill: Skill, challenge: Challenge, solution?: Solution) {
  const document = startingCircuit(skill, challenge, catalog);
  if (solution) applySolution(document, solution, catalog);
  return check(challenge, document);
}

async function check(challenge: Challenge, document: CircuitDocument) {
  const prepared = prepareCheck(document, challenge, catalog, () => true);
  if ('kind' in prepared) throw new Error(`Cannot be checked: ${prepared.kind}`);
  const reply = await core.runTrial(JSON.stringify(prepared.trial));
  if (!reply.ok) throw new Error(reply.json);
  return gradeReport(JSON.parse(reply.json) as TrialReport, challenge, document);
}

test('an LED without a resistor burns out', async () => {
  const skill = skillById.get('set-the-current') as Skill;
  const result = await attempt(skill, skill.challenge as Challenge, {
    parts: {},
    wires: [['battery.plus', 'led.anode']],
  });
  expect(result.passed).toBe(false);
  expect(result.destroyed).toMatchObject([{ part: 'led', given: true }]);
});

test.for([
  // Worked out with all 9 V, as if the LED took nothing.
  [900, /^9\sV ÷ 10\smA makes 900\sΩ.*takes its 1\.8\sV first.*left: 7\.2\sV. They push 8\smA/],
  [
    2200,
    /^The LED takes its 1\.7\sV of the battery’s 9\sV first.*left: 7\.3\sV. They push 3\.3\smA/,
  ],
] as const)('%s Ω at the LED are explained by who has the voltage', async ([resistance, says]) => {
  const skill = skillById.get('set-the-current') as Skill;
  const challenge = skill.challenge as Challenge;
  const { goals } = await attempt(skill, challenge, {
    parts: { r: { type: 'resistor', params: { resistance } } },
    wires: challenge.solutions.goals.wires,
  });
  expect(goals.current?.met).toBe(false);
  expect(explainLoop(ledLoop, goals.current?.loop)).toMatch(says);
});

test('a loop that is open is not explained by shares', async () => {
  const skill = skillById.get('set-the-current') as Skill;
  const challenge = skill.challenge as Challenge;
  const { parts } = challenge.solutions.goals;
  const open = await attempt(skill, challenge, { parts, wires: [['battery.plus', 'r.a']] });
  expect(open.goals.current?.met).toBe(false);
  expect(explainLoop(ledLoop, open.goals.current?.loop)).toBeUndefined();
});

test('a given part that was changed is put back, so that bench and test agree', async () => {
  const skill = skillById.get('split-the-voltage') as Skill;
  const challenge = skill.challenge as Challenge;
  const document = startingCircuit(skill, challenge, catalog);
  applySolution(document, challenge.solutions.goals, catalog);
  const load = document.parts.load as Part;
  load.params.resistance = 470;
  /** What the wire at the device shows on the bench, whatever the test thinks. */
  const onBench = async () => {
    const { netlist, terminalNets } = compileNetlist(document, catalog);
    const net = (terminal: string) => terminalNets.get(terminalKey('load', terminal)) ?? -1;
    const signal = { kind: 'voltage', plus: net('a'), minus: net('b') };
    const run = {
      id: 'live',
      set: [],
      begin: 'power_on',
      settle: 0.01,
      window: 0.01,
      actions: [],
      measures: [{ id: 'v', quantity: 'mean', signal }],
    };
    const reply = await core.runTrial(JSON.stringify({ netlist, runs: [run] }));
    return Number((JSON.parse(reply.json) as TrialReport).runs[0]?.values.v);
  };
  const tested = async () => (await check(challenge, document)).goals.voltage?.value ?? Number.NaN;

  expect(Math.abs((await onBench()) - (await tested()))).toBeGreaterThan(1);
  expect(conditionsOf(challenge, 'on', document, catalog)).toMatchObject([
    { part: 'Device', tested: 10_000, bench: 470 },
  ]);
  expect(restoreSettings(document, challenge, catalog)).toEqual(['Device']);
  expect(await onBench()).toBeCloseTo(await tested(), 3);
  expect(conditionsOf(challenge, 'on', document, catalog)).toEqual([]);
});

/** The solution as if somebody had forgotten these parts, or the wires at these terminals. */
function without({ parts, wires }: Solution, forgotten: string): Solution {
  const { [forgotten]: _, ...others } = parts;
  const touches = (name: string) => name === forgotten || name.startsWith(`${forgotten}.`);
  return { parts: others, wires: wires.filter((ends) => !ends.some(touches)) };
}

test.for([
  ['which-leg-is-which', 'q.1', 'q.2'],
  ['which-leg-is-which', 'q.2', 'q.3'],
  ['made-to-measure', 'q.1', 'q.3'],
] as const)('%s notices when %s and %s are swapped', async ([id, one, other]) => {
  const skill = skillById.get(id) as Skill;
  const challenge = skill.challenge as Challenge;
  const swap = (name: TerminalName) => (name === one ? other : name === other ? one : name);
  const { parts, wires } = challenge.solutions.goals;
  const swapped = wires.map(([from, to]): Solution['wires'][number] => [swap(from), swap(to)]);
  expect((await attempt(skill, challenge, { parts, wires: swapped })).passed).toBe(false);
});

describe.concurrent('notices what is missing', () => {
  test.for([
    ...['d1', 'd2', 'd3', 'd4', 'c', 'judge', 'limit'].map((part) => ['build-bench-supply', part]),
    ['which-leg-is-which', 'rb'],
    ['which-leg-is-which', 'q.1'],
    ['which-leg-is-which', 'q.2'],
    ['the-worn-print', 'r0'],
    ['the-worn-print', 'worn.a'],
    ['made-to-measure', 'rb'],
    ['made-to-measure', 'q.3'],
    ...[1, 2, 3, 4, 5, 6, 7, 8].map((light) => ['running-lights', `lights.k${light}`]),
    ['share-the-work', 'lw'],
  ] as [string, string][])('%s without %s', async ([id, forgotten], { expect }) => {
    const skill = skillById.get(id) as Skill;
    const challenge = skill.challenge as Challenge;
    const solution = without(challenge.solutions.goals, forgotten);
    expect((await attempt(skill, challenge, solution)).passed).toBe(false);
  });
});

describe.concurrent('does not pass with a value that nobody has worked out', () => {
  test.for([
    ['hold-a-voltage', 'r', { resistance: 1000 }],
    ['clip-the-tops', 'r', { resistance: 1000 }],
    ['clip-one-side', 'r', { resistance: 1000 }],
    ['share-the-work', 'lw', { inductance: 0.01 }],
    // As good as a wire.
    ['clip-the-tops', 'r', { resistance: 0.01 }],
    ['clip-one-side', 'r', { resistance: 0.01 }],
    ['a-gate-decides', 'r', { resistance: 0.01 }],
  ] as const)('%s, %s with %o', async ([id, part, params], { expect }) => {
    const skill = skillById.get(id) as Skill;
    const challenge = skill.challenge as Challenge;
    const { parts, wires } = challenge.solutions.goals;
    const model = parts[part] as Solution['parts'][string];
    const guessed = { ...parts, [part]: { ...model, params: { ...model.params, ...params } } };
    expect((await attempt(skill, challenge, { parts: guessed, wires })).passed).toBe(false);
  });
});

test.concurrent.for([100_000, 180_000, 220_000, 270_000, 330_000, 470_000])(
  'make-it-bigger does not pass with a single resistor of %s ohms at the base',
  async (resistance, { expect }) => {
    const skill = skillById.get('make-it-bigger') as Skill;
    const challenge = skill.challenge as Challenge;
    const {
      in: input,
      out,
      q,
    } = challenge.solutions.goals.parts as Solution['parts'] &
      Record<'in' | 'out' | 'q', Solution['parts'][string]>;
    const solution: Solution = {
      parts: {
        q,
        in: input,
        out,
        rb: { type: 'resistor', params: { resistance } },
        rc: { type: 'resistor', params: { resistance: 1000 } },
      },
      wires: [
        ['pickup.out', 'in.a'],
        ['in.b', 'q.base'],
        ['supply.plus', 'rb.a'],
        ['rb.b', 'q.base'],
        ['supply.plus', 'rc.a'],
        ['rc.b', 'q.collector'],
        ['q.emitter', 'ground.gnd'],
        ['q.collector', 'out.a'],
        ['out.b', 'load.a'],
      ],
    };
    expect((await attempt(skill, challenge, solution)).passed).toBe(false);
  },
);

const written = skills.flatMap((skill) =>
  skill.challenge ? [{ ...skill, c: skill.challenge }] : [],
);

describe.concurrent.for(written)('$id', (skill) => {
  const challenge = skill.c;

  test('is not solved by the starting circuit', async () => {
    expect((await attempt(skill, challenge)).passed).toBe(false);
  });

  test('can be solved', async () => {
    const result = await attempt(skill, challenge, challenge.solutions.goals);
    expect(result, JSON.stringify(result)).toMatchObject({
      passed: true,
      error: null,
      destroyed: [],
    });
  });

  test.runIf(challenge.solutions.bonuses)(
    'asks more for its bonuses than for its goals',
    async () => {
      const { bonuses } = await attempt(skill, challenge, challenge.solutions.goals);
      expect(Object.values(bonuses).filter((bonus) => !bonus.met)).not.toEqual([]);
    },
  );

  test.runIf(challenge.bonuses.length > 0)('can earn every bonus', async () => {
    const result = await attempt(
      skill,
      challenge,
      challenge.solutions.bonuses ?? challenge.solutions.goals,
    );
    expect(result.passed, JSON.stringify(result)).toBe(true);
    for (const [id, bonus] of Object.entries(result.bonuses)) {
      expect(bonus.met, `${id}: ${JSON.stringify(bonus.goals)}`).toBe(true);
    }
  });

  const predictions = (theory[skill.id] ?? []).flatMap((step) =>
    step.sum?.measuredBy ? [{ step, sum: step.sum, by: step.sum.measuredBy }] : [],
  );
  test.runIf(predictions.length > 0)('measures what its formulas predict', async ({ expect }) => {
    const { goals, bonuses } = challenge.solutions;
    const plain = await attempt(skill, challenge, goals);
    const better = bonuses ? await attempt(skill, challenge, bonuses) : plain;
    for (const { step, sum, by } of predictions) {
      const results = by.bonus ? better.bonuses[by.bonus]?.goals : plain.goals;
      const measured = results?.[by.goal]?.value ?? Number.NaN;
      const predicted = calculate(step, sum);
      const error = Math.abs(predicted / measured - 1);
      expect
        .soft(error, `${step.id}: predicted ${predicted}, measured ${measured}`)
        .toBeLessThan(by.within);
    }
  });
});

const guided = written.flatMap(({ c: challenge, ...skill }) => {
  const guide = guideOf(skill);
  // What is flipped or wired by hand is not in the circuit.
  const isShown = guide?.steps.some(({ watch, byHand }) => watch && !byHand);
  return guide && isShown ? [{ id: skill.id, skill, challenge, guide }] : [];
});

describe.concurrent.for(guided)('$id, step by step', ({ skill, challenge, guide }) => {
  for (const [index, { id, watch, byHand }] of guide.steps.entries()) {
    if (!watch || byHand) continue;
    test(`shows what is worked out in "${id}"`, async ({ expect }) => {
      const { goals } = challenge.solutions;
      const steps = guide.steps.slice(0, index + 1);
      const takes = steps.flatMap(({ take = [] }) => take);
      const parts = Object.fromEntries(
        takes.map(({ part, params }) => {
          const model = goals.parts[part] as Solution['parts'][string];
          const changes = steps.filter(({ change }) => change?.part === part);
          const later = Object.assign({}, ...changes.map(({ change }) => change?.params));
          return [part, { ...model, params: { ...model.params, ...params, ...later } }];
        }),
      );
      const there = new Set([...challenge.given.map((given) => given.id), ...Object.keys(parts)]);
      const wires = goals.wires.filter((ends) =>
        ends.every((name) => there.has(name.slice(0, name.indexOf('.')))),
      );
      const document = startingCircuit(skill, challenge, catalog);
      applySolution(document, { parts, wires }, catalog);
      const quantity = watch.as === 'swing' ? 'peak_to_peak' : 'mean';
      const observed: Challenge = {
        ...challenge,
        tests: [
          { id: 'now', begin: challenge.tests[0]?.begin ?? 'settled', settle: 0.5, window: 0.1 },
        ],
        goals: [
          {
            id: 'now',
            text: '',
            test: 'now',
            unit: '',
            measure: { quantity, signal: watch.signal },
          },
        ],
        bonuses: [],
      };
      const value = (await check(observed, document)).goals.now?.value ?? Number.NaN;
      const verdict = judgeReading(watch, value, challenge.goals);
      const isExplained = verdict === 'near' && watch.near !== undefined;
      expect(verdict === 'good' || isExplained, `${value}, expected ${watch.expect}`).toBe(true);
    });
  }
});
