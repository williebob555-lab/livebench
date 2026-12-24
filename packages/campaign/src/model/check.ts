import { type Catalog, effectiveParams } from '@livebench/catalog';
import {
  addPart,
  addWire,
  type CircuitDocument,
  type CompiledCircuit,
  compileNetlist,
  createDocument,
  deviceId,
  type Endpoint,
  endpointPosition,
  type Part,
  type Point,
  removeItems,
  sameEndpoint,
  terminalKey,
} from '@livebench/document';
import type {
  SignalQuantity,
  Trial,
  TrialFailure,
  TrialReport,
  TrialSignal,
} from '@livebench/protocol';
import { pristinePart } from './given.ts';
import type {
  Challenge,
  ChallengeSignal,
  ChallengeTest,
  GivenPart,
  Goal,
  Listening,
  Loop,
  Measure,
  Skill,
  Solution,
  TerminalName,
} from './types.ts';

const split = (name: TerminalName): [part: string, terminal: string] => {
  const dot = name.indexOf('.');
  return [name.slice(0, dot), name.slice(dot + 1)];
};

const endpoint = (name: TerminalName): Endpoint => {
  const [part, terminal] = split(name);
  return { part, terminal };
};

function placeGiven(draft: CircuitDocument, given: GivenPart, catalog: Catalog): void {
  draft.parts[given.id] = pristinePart(given, catalog);
}

/** The bench as it looks when a challenge is opened for the first time. */
export function startingCircuit(skill: Skill, challenge: Challenge, catalog: Catalog, run = 0) {
  const document = createDocument(skill.title);
  document.campaign = { skill: skill.id, ...(run > 0 && { run }) };
  restoreGiven(document, challenge, catalog);
  return document;
}

/** Puts back given parts that were deleted, with the wires that they had at the start. */
export function restoreGiven(draft: CircuitDocument, challenge: Challenge, catalog: Catalog) {
  const missing = new Set(
    challenge.given.filter(({ id }) => !draft.parts[id]).map((given) => given.id),
  );
  for (const given of challenge.given) {
    if (missing.has(given.id)) placeGiven(draft, given, catalog);
  }
  for (const [from, to] of challenge.wired) {
    if (!missing.has(split(from)[0]) && !missing.has(split(to)[0])) continue;
    const a = endpointPosition(draft, catalog, endpoint(from));
    const b = endpointPosition(draft, catalog, endpoint(to));
    // One corner is enough, because given parts stand on a common rail.
    const corner = a && b && a.x !== b.x && a.y !== b.y ? [{ x: a.x, y: b.y }] : [];
    addWire(draft, endpoint(from), endpoint(to), corner);
  }
}

const isListening = (part: Part): boolean => part.id.startsWith('listen-');

export const hasListening = (document: CircuitDocument): boolean =>
  Object.values(document.parts).some(isListening);

/** Small enough to leave the circuit most of the view, in grid units. */
const SPEAKER_WIDTH = 10;
/** About the shape of the bench beside the goals, as width by height. */
const VIEW = 0.8;

/** Below or beside the circuit, wherever the view can stay closer. */
function placeForSpeakers(
  draft: CircuitDocument,
  count: number,
  aspect: number,
  signal: Point | undefined,
): Point {
  const points = [
    ...Object.values(draft.parts).map(({ at }) => at),
    ...Object.values(draft.wires).flatMap(({ via }) => via),
  ];
  const xs = points.map(({ x }) => x);
  const ys = points.map(({ y }) => y);
  // Room for the parts themselves, their names and the cables.
  const [left, right] = [Math.min(...xs) - 3, Math.max(...xs) + 4];
  const [top, bottom] = [Math.min(...ys) - 3, Math.max(...ys) + 4];
  const width = (SPEAKER_WIDTH + 1) * count - 1;
  const height = SPEAKER_WIDTH / aspect;
  const size = (w: number, h: number) => Math.max(w / VIEW, h);
  const below = size(Math.max(right - left, width), bottom - top + height);
  const beside = size(right - left + width, Math.max(bottom - top, height));
  return below < beside
    ? {
        // Under the signal, for short cables.
        x: Math.round(Math.max(left, Math.min((signal?.x ?? left) - width / 2, right - width))),
        y: Math.round(bottom),
      }
    : { x: Math.round(right), y: Math.round((top + bottom - height) / 2) };
}

/** Connects the computer's speakers to the places worth hearing, beside everything on the bench. */
export function addListening(draft: CircuitDocument, places: Listening[], catalog: Catalog): void {
  const output = catalog.get('audio-output');
  if (!output) throw new Error('The catalog has no speaker output');
  const { terminalNets } = compileNetlist(draft, catalog);
  // The clip goes beside the tip if it can, so that the cable leaves the circuit alone.
  const returnOf = (signal: TerminalName): TerminalName => {
    const [id] = split(signal);
    const terminals = catalog.get(draft.parts[id]?.type ?? '')?.terminals ?? [];
    const grounded = terminals.find(
      (terminal) => terminalNets.get(terminalKey(id, terminal.id)) === 0,
    );
    return grounded ? `${id}.${grounded.id}` : 'ground.gnd';
  };
  const place = placeForSpeakers(
    draft,
    places.length,
    output.face?.aspect ?? 1,
    places[0] && endpointPosition(draft, catalog, endpoint(places[0].signal)),
  );
  places.forEach(({ signal, loudest, side }, index) => {
    const speaker = addPart(
      draft,
      output,
      { x: place.x + (SPEAKER_WIDTH + 1) * index, y: place.y },
      {
        id: `listen-${side ?? 'both'}`,
        // Hardly loads the circuit, so that listening does not change what is measured.
        params: { full_scale: loudest, input_resistance: 1e7, ...(side && { side }) },
      },
    );
    speaker.width = SPEAKER_WIDTH;
    const touch = (name: TerminalName) => {
      const at = endpointPosition(draft, catalog, endpoint(name));
      return at && { at, on: endpoint(name) };
    };
    const [tip, clip] = [touch(signal), touch(returnOf(signal))];
    speaker.leads = { ...(tip && { in: tip }), ...(clip && { ref: clip }) };
  });
}

/** Adds the parts and wires of a solution. Lets tests prove that a challenge can be passed. */
export function applySolution(document: CircuitDocument, solution: Solution, catalog: Catalog) {
  for (const [id, part] of Object.entries(solution.parts)) {
    placeGiven(document, { id, role: '', at: { x: 0, y: 0 }, ...part }, catalog);
  }
  for (const [from, to] of solution.removes ?? []) {
    const wire = Object.values(document.wires).find(
      (w) => sameEndpoint(w.from, endpoint(from)) && sameEndpoint(w.to, endpoint(to)),
    );
    if (!wire) throw new Error(`There is no wire from '${from}' to '${to}'`);
    removeItems(document, [wire.id]);
  }
  for (const [from, to] of solution.wires) addWire(document, endpoint(from), endpoint(to));
}

/** Something to fix before a circuit can be checked at all. */
export type Obstacle =
  | { kind: 'missing-given'; roles: string[] }
  | { kind: 'locked-parts'; types: string[] }
  | { kind: 'no-ground' }
  | { kind: 'shorted'; name: string }
  | { kind: 'unpowered'; chips: UnpoweredChip[] };

export interface UnpoweredChip {
  name: string;
  type: string;
  /** The names of its supply pins that lead nowhere. */
  pins: string[];
}

export interface PreparedCheck {
  trial: Trial;
  compiled: CompiledCircuit;
}

/** Turns a circuit into the tests of a challenge, or says what is in the way. */
export function prepareCheck(
  document: CircuitDocument,
  challenge: Challenge,
  catalog: Catalog,
  mayUse: (type: string) => boolean,
): PreparedCheck | Obstacle {
  const missing = challenge.given.filter((g) => document.parts[g.id]?.type !== g.type);
  if (missing.length > 0) return { kind: 'missing-given', roles: missing.map((g) => g.role) };

  const given = new Set(challenge.given.map((g) => g.id));
  const locked = Object.values(document.parts).filter(
    (part) => !given.has(part.id) && !mayUse(part.type),
  );
  if (locked.length > 0) {
    return { kind: 'locked-parts', types: [...new Set(locked.map((part) => part.type))] };
  }

  // Given parts are tested as the challenge defines them, so their knobs are free to explore.
  const parts = { ...document.parts };
  for (const g of challenge.given) {
    const { params, preset } = pristinePart(g, catalog);
    const { preset: _, ...part } = parts[g.id] as CircuitDocument['parts'][string];
    parts[g.id] = { ...part, params, ...(preset === undefined ? {} : { preset }) };
  }
  const compiled = compileNetlist({ ...document, parts }, catalog);
  if (compiled.problems.some((problem) => problem.kind === 'no-ground')) {
    return { kind: 'no-ground' };
  }
  for (const problem of compiled.problems) {
    if (problem.kind !== 'shorted') continue;
    return { kind: 'shorted', name: document.parts[problem.part]?.name ?? '' };
  }
  const chips = unpoweredChips(document, compiled, catalog);
  if (chips.length > 0) return { kind: 'unpowered', chips };

  const measured = (test: string) =>
    [
      ...challenge.goals.map((goal) => ({ key: goalKey(goal), goal })),
      ...challenge.bonuses.flatMap((bonus) =>
        bonus.goals.map((goal) => ({ key: goalKey(goal, bonus.id), goal })),
      ),
    ].filter(({ goal }) => goal.test === test);

  return {
    compiled,
    trial: {
      netlist: compiled.netlist,
      runs: challenge.tests.map((test) => ({
        id: test.id,
        set: [
          ...(test.set ?? []).map(({ part, param, value }) => ({ device: part, param, value })),
          ...(test.vary ? varied(document, given, test.vary, catalog) : []),
        ],
        begin: test.begin ?? 'settled',
        settle: test.settle,
        window: test.window,
        actions: (test.actions ?? []).map(({ part, ...action }) => ({ ...action, device: part })),
        measures: measured(test.id).flatMap(({ key, goal }) => [
          ...measuresOf(goal).map(({ place, measure }) => ({
            id: placeKey(key, place),
            ...resolve(measure, compiled, document, catalog),
          })),
          ...(goal.loop ? loopSignals(goal.loop) : []).map(([name, signal]) => ({
            id: loopKey(key, name),
            ...resolve({ quantity: 'mean', signal }, compiled, document, catalog),
          })),
        ]),
      })),
    },
  };
}

/** The parts of the learner that have this setting, with another value for it. */
function varied(
  document: CircuitDocument,
  given: ReadonlySet<string>,
  { param, factor }: NonNullable<ChallengeTest['vary']>,
  catalog: Catalog,
) {
  return Object.values(document.parts).flatMap((part) => {
    const definition = catalog.get(part.type);
    if (given.has(part.id) || definition?.simulation.kind !== 'model') return [];
    const value = effectiveParams(definition, part)[param];
    return typeof value === 'number' ? [{ device: part.id, param, value: value * factor }] : [];
  });
}

/**
 * Chips in use with a supply pin that leads nowhere. They can seem to work, because current finds
 * its way in through their inputs, but nobody should learn to rely on that.
 */
function unpoweredChips(
  document: CircuitDocument,
  { netlist, terminalNets }: CompiledCircuit,
  catalog: Catalog,
): UnpoweredChip[] {
  const terminals = Object.values(document.parts).flatMap((part) =>
    (catalog.get(part.type)?.terminals ?? []).map(({ id, label, role }) => ({
      part,
      label,
      isSupply: role === 'supply' || role === 'ground',
      net: terminalNets.get(terminalKey(part.id, id)),
    })),
  );
  const count = (nets: (number | undefined)[]) => {
    const counts = new Map<number | undefined, number>();
    for (const net of nets) counts.set(net, (counts.get(net) ?? 0) + 1);
    return counts;
  };
  const all = count(netlist.devices.flatMap(({ nets }) => nets));
  const supplies = count(terminals.filter(({ isSupply }) => isSupply).map(({ net }) => net));
  const isJoined = (net: number | undefined) => net === 0 || (all.get(net) ?? 0) > 1;
  // Supply pins that are only joined to each other get nothing either.
  const isFed = (net: number | undefined) =>
    net === 0 || (all.get(net) ?? 0) > (supplies.get(net) ?? 0);
  return Object.values(document.parts).flatMap((part) => {
    const own = terminals.filter((terminal) => terminal.part === part);
    if (!own.some(({ net }) => isJoined(net))) return [];
    const pins = own.filter(({ isSupply, net }) => isSupply && !isFed(net));
    if (pins.length === 0) return [];
    return [{ name: part.name, type: part.type, pins: pins.map(({ label }) => label) }];
  });
}

/** The places where a goal is measured, or a single one without a name. */
const measuresOf = ({ measure }: Pick<Goal, 'measure'>): { place?: string; measure: Measure }[] =>
  'quantity' in measure
    ? [{ measure: measure as Measure }]
    : Object.entries(measure).map(([place, measure]) => ({ place, measure }));

const placeKey = (key: string, place: string | undefined): string =>
  place === undefined ? key : `${key}#${place}`;

const loopKey = (key: string, name: keyof LoopReading): string => `${key}~${name}`;

export const goalKey = (goal: Pick<Goal, 'id'>, bonus?: string): string =>
  bonus === undefined ? goal.id : `${bonus}/${goal.id}`;

function resolve(
  measure: Measure,
  compiled: CompiledCircuit,
  document: CircuitDocument,
  catalog: Catalog,
): SignalQuantity<TrialSignal> {
  const net = (name: TerminalName): number => {
    const found = compiled.terminalNets.get(terminalKey(...split(name)));
    if (found === undefined) throw new Error(`No terminal is called '${name}'`);
    return found;
  };
  const signal = (source: ChallengeSignal): TrialSignal => {
    switch (source.kind) {
      case 'voltage':
        return { kind: 'voltage', plus: net(source.plus), minus: net(source.minus) };
      case 'current': {
        const [part, terminal] = split(source.into);
        const terminals = catalog.get(document.parts[part]?.type ?? '')?.terminals ?? [];
        const index = terminals.findIndex((candidate) => candidate.id === terminal);
        if (index < 0) throw new Error(`No terminal is called '${source.into}'`);
        const inside = compiled.netlist.devices.find(({ id }) => id === part);
        if (inside) return { kind: 'current', device: part, terminal: index };
        // A part made of a single device has its terminals in another order.
        const { simulation } = catalog.get(document.parts[part]?.type ?? '') ?? {};
        const [device] = simulation?.kind === 'devices' ? simulation.devices({}) : [];
        if (!device) throw new Error(`Nothing can be measured at '${source.into}'`);
        return {
          kind: 'current',
          device: deviceId(part, device.id),
          terminal: device.terminals.indexOf(terminal),
        };
      }
      case 'power':
        return { kind: 'power', device: source.part };
      case 'state':
        return { kind: 'state', device: source.part, state: source.state };
    }
  };
  return measure.quantity === 'gain'
    ? { ...measure, input: signal(measure.input), output: signal(measure.output) }
    : { ...measure, signal: signal(measure.signal) };
}

/** What was measured in the loop of a goal, or is on the bench right now. */
export interface LoopReading {
  source: number;
  keeper: number;
  current: number;
}

export const loopSignals = ({
  source,
  keeper,
  current,
}: Loop): [keyof LoopReading, Loop['current']][] => [
  ['source', source.signal],
  ['keeper', keeper.signal],
  ['current', current],
];

/** Null if one of the values is missing. */
export function readLoop(
  loop: Loop,
  read: (signal: Loop['current'], name: keyof LoopReading) => number | null | undefined,
): LoopReading | null {
  const values = loopSignals(loop).map(([name, signal]) => [name, read(signal, name)] as const);
  if (values.some(([, value]) => value === null || value === undefined)) return null;
  return Object.fromEntries(values) as unknown as LoopReading;
}

export interface GoalResult {
  met: boolean;
  /** Null if it could not be measured. */
  value: number | null;
  /** Where that was, if the goal has several places. It is the first one that misses the goal. */
  place?: string;
  /** A part broke during this test, so what came after says nothing about the circuit. */
  cutShort: boolean;
  loop?: LoopReading;
}

export interface DestroyedPart {
  part: string;
  name: string;
  type: string;
  preset: string | undefined;
  given: boolean;
  failure: TrialFailure;
  /** It lasted for the test, but would not for long. */
  later: boolean;
}

export interface CheckResult {
  passed: boolean;
  goals: Record<string, GoalResult>;
  /** Bonuses only count when all goals are met. */
  bonuses: Record<string, { met: boolean; goals: Record<string, GoalResult> }>;
  /** Each part once, the first to fail first. */
  destroyed: DestroyedPart[];
  /** Why the circuit could not be simulated. */
  error: { message: string; parts: string[] } | null;
}

export function gradeReport(
  report: TrialReport,
  challenge: Challenge,
  document: CircuitDocument,
): CheckResult {
  const values = Object.assign({}, ...report.runs.map((run) => run.values)) as Record<
    string,
    number | null
  >;
  const grade = (goal: Omit<Goal, 'text'>, bonus?: string): GoalResult => {
    const cutShort = report.runs.some(
      ({ id, failures }) => id === goal.test && failures.length > 0,
    );
    const results = measuresOf(goal).map(({ place }) => {
      const value = cutShort ? null : (values[placeKey(goalKey(goal, bonus), place)] ?? null);
      return { value, met: value !== null && isWithin(value, goal), place };
    });
    const missed = results.find(({ met }) => !met);
    const { value, place } = missed ?? (results[0] as (typeof results)[number]);
    const loop =
      goal.loop && !cutShort
        ? readLoop(goal.loop, (_, name) => values[loopKey(goalKey(goal, bonus), name)])
        : null;
    return {
      value,
      met: !missed,
      cutShort,
      ...(missed && place !== undefined && { place }),
      ...(loop && { loop }),
    };
  };

  const given = new Set(challenge.given.map((g) => g.id));
  const destroyed = new Map<string, DestroyedPart>();
  const failures = [
    ...report.runs.flatMap((run) => run.failures.map((failure) => ({ failure, later: false }))),
    ...report.runs.flatMap((run) => run.worn.map((failure) => ({ failure, later: true }))),
  ];
  for (const { failure, later } of failures) {
    // Parts made of several devices have ids like '<part>:<device>'.
    const id = failure.device.split(':')[0] as string;
    const part = document.parts[id];
    if (!part || destroyed.has(id)) continue;
    destroyed.set(id, {
      part: id,
      name: part.name,
      type: part.type,
      preset: part.preset,
      given: given.has(id),
      failure,
      later,
    });
  }

  const goals = Object.fromEntries(challenge.goals.map((goal) => [goal.id, grade(goal)]));
  const failed = report.runs.find((run) => run.error)?.error ?? null;
  const passed =
    failed === null && destroyed.size === 0 && Object.values(goals).every((goal) => goal.met);
  const bonuses = Object.fromEntries(
    challenge.bonuses.map((bonus) => {
      const results = Object.fromEntries(
        bonus.goals.map((goal) => [goal.id, grade(goal, bonus.id)]),
      );
      return [
        bonus.id,
        { met: passed && Object.values(results).every((goal) => goal.met), goals: results },
      ];
    }),
  );
  const parts = failed
    ? [...(failed.devices ?? []), ...(failed.device ? [failed.device] : [])]
    : [];
  return {
    passed,
    goals,
    bonuses,
    destroyed: [...destroyed.values()],
    error: failed && {
      message: explainError(failed.code),
      parts: [...new Set(parts.map((id) => id.split(':')[0] as string))],
    },
  };
}

export const isWithin = (value: number, { min, max }: Pick<Goal, 'min' | 'max'>): boolean =>
  (min === undefined || value >= min) && (max === undefined || value <= max);

function explainError(code: string): string {
  switch (code) {
    case 'undetermined':
      return 'Part of the circuit has no complete path, so its voltages could be anything.';
    case 'no_convergence':
      return 'The simulator found no stable voltages for this circuit.';
    case 'parameter_out_of_range':
      return 'One of the parts has a value that is not possible.';
    default:
      return 'This circuit could not be simulated.';
  }
}
