import type { Catalog } from '@livebench/catalog';
import {
  type CircuitDocument,
  compileNetlist,
  type Endpoint,
  type Part,
  terminalKey,
} from '@livebench/document';
import type { Assembly, PinOfPart } from '@livebench/module';
import type { FindPin } from './guide.ts';
import type { Challenge, Guide, GuideStep, Take, TerminalName, Yours } from './types.ts';

/** A part that a step hands out, with everything that the challenge's own solution says of it. */
export type Handout = Take & Assembly['parts'][number];

/** Marks parts that the app has put in, so that it finds them again. */
const PREFIX = 'step-';

export function handoutOf(challenge: Challenge, take: Take): Handout {
  const model = challenge.solutions.goals.parts[take.part];
  if (!model) throw new Error(`The solution has no part "${take.part}"`);
  const params = { ...model.params, ...take.params };
  return {
    ...take,
    id: `${PREFIX}${take.part}`,
    type: model.type,
    ...(model.preset !== undefined && { preset: model.preset }),
    ...(Object.keys(params).length > 0 && { params }),
  };
}

const isLike = (part: Part, { type, preset, params = {} }: Handout, catalog: Catalog): boolean =>
  part.type === type &&
  (preset === undefined || (part.preset ?? catalog.get(type)?.defaultPreset) === preset) &&
  Object.entries(params).every(([name, value]) =>
    typeof value === 'number' && value !== 0
      ? Math.abs(Number(part.params[name]) / value - 1) < 0.001
      : part.params[name] === value,
  );

export interface Help {
  assembly: Assembly;
  /** Parts that are there and get other values. */
  changes: Change[];
  /** Whether the value is still the old one that the step wants to change. */
  waits: boolean;
  /** A wire that joins what the circuit of the step keeps apart. The assembly takes it out. */
  bridge: { from: PinOfPart; to: PinOfPart } | null;
  /** The connection that is left to the learner. Null as long as its parts are not there. */
  yours: YoursOnBench | null;
  /** Who plays the parts of the solution on the bench, and whether the value is right. */
  present: ReadonlyMap<string, { id: string; isRight: boolean }>;
  find: FindPin;
}

export interface YoursOnBench extends Pick<Yours, 'ask' | 'because'> {
  /** What is still to be connected. */
  open: [PinOfPart, PinOfPart][];
}

export interface Change {
  id: string;
  preset?: string;
  params: NonNullable<Take['params']>;
}

/** A part on the bench that plays a part of the solution. */
interface Player {
  id: string;
  /** Resistors and the like work either way round. */
  isTurned: boolean;
}
type Cast = ReadonlyMap<string, Player>;

/** Enough for every challenge. Beyond that, the best cast so far is good enough. */
const MOST_TRIES = 20_000;

/**
 * Finds out what is still to be done for a step: parts to put in, wires to lay and a value to
 * change. What the learner has built is recognized by what is connected with what, and stays.
 */
export function helpWith(
  document: CircuitDocument,
  challenge: Challenge,
  guide: Guide,
  step: GuideStep,
  catalog: Catalog,
): Help {
  const steps = guide.steps.slice(0, guide.steps.indexOf(step) + 1);
  const handouts = steps
    .flatMap(({ take = [] }) => take)
    .map((take) => {
      const changes = steps.filter(({ change }) => change?.part === take.part);
      const params = Object.assign({}, take.params, ...changes.map((each) => each.change?.params));
      return handoutOf(challenge, { ...take, params });
    });
  const given = new Set(challenge.given.map(({ id }) => id));
  const { terminalNets } = compileNetlist(document, catalog);
  const places = new Set([...given, ...handouts.map(({ part }) => part)]);
  const { wires, removes = [] } = challenge.solutions.goals;
  const all = [
    ...challenge.wired.filter((wire) => !removes.some((gone) => gone.join() === wire.join())),
    ...wires,
  ];
  const wanted = all.filter((ends) => ends.every((name) => places.has(split(name)[0])));
  const cast = findCast(document, handouts, given, wanted, terminalNets, catalog);
  const pin = (name: TerminalName): PinOfPart => {
    const [part, terminal] = split(name);
    const player = cast.get(part);
    return {
      part: given.has(part) ? part : (player?.id ?? `${PREFIX}${part}`),
      terminal: player?.isTurned ? other(terminal) : terminal,
    };
  };
  const { bridge, remove } = findBridges(document, all, wanted, pin, catalog);
  const nets =
    remove.length > 0
      ? compileNetlist(without(document, remove), catalog).terminalNets
      : terminalNets;
  const isOpen = (ends: [TerminalName, TerminalName]) => !isJoined(ends.map(pin), nets);
  const isThere = (name: TerminalName) => given.has(split(name)[0]) || cast.has(split(name)[0]);
  // Also those of later steps, which would be answered before they are asked.
  const kept = new Set(guide.steps.flatMap(({ yours }) => yours?.wires ?? []).map(String));
  const open = wanted.filter((ends) => isOpen(ends) && !kept.has(String(ends)));
  const asked = steps
    .flatMap(({ yours }) => yours ?? [])
    .filter(({ wires }) => wires.flat().every(isThere));
  const own = asked.find(({ wires }) => wires.some(isOpen)) ?? asked.find((y) => y === step.yours);
  const changes = handouts.flatMap((handout): Change[] => {
    const part = document.parts[cast.get(handout.part)?.id ?? ''];
    if (!part || isLike(part, handout, catalog)) return [];
    const { preset, params = {} } = handout;
    return [{ id: part.id, params, ...(preset !== undefined && { preset }) }];
  });
  const late = step.change && cast.get(step.change.part)?.id;
  return {
    assembly: {
      label: 'Build the step',
      parts: handouts.filter(({ part }) => !cast.has(part)),
      wires: open.map(([from, to]) => [pin(from), pin(to)]),
      remove,
    },
    changes,
    waits: changes.some(({ id }) => id === late),
    bridge,
    yours: own
      ? {
          ask: own.ask,
          because: own.because,
          open: own.wires.filter(isOpen).map(([from, to]) => [pin(from), pin(to)]),
        }
      : null,
    present: new Map(
      [...cast].map(([part, { id }]) => [
        part,
        { id, isRight: !changes.some((change) => change.id === id) },
      ]),
    ),
    find: (name) => {
      const [part] = split(name);
      return given.has(part) || cast.has(part) ? pin(name) : undefined;
    },
  };
}

export function applyChange(draft: CircuitDocument, { id, preset, params }: Change): void {
  const part = draft.parts[id];
  if (!part) return;
  if (preset !== undefined && part.preset !== preset) {
    // A real part brings its own values.
    part.preset = preset;
    part.params = {};
  }
  Object.assign(part.params, params);
}

/** Whether nothing is left that the app could do. */
export const isDone = ({ assembly, changes }: Help): boolean =>
  assembly.parts.length === 0 &&
  assembly.wires.length === 0 &&
  !assembly.remove?.length &&
  changes.length === 0;

const isJoined = (ends: PinOfPart[], nets: ReadonlyMap<string, number>): boolean => {
  const [one, other] = ends.map(({ part, terminal }) => nets.get(terminalKey(part, terminal)));
  return one !== undefined && one === other;
};

const without = (document: CircuitDocument, ids: string[]): CircuitDocument => ({
  ...document,
  wires: Object.fromEntries(Object.entries(document.wires).filter(([id]) => !ids.includes(id))),
});

/** Enough for a bench where everything is wrong. After that, whole nets are taken out. */
const MOST_BRIDGES = 6;

/**
 * Finds wires that join what the solution keeps apart. Taking out as few as possible leaves alone
 * what the learner has done right.
 */
function findBridges(
  document: CircuitDocument,
  all: [TerminalName, TerminalName][],
  wanted: [TerminalName, TerminalName][],
  pin: (name: TerminalName) => PinOfPart,
  catalog: Catalog,
): { bridge: Help['bridge']; remove: string[] } {
  // A plus or an anode is easier to find than one end of a resistor.
  const isEven = ({ terminal }: PinOfPart) => terminal === 'a' || terminal === 'b';
  const apart = [...groupsOf(all)].map((names) =>
    names.map(pin).toSorted((one, two) => Number(isEven(one)) - Number(isEven(two))),
  );
  const survey = (gone: string[]) => {
    const { terminalNets } = compileNetlist(without(document, gone), catalog);
    const meeting = new Map<number, PinOfPart[]>();
    for (const pins of apart) {
      const seen = new Set<number>();
      for (const each of pins) {
        const net = terminalNets.get(terminalKey(each.part, each.terminal));
        if (net === undefined || seen.has(net)) continue;
        seen.add(net);
        meeting.set(net, [...(meeting.get(net) ?? []), each]);
      }
    }
    const clashes = [...meeting].filter(([, pins]) => pins.length > 1);
    const joined = wanted.filter((ends) => isJoined(ends.map(pin), terminalNets)).length;
    const excess = clashes.reduce((sum, [, pins]) => sum + pins.length - 1, 0);
    return { clashes, excess, joined, terminalNets };
  };
  let now = survey([]);
  const [first] = now.clashes;
  if (!first) return { bridge: null, remove: [] };
  const [from, to] = first[1] as [PinOfPart, PinOfPart];
  const remove: string[] = [];
  while (now.excess > 0 && remove.length < MOST_BRIDGES) {
    const nets = new Set(now.clashes.map(([net]) => net));
    const options = wiresOn(without(document, remove), nets, now.terminalNets)
      .map((id) => ({ id, after: survey([...remove, id]) }))
      .filter(({ after }) => after.excess < now.excess)
      .toSorted((a, b) => b.after.joined - a.after.joined || a.after.excess - b.after.excess);
    const best = options[0];
    if (!best) break;
    remove.push(best.id);
    now = best.after;
  }
  // Two ways lead across, or too many. Then these nets are wired afresh.
  if (now.excess > 0) {
    const nets = new Set(now.clashes.map(([net]) => net));
    remove.push(...wiresOn(without(document, remove), nets, now.terminalNets));
  }
  return { bridge: { from, to }, remove };
}

/** All wires that belong to one of the nets, also those between two junctions. */
function wiresOn(
  { wires }: CircuitDocument,
  nets: ReadonlySet<number>,
  terminalNets: ReadonlyMap<string, number>,
): string[] {
  const keyOf = (end: Endpoint) =>
    'junction' in end ? end.junction : terminalKey(end.part, end.terminal);
  const reached = new Set([...terminalNets].flatMap(([key, net]) => (nets.has(net) ? [key] : [])));
  const found = new Set<string>();
  for (let size = -1; size < found.size; ) {
    size = found.size;
    for (const { id, from, to } of Object.values(wires)) {
      const keys = [keyOf(from), keyOf(to)];
      if (found.has(id) || !keys.some((key) => reached.has(key))) continue;
      found.add(id);
      for (const key of keys) reached.add(key);
    }
  }
  return [...found];
}

/** Terminals that are connected with each other, group by group. */
function groupsOf(wires: [TerminalName, TerminalName][]): Set<TerminalName[]> {
  const groups = new Map<TerminalName, TerminalName[]>();
  for (const [from, to] of wires) {
    const [one, two] = [groups.get(from) ?? [from], groups.get(to) ?? [to]];
    const both = one === two ? one : [...one, ...two];
    for (const name of both) groups.set(name, both);
  }
  return new Set(groups.values());
}

const split = (name: TerminalName): [part: string, terminal: string] => {
  const dot = name.indexOf('.');
  return [name.slice(0, dot), name.slice(dot + 1)];
};

const other = (terminal: string) => (terminal === 'a' ? 'b' : 'a');

function netOf(
  name: TerminalName,
  cast: Cast,
  given: ReadonlySet<string>,
  nets: ReadonlyMap<string, number>,
): number | undefined {
  const [part, terminal] = split(name);
  if (given.has(part)) return nets.get(terminalKey(part, terminal));
  const player = cast.get(part);
  return player && nets.get(terminalKey(player.id, player.isTurned ? other(terminal) : terminal));
}

/**
 * Finds out who plays whom, with as few connections of the solution missing as possible. It stops
 * following a cast as soon as it is no better than the best one so far.
 */
function findCast(
  document: CircuitDocument,
  handouts: Handout[],
  given: ReadonlySet<string>,
  wires: [TerminalName, TerminalName][],
  nets: ReadonlyMap<string, number>,
  catalog: Catalog,
): Cast {
  const marks = new Set(handouts.map(({ id }) => id));
  const own = Object.values(document.parts).filter((part) => !given.has(part.id));
  // Each wire is looked at once the later one of its two parts has a player.
  const order = new Map(handouts.map(({ part }, index) => [part, index]));
  const turnOf = (name: TerminalName) => order.get(split(name)[0]) ?? 0;
  const wiresAt = Map.groupBy(wires, ([from, to]) => Math.max(turnOf(from), turnOf(to)));
  let best: Cast = new Map();
  let least = Number.POSITIVE_INFINITY;
  let tries = 0;
  const go = (index: number, cast: Map<string, Player>, missing: number) => {
    if (missing >= least || tries > MOST_TRIES) return;
    tries += 1;
    const handout = handouts[index];
    if (!handout) {
      [best, least] = [new Map(cast), missing];
      return;
    }
    const next = (player: Player | null) => {
      if (player) cast.set(handout.part, player);
      const open = (wiresAt.get(index) ?? []).filter(([from, to]) => {
        const net = netOf(from, cast, given, nets);
        return net === undefined || net !== netOf(to, cast, given, nets);
      });
      const part = document.parts[player?.id ?? ''];
      // The right value only decides between parts that are connected equally well.
      const other = part && !isLike(part, handout, catalog) ? 0.01 : 0;
      go(index + 1, cast, missing + open.length + other);
      cast.delete(handout.part);
    };
    const taken = new Set([...cast.values()].map(({ id }) => id));
    const marked = document.parts[handout.id];
    if (marked?.type === handout.type) return next({ id: marked.id, isTurned: false });
    const candidates = own.filter(
      ({ id, type }) => type === handout.type && !taken.has(id) && !marks.has(id),
    );
    const terminals = catalog.get(handout.type)?.terminals.map(({ id }) => id);
    const ways = terminals?.join() === 'a,b' ? [false, true] : [false];
    for (const { id } of candidates) for (const isTurned of ways) next({ id, isTurned });
    // Nobody is there to play it, so it is still to be put in.
    if (candidates.length === 0) next(null);
  };
  go(0, new Map(), 0);
  return best;
}
