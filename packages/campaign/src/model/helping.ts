import type { Catalog } from '@livebench/catalog';
import { type CircuitDocument, compileNetlist, type Part, terminalKey } from '@livebench/document';
import type { Assembly } from '@livebench/module';
import type { FindPin } from './guide.ts';
import type { Challenge, Guide, GuideStep, Take, TerminalName } from './types.ts';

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
  /** A part that is there and gets a new value. */
  change: { id: string; params: NonNullable<Take['params']> } | null;
  /** Parts of the solution that are on the bench with the right value. */
  present: ReadonlySet<string>;
  find: FindPin;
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
  const wires = challenge.solutions.goals.wires.filter((ends) =>
    ends.every((name) => places.has(split(name)[0])),
  );
  const cast = findCast(document, handouts, given, wires, terminalNets, catalog);
  const missing = handouts.filter(({ part }) => !cast.has(part));
  const isJoined = ([from, to]: [TerminalName, TerminalName]) => {
    const [one, other] = [from, to].map((name) => netOf(name, cast, given, terminalNets));
    return one !== undefined && one === other;
  };
  const pin = (name: TerminalName) => {
    const [part, terminal] = split(name);
    const player = cast.get(part);
    return {
      part: given.has(part) ? part : (player?.id ?? `${PREFIX}${part}`),
      terminal: player?.isTurned ? other(terminal) : terminal,
    };
  };
  const { change } = step;
  const changed = change && cast.get(change.part);
  const isChanged =
    !changed ||
    Object.entries(change.params).every(
      ([name, value]) => document.parts[changed.id]?.params[name] === value,
    );
  return {
    assembly: {
      label: 'Build the step',
      parts: missing,
      wires: wires.filter((wire) => !isJoined(wire)).map(([from, to]) => [pin(from), pin(to)]),
    },
    change: isChanged ? null : { id: changed.id, params: change.params },
    present: new Set(
      handouts.flatMap((handout) => {
        const part = document.parts[cast.get(handout.part)?.id ?? ''];
        return part && isLike(part, handout, catalog) ? [handout.part] : [];
      }),
    ),
    find: (name) => {
      const [part] = split(name);
      return given.has(part) || cast.has(part) ? pin(name) : undefined;
    },
  };
}

export const isDone = ({ assembly, change }: Help): boolean =>
  assembly.parts.length === 0 && assembly.wires.length === 0 && change === null;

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
