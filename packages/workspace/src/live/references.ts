import { catalog, type PartDefinition } from '@livebench/catalog';
import { type Part, partCalled, readSetting, settingsOf } from '@livebench/document';
import { handleOf } from '@livebench/formula';
import type { BenchContext, LiveCircuit, PartValue, ReferenceSource } from '@livebench/module';
import type { Frame } from '@livebench/protocol';
import { LiveReadings, type Reading, swingOf } from './readings.ts';
import { DIGITS, SteadyNumber } from './steady.ts';

/** Milliseconds between two looks at what is measured. */
const INTERVAL = 200;

/** A swing smaller than this part of the mean is not worth telling apart. */
const NO_SWING = 1e-3;

interface Measurement {
  /** Behind the name of the part, for example 'V' or 'base.V'. */
  path: string;
  label: string;
  unit: 'V' | 'A' | 'W';
  /** Undefined if there is nothing to measure, or a text if it cannot be told. */
  measure(readings: LiveReadings, frame: Frame): number | string | undefined;
}

/** The RMS value of a voltage between two points. It follows from theirs only if one is steady. */
function rmsBetween(a: Reading, b: Reading): number | undefined {
  const steady = [a, b].some((end) => swingOf(end) <= NO_SWING * Math.abs(end.rms));
  if (!steady) return undefined;
  return Math.sqrt(Math.max(0, a.rms ** 2 - 2 * a.mean * b.mean + b.rms ** 2));
}

/** What can be measured on a part. Between two ends, only the size counts, as on the bench. */
export function measurementsOf(part: Part, definition: PartDefinition): Measurement[] {
  if (definition.board || ['none', 'ground'].includes(definition.simulation.kind)) return [];
  const { id } = part;
  const [first, second, ...others] = definition.terminals;
  const at = (readings: LiveReadings, frame: Frame, terminal: string) =>
    readings.voltage(frame, readings.terminalNet(id, terminal));
  const whole: Measurement[] = [];
  if (first && second && others.length === 0) {
    const ends = (readings: LiveReadings, frame: Frame) => {
      const [a, b] = [at(readings, frame, first.id), at(readings, frame, second.id)];
      return a && b ? ([a, b] as const) : undefined;
    };
    whole.push(
      {
        path: 'V',
        label: 'Voltage across',
        unit: 'V',
        measure: (readings, frame) => {
          const found = ends(readings, frame);
          return found && Math.abs(found[0].mean - found[1].mean);
        },
      },
      {
        path: 'I',
        label: 'Current through',
        unit: 'A',
        measure: (readings, frame) => {
          const current = readings.terminalCurrent(frame, id, first.id);
          return current && Math.abs(current.mean);
        },
      },
      {
        path: 'Vrms',
        label: 'Voltage across, RMS',
        unit: 'V',
        measure: (readings, frame) => {
          const found = ends(readings, frame);
          return (
            found &&
            (rmsBetween(...found) ??
              `Both ends of ${part.name} swing, so its RMS voltage needs a meter across it.`)
          );
        },
      },
      {
        path: 'Irms',
        label: 'Current through, RMS',
        unit: 'A',
        measure: (readings, frame) => readings.terminalCurrent(frame, id, first.id)?.rms,
      },
    );
  }
  whole.push({
    path: 'P',
    label: 'Power',
    unit: 'W',
    measure: (readings, frame) => readings.part(frame, id, 'power')?.mean,
  });
  const single = definition.terminals.flatMap((terminal): Measurement[] => [
    {
      path: `${terminalHandle(terminal.id)}.V`,
      label: `Voltage at ${terminal.label}`,
      unit: 'V',
      measure: (readings, frame) => at(readings, frame, terminal.id)?.mean,
    },
    {
      path: `${terminalHandle(terminal.id)}.I`,
      label: `Current into ${terminal.label}`,
      unit: 'A',
      measure: (readings, frame) => readings.terminalCurrent(frame, id, terminal.id)?.mean,
    },
  ]);
  return [...whole, ...single];
}

const terminalHandle = (id: string): string => id.replace(/[^\p{L}\d_]+/gu, '_');

/** 'Q1.base.V', for the voltage at one terminal or the current into it. */
export const terminalReference = (part: Part, terminal: string, letter: 'V' | 'I'): string =>
  `${handleOf(part.name)}.${terminalHandle(terminal)}.${letter}`;

type Found = ReturnType<ReferenceSource['read']>;

/** Reads settings from the open circuit, and measurements from what the core sends. */
export class CircuitReferences implements ReferenceSource {
  readonly #context: BenchContext;
  /** What was given out, which stays the same until everybody is told. */
  #given = new Map<string, Found>();
  /** The names that somebody has read since they were last told. */
  readonly #asked = new Set<string>();
  readonly #numbers = new Map<string, SteadyNumber>();
  #readings: LiveReadings | null = null;
  #lookedAt = 0;

  constructor(context: BenchContext) {
    this.#context = context;
  }

  start(): () => void {
    const { circuit, circuitError, core, live, references } = this.#context;
    references.source = this;
    let leave = () => {};
    const follow = () => {
      leave();
      this.#numbers.clear();
      leave = circuit.get()?.subscribe(this.#look) ?? leave;
      this.#look();
    };
    const stops = [
      circuit.subscribe(follow),
      live.subscribe(this.#look),
      circuitError.subscribe(this.#look),
      core.frame.subscribe(() => {
        const now = performance.now();
        if (now - this.#lookedAt < INTERVAL) return;
        this.#lookedAt = now;
        this.#look();
      }),
    ];
    follow();
    return () => {
      for (const stop of stops) stop();
      leave();
      references.source = null;
    };
  }

  read(name: string): Found {
    this.#asked.add(name);
    const given = this.#given.get(name);
    if (given !== undefined) return given;
    const found = this.#find(name);
    this.#given.set(name, found);
    return found;
  }

  valuesOf(handle: string): PartValue[] {
    const document = this.#context.circuit.get()?.get();
    const part = document && partCalled(document, handle);
    const definition = part && catalog.get(part.type);
    if (!part || !definition) return [];
    const names = [
      ...measurementsOf(part, definition).map(({ path }) => `${handle}.${path}`),
      ...settingsOf(part)
        .filter(({ param }) => !param.advanced)
        .map(({ name }) => name),
    ];
    return names.flatMap((name) => {
      const found = this.read(name);
      return found && 'value' in found ? [found] : [];
    });
  }

  /** Looks at everything that was asked for, and tells if any of it has changed. */
  readonly #look = (): void => {
    if (this.#given.size === 0) return;
    const now = new Map([...this.#given.keys()].map((name) => [name, this.#find(name)] as const));
    const isSame = [...now].every(([name, found]) => isEqual(found, this.#given.get(name)));
    if (isSame) return;
    for (const name of now.keys()) if (!this.#asked.has(name)) now.delete(name);
    this.#asked.clear();
    this.#given = now;
    const { version } = this.#context.references;
    version.set(version.get() + 1);
  };

  #find(name: string): Found {
    const document = this.#context.circuit.get()?.get();
    const [handle = '', ...path] = name.split('.');
    // 'fig.a' is only text, but 'R1.R' and 'LED.V' are meant for a part.
    const isMeant = /\p{L}\d+$/u.test(handle) || /^([VIPRCL]|[VI]rms)$/.test(path.at(-1) ?? '');
    if (!document) {
      return isMeant ? { problem: `Open the circuit with ${handle} to use its values.` } : null;
    }
    const part = partCalled(document, handle);
    const definition = part && catalog.get(part.type);
    if (!part || !definition) {
      return isMeant ? { problem: `There is no ${handle} in “${document.title}”.` } : null;
    }
    const setting = readSetting(document, name);
    if (setting) {
      const { param, quantity } = setting;
      return { name, label: param.label, kind: 'setting', value: quantity.value, unit: param.unit };
    }
    const measurement = measurementsOf(part, definition).find(
      (candidate) => candidate.path === path.join('.'),
    );
    if (!measurement) {
      return { problem: `${part.name} has no value called ${path.join('.')}.` };
    }
    const value = this.#measure(measurement);
    if (typeof value === 'string') return { problem: value };
    if (value === undefined) {
      return {
        problem: this.#context.circuitError.get()
          ? 'The circuit cannot be simulated yet, so nothing is measured.'
          : `There is no reading of ${part.name} at this moment.`,
      };
    }
    const { label, unit } = measurement;
    const known = this.#numbers.get(name) ?? new SteadyNumber();
    this.#numbers.set(name, known);
    const shown = Number(known.hold(value, unit).toPrecision(DIGITS));
    return { name, label, kind: 'measured', value: shown, unit };
  }

  #measure({ measure }: Measurement): number | string | undefined {
    const live = this.#context.live.get();
    const frame = this.#context.core.frame.get();
    if (!live || !frame || this.#context.circuitError.get()) return undefined;
    const readings = this.#readingsOf(live);
    return readings.fits(frame) ? measure(readings, frame) : undefined;
  }

  #readingsOf(live: LiveCircuit): LiveReadings {
    if (this.#readings?.circuit !== live) this.#readings = new LiveReadings(live, catalog);
    return this.#readings;
  }
}

function isEqual(a: Found, b: Found | undefined): boolean {
  if (!a || !b) return a === (b ?? null);
  if ('problem' in a || 'problem' in b) {
    return 'problem' in a && 'problem' in b && a.problem === b.problem;
  }
  return a.value === b.value && a.unit === b.unit && a.label === b.label && a.kind === b.kind;
}
