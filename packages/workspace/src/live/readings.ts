import {
  type Catalog,
  defaultParams,
  type ParamValue,
  type PartDefinition,
} from '@livebench/catalog';
import { deviceId, terminalKey } from '@livebench/document';
import type { LiveCircuit } from '@livebench/module';
import type { Frame } from '@livebench/protocol';
import { formatQuantity } from '@livebench/ui';
import { wireShares } from '../wiring/currents.ts';

/** The three values a frame has for every quantity. */
export interface Reading {
  now: number;
  /** Mean and RMS over the last tenth of a second. While time stands still, just the value now. */
  mean: number;
  rms: number;
}

/** RMS of the part that varied within the frame. In slow motion it is almost nothing. */
export const swingOf = ({ mean, rms }: Reading): number =>
  Math.sqrt(Math.max(0, rms * rms - mean * mean));

const NOTHING: Reading = { now: 0, mean: 0, rms: 0 };

/** After going back past an edit, what did not exist yet reads as NaN. */
const known = ({ now, mean, rms }: Reading): Reading | undefined =>
  Number.isNaN(now) ? undefined : { now: settle(now), mean: settle(mean), rms: settle(rms) };

/** Less than the solver's own accuracy, so it only means zero. */
const settle = (value: number): number => (Math.abs(value) < 1e-12 ? 0 : value);

interface CurrentTerm {
  index: number;
  share: number;
}

/**
 * Looks up what the bench shows in a frame: the voltage of a wire or terminal, the current in a wire
 * or into a terminal, and the readings of a part. Made once per loaded circuit.
 */
export class LiveReadings {
  readonly circuit: LiveCircuit;
  /** Position in the frame of every device reading, by '<device>/<reading>'. */
  readonly #positions = new Map<string, number>();
  readonly #count: number;
  readonly #terminals = new Map<string, CurrentTerm[]>();
  readonly #open = new Set<string>();
  readonly #wires = new Map<string, CurrentTerm[]>();

  constructor(circuit: LiveCircuit, catalog: Catalog) {
    this.circuit = circuit;
    for (const problem of circuit.compiled.problems) {
      if (problem.kind === 'unconnected') {
        this.#open.add(terminalKey(problem.part, problem.terminal));
      }
    }
    let position = 0;
    circuit.compiled.netlist.devices.forEach((device, index) => {
      for (const name of circuit.readings[index] ?? []) {
        this.#positions.set(`${device.id}/${name}`, position);
        position += 1;
      }
    });
    this.#count = position;

    for (const part of Object.values(circuit.document.parts)) {
      const definition = catalog.get(part.type);
      if (!definition) continue;
      for (const { device, terminals } of devicesOf(part.id, definition, part.params)) {
        terminals.forEach((terminal, order) => {
          const at = this.#positions.get(`${device}/current.${order}`);
          if (at === undefined) return;
          const key = terminalKey(part.id, terminal);
          const terms = this.#terminals.get(key) ?? [];
          terms.push({ index: at, share: 1 });
          this.#terminals.set(key, terms);
        });
      }
    }
    for (const { wire, terminals } of wireShares(circuit.document, catalog)) {
      this.#wires.set(
        wire,
        terminals.flatMap(({ key, share }) =>
          (this.#terminals.get(key) ?? []).map((term) => ({ ...term, share: term.share * share })),
        ),
      );
    }
  }

  /** Whether the frame can be of this circuit. One that was on its way when it changed is not. */
  fits(frame: Frame): boolean {
    return (
      frame.netVoltages.length === this.circuit.compiled.netCount &&
      frame.deviceReadings.length === this.#count
    );
  }

  wireNet(wire: string): number | undefined {
    return this.circuit.compiled.wireNets.get(wire);
  }

  terminalNet(part: string, terminal: string): number | undefined {
    return this.circuit.compiled.terminalNets.get(terminalKey(part, terminal));
  }

  /** Whether nothing is connected to a terminal that should not be left open. */
  isOpen(part: string, terminal: string): boolean {
    return this.#open.has(terminalKey(part, terminal));
  }

  voltage(frame: Frame, net: number | undefined): Reading | undefined {
    if (net === undefined || net >= frame.netVoltages.length) return undefined;
    return known({
      now: frame.netVoltages[net] as number,
      mean: frame.netMeans[net] as number,
      rms: frame.netRms[net] as number,
    });
  }

  /** In the wire's own direction, from its `from` end to its `to` end. */
  wireCurrent(frame: Frame, wire: string): Reading | undefined {
    const terms = this.#wires.get(wire);
    return terms && known(sum(frame, terms));
  }

  /** Positive when it flows into the part. */
  terminalCurrent(frame: Frame, part: string, terminal: string): Reading | undefined {
    const terms = this.#terminals.get(terminalKey(part, terminal));
    return terms && known(sum(frame, terms));
  }

  /** A reading such as 'power', or '<device>:<reading>' in a part with several devices. */
  part(frame: Frame, part: string, name: string): Reading | undefined {
    const split = name.lastIndexOf(':');
    const key =
      split < 0 ? `${part}/${name}` : `${part}:${name.slice(0, split)}/${name.slice(split + 1)}`;
    const at = this.#positions.get(key);
    if (at === undefined) return undefined;
    return known({
      now: frame.deviceReadings[at] as number,
      mean: frame.deviceMeans[at] as number,
      rms: frame.deviceRms[at] as number,
    });
  }
}

function devicesOf(
  part: string,
  definition: PartDefinition,
  params: Record<string, ParamValue>,
): { device: string; terminals: string[] }[] {
  const { simulation, terminals } = definition;
  if (simulation.kind === 'model') {
    return [{ device: part, terminals: terminals.map((terminal) => terminal.id) }];
  }
  if (simulation.kind !== 'devices') return [];
  return simulation
    .devices({ ...defaultParams(definition), ...params })
    .map((device) => ({ device: deviceId(part, device.id), terminals: device.terminals }));
}

/**
 * Means add up exactly. RMS values of different currents do not, so with several terms the result is
 * what they would give if they were independent, and it is exact for a single term.
 */
function sum(frame: Frame, terms: CurrentTerm[]): Reading {
  if (terms.length === 0) return NOTHING;
  let now = 0;
  let mean = 0;
  let varying = 0;
  for (const { index, share } of terms) {
    const itsMean = (frame.deviceMeans[index] as number) * share;
    const itsRms = (frame.deviceRms[index] as number) * share;
    now += (frame.deviceReadings[index] as number) * share;
    mean += itsMean;
    varying += swingOf({ now: 0, mean: itsMean, rms: itsRms }) ** 2;
  }
  return { now, mean, rms: Math.sqrt(mean * mean + varying) };
}

/** A mean, with the alternating part beside it when there is a noticeable one. */
export function describeReading(reading: Reading, unit: string): string {
  const varying = swingOf(reading);
  if (varying < 0.02 * Math.abs(reading.mean) || varying < 1e-12) {
    return formatQuantity(reading.mean, unit);
  }
  const wave = `~${formatQuantity(varying, unit)}`;
  return Math.abs(reading.mean) < 0.02 * varying
    ? wave
    : `${formatQuantity(reading.mean, unit)} ${wave}`;
}
