import { catalog } from '@livebench/catalog';
import { terminalKey } from '@livebench/document';
import type { LiveCircuit, PinOfPart } from '@livebench/module';
import type { Frame } from '@livebench/protocol';
import { guides } from '../content/guide/index.ts';
import { theory } from '../content/theory/index.ts';
import { calculate } from './theory.ts';
import type {
  Goal,
  Guide,
  GuideStep,
  Meaning,
  Skill,
  Sum,
  TerminalName,
  TheoryStep,
  Watch,
} from './types.ts';

/** The bonus for solving the exercise at the end of a challenge. */
export const AGAIN = 'again';

export const guideOf = (skill: Skill): Guide | undefined => guides[skill.id];

const ways = new Map<string, Guide | undefined>();

/**
 * What the panel leads through: the steps that do something on the bench. What there is to
 * understand and to calculate belongs to the lessons.
 */
export function wayOf(skill: Skill): Guide | undefined {
  if (!ways.has(skill.id)) {
    const guide = guideOf(skill);
    ways.set(skill.id, guide && { ...guide, steps: guide.steps.filter(isOnTheBench) });
  }
  return ways.get(skill.id);
}

const isOnTheBench = ({ take, change, act, watch, yours }: GuideStep): boolean =>
  [take, change, act, watch, yours].some((each) => each !== undefined);

/** Close enough to go on. What there is to buy is about this far apart. */
const ANSWER = 0.12;

/** Whether a value answers a sum, or else what a likely mix-up left out. */
export function judgeAnswer(
  sum: Sum,
  exact: number,
  value: number,
): { isRight: boolean; says?: string } {
  const isAbout = (other: number, within: number) => Math.abs(value / other - 1) < within;
  const slip = sum.slips?.find((each) => isAbout(each.value, 0.02));
  if (slip) return { isRight: false, says: slip.says };
  return { isRight: isAbout(exact, ANSWER) || isAbout(sum.choose ?? exact, 0.02) };
}

export const theoryOf = (skill: Skill, step: GuideStep): TheoryStep | undefined =>
  theory[skill.id]?.find(({ id }) => id === step.id);

export const sumOf = (skill: Skill, step: GuideStep): Sum | undefined =>
  step.sum === false ? undefined : (step.sum ?? theoryOf(skill, step)?.sum);

/** A number to put into a formula. */
export interface Token {
  key: string;
  value: number;
  unit: string;
  /** What it is, or nothing where the learner has to know. */
  about: string | null;
}

/**
 * The numbers to choose from. They lie in another order than in the formula, which is always the
 * same for the same sum.
 */
export function tokensOf(sum: Sum, decoys: [number, string][] = []): Token[] {
  const tokens: Token[] = [
    ...Object.entries(sum.known).map(([key, [value, unit, about]]) => ({
      key,
      value,
      unit,
      about: decoys.length > 0 ? null : about,
    })),
    ...decoys.map(([value, unit], index) => ({ key: `decoy ${index}`, value, unit, about: null })),
  ];
  // Every second one first: enough to not simply go from left to right.
  return [...tokens.filter((_, i) => i % 2 === 1), ...tokens.filter((_, i) => i % 2 === 0)];
}

/**
 * The places that are left to the learner. In a step, the rest is filled in already, so that only
 * the part that matters takes a thought. The exercise at the end leaves all of them.
 */
export const openPlaces = (sum: Sum, isExercise: boolean): string[] => {
  const names = Object.keys(sum.known);
  return isExercise ? names : (sum.ask ?? names.slice(0, 2));
};

/** Whether a token belongs into a place of the formula. */
export const belongs = (sum: Sum, name: string, token: Token): boolean => {
  const [value, unit] = sum.known[name] ?? [];
  return token.value === value && token.unit === unit;
};

/** Nobody has to copy the last digit of what an instrument shows. */
const READING = 0.05;

/** Whether what was typed is the number that the instrument shows. */
export const isReading = (sum: Sum, name: string, value: number): boolean =>
  Math.abs(value / (sum.known[name]?.[0] ?? Number.NaN) - 1) < READING;

/** Whether something else than this kind of quantity is asked for there. */
export const isOtherKind = (sum: Sum, name: string, token: Token): boolean =>
  sum.known[name]?.[1] !== token.unit;

const quantities: Record<string, string> = {
  V: 'a voltage',
  A: 'a current',
  Ω: 'a resistance',
  W: 'a power',
  F: 'a capacitance',
  H: 'an inductance',
  Hz: 'a frequency',
  s: 'a time',
  '%': 'a share',
  '°C': 'a temperature',
  '': 'a plain number',
};
export const quantityOf = (unit: string): string => quantities[unit] ?? `a value in ${unit}`;

/** Where a terminal of the challenge or of its solution is on the bench. */
export type FindPin = (name: TerminalName) => PinOfPart | undefined;

/** What a frame shows at the place of a watch. Undefined if there is nothing to read. */
export function readWatch(
  watch: Watch,
  live: LiveCircuit,
  frame: Frame,
  find: FindPin,
): number | undefined {
  const { signal } = watch;
  const read = (values: Float32Array, at: number) => values[at] ?? Number.NaN;
  let mean: number;
  let rms: number;
  if (signal.kind === 'voltage') {
    if (frame.netVoltages.length !== live.compiled.netCount) return undefined;
    const net = (name: TerminalName) => {
      const pin = find(name);
      return pin && live.compiled.terminalNets.get(terminalKey(pin.part, pin.terminal));
    };
    const [plus, minus] = [net(signal.plus), net(signal.minus)];
    if (plus === undefined || minus === undefined) return undefined;
    mean = read(frame.netMeans, plus) - read(frame.netMeans, minus);
    // Only right beside a net that stands still, and every place that is watched is.
    rms = read(frame.netRms, plus);
    mean = watch.as === 'swing' ? read(frame.netMeans, plus) : mean;
  } else {
    const pin = find(signal.into);
    if (!pin) return undefined;
    const { part, terminal } = pin;
    const type = live.document.parts[part]?.type ?? '';
    const index = catalog.get(type)?.terminals.findIndex(({ id }) => id === terminal) ?? -1;
    let position = 0;
    for (const [at, device] of live.compiled.netlist.devices.entries()) {
      const names = live.readings[at] ?? [];
      if (device.id === part) {
        const own = names.indexOf(`current.${index}`);
        if (own < 0) return undefined;
        position += own;
        break;
      }
      position += names.length;
    }
    if (position >= frame.deviceMeans.length) return undefined;
    mean = read(frame.deviceMeans, position);
    rms = read(frame.deviceRms, position);
  }
  const value =
    watch.as === 'swing' ? 2 * Math.SQRT2 * Math.sqrt(Math.max(0, rms ** 2 - mean ** 2)) : mean;
  return Number.isNaN(value) ? undefined : value;
}

/** What a measured value that misses its goal says about the circuit. */
export function meaningOf(
  meaning: Meaning | undefined,
  value: number | null,
  { min, max }: Pick<Goal, 'min' | 'max'>,
): string | undefined {
  if (!meaning || value === null) return undefined;
  if (min !== undefined && value < min) return meaning.low;
  return max !== undefined && value > max ? meaning.high : undefined;
}

/** How a reading compares with what was worked out. */
export type Verdict = 'good' | 'near' | 'far';

/** A tenth is what a formula may be off, because models are a little more exact. */
const CLOSE = 0.1;

/** Where a goal measures the same, its limits decide. */
export function judgeReading(
  { expect, goal: id, near }: Watch,
  value: number,
  goals: readonly Goal[],
): Verdict | undefined {
  if (expect === undefined) return undefined;
  const error = expect === 0 ? Math.abs(value) : Math.abs(Math.abs(value / expect) - 1);
  const isClose = error < (expect === 0 ? 0.03 : CLOSE);
  const goal = goals.find((each) => each.id === id);
  if (!goal) return isClose ? 'good' : near && error < 2 * CLOSE ? 'near' : 'far';
  const size = expect < 0 ? value : Math.abs(value);
  const { min = -Infinity, max = Infinity } = goal;
  if (size >= min && size <= max) return 'good';
  return isClose ? 'near' : 'far';
}

/** What the learner has worked out so far for goals that the test measures, by goal. */
export function predictionsOf(
  skill: Skill,
  worked: ReadonlySet<string>,
): ReadonlyMap<string, number> {
  const steps = guideOf(skill)?.steps ?? [];
  return new Map(
    steps.flatMap((step): [string, number][] => {
      const sum = sumOf(skill, step);
      const { measuredBy } = sum ?? {};
      if (!sum || !measuredBy || measuredBy.bonus || !worked.has(step.id)) return [];
      return [[measuredBy.goal, calculate(theoryOf(skill, step) ?? step, sum)]];
    }),
  );
}
