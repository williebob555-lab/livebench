import { catalog } from '@livebench/catalog';
import { type CircuitDocument, terminalKey } from '@livebench/document';
import type { LiveCircuit } from '@livebench/module';
import type { Frame } from '@livebench/protocol';
import { guides } from '../content/guide/index.ts';
import { theory } from '../content/theory/index.ts';
import type {
  Goal,
  Guide,
  GuideStep,
  Meaning,
  Skill,
  Sum,
  Take,
  TheoryStep,
  Watch,
} from './types.ts';

/** The bonus for solving the exercise at the end of a challenge. */
export const AGAIN = 'again';

export const guideOf = (skill: Skill): Guide | undefined => guides[skill.id];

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

/** Whether a token belongs into a place of the formula. */
export const belongs = (sum: Sum, name: string, token: Token): boolean => {
  const [value, unit] = sum.known[name] ?? [];
  return token.value === value && token.unit === unit;
};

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

/** Whether the bench has a part like this, apart from those that were there from the start. */
export function isOnBench(document: CircuitDocument, take: Take, given: ReadonlySet<string>) {
  const definition = catalog.get(take.type);
  return Object.values(document.parts).some(
    (part) =>
      part.type === take.type &&
      !given.has(part.id) &&
      (take.preset === undefined ||
        part.preset === take.preset ||
        (part.preset === undefined && definition?.defaultPreset === take.preset)) &&
      Object.entries(take.params ?? {}).every(([name, value]) =>
        typeof value === 'number'
          ? Math.abs(Number(part.params[name]) / value - 1) < 0.001
          : part.params[name] === value,
      ),
  );
}

/** What a frame shows at the place of a watch. Undefined if there is nothing to read. */
export function readWatch(watch: Watch, live: LiveCircuit, frame: Frame): number | undefined {
  const { signal } = watch;
  const read = (values: Float32Array, at: number) => values[at] ?? Number.NaN;
  let mean: number;
  let rms: number;
  if (signal.kind === 'voltage') {
    if (frame.netVoltages.length !== live.compiled.netCount) return undefined;
    const net = (name: string) => {
      const dot = name.indexOf('.');
      return live.compiled.terminalNets.get(terminalKey(name.slice(0, dot), name.slice(dot + 1)));
    };
    const [plus, minus] = [net(signal.plus), net(signal.minus)];
    if (plus === undefined || minus === undefined) return undefined;
    mean = read(frame.netMeans, plus) - read(frame.netMeans, minus);
    // Only right beside a net that stands still, and every place that is watched is.
    rms = read(frame.netRms, plus);
    mean = watch.as === 'swing' ? read(frame.netMeans, plus) : mean;
  } else {
    const dot = signal.into.indexOf('.');
    const [part, terminal] = [signal.into.slice(0, dot), signal.into.slice(dot + 1)];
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
