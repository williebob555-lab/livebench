import { METER_TEST_VOLTAGE } from '@livebench/catalog';
import { deviceId, spread, terminalKey } from '@livebench/document';
import type { LiveCircuit } from '@livebench/module';
import type { ScopeRequest, ScopeScreen, TapSource } from '@livebench/protocol';
import { formatQuantity } from '@livebench/ui';
import { averagesRequest } from '../shared/averages.ts';

// The meter sends a small current of its own through whatever is between its leads, and divides
// voltage by current. A circuit that is powered adds its own current, so a real meter then shows a
// number that means nothing. This one shows the same number, but says so.

/** Up to this, the meter calls two points connected. */
export const CONNECTED_OHMS = 30;

/** Engine models that can power a circuit. Their first two terminals are the output. */
const SOURCES = new Set([
  'battery',
  'voltage_source',
  'current_source',
  'bench_supply',
  'function_generator',
  'audio_input',
  'logic_toggle',
  'logic_clock',
]);
/** A source that delivers less, in watts, only makes up for leaks. */
const LEAST_POWER = 1e-6;
/** Smaller changes, in volts, are no signal. */
const LEAST_SIGNAL = 0.01;

/** A source with a path to the leads of the meter. */
export interface Source {
  device: string;
  positive: number;
  negative: number;
}

export function sourcesNear(partId: string, live: LiveCircuit | null): Source[] {
  if (!live) return [];
  const { netlist, terminalNets } = live.compiled;
  const near = new Set<number>();
  for (const terminal of ['volts', 'common']) {
    const net = terminalNets.get(terminalKey(partId, terminal));
    if (net !== undefined) near.add(net);
  }
  const own = deviceId(partId, '');
  const others = netlist.devices.filter(({ id }) => !id.startsWith(own));
  // Circuits that only share their ground do not disturb each other.
  spread(near, others, 0);
  return others.flatMap(({ id, model, nets: [positive, negative] }) =>
    SOURCES.has(model) &&
    positive !== undefined &&
    negative !== undefined &&
    [positive, negative].some((net) => net !== 0 && near.has(net))
      ? [{ device: id, positive, negative }]
      : [],
  );
}

/** Voltage between the leads, current of the test, then voltage and current of every source. */
export function ohmsRequest(partId: string, sources: Source[], window: number): ScopeRequest {
  const inputs: TapSource[] = [
    { kind: 'state', device: deviceId(partId, 'volts'), state: 'measured' },
    { kind: 'current', device: deviceId(partId, 'test'), terminal: 0 },
    ...sources.flatMap(({ device, positive, negative }): TapSource[] => [
      { kind: 'voltage', positive, negative },
      { kind: 'current', device, terminal: 0 },
    ]),
  ];
  // Current into a terminal counts as positive, but a source gives it out of the first.
  return averagesRequest(
    inputs,
    inputs.map(({ kind }) => (kind === 'current' ? -1 : 1)),
    window,
  );
}

export interface OhmsReading {
  /** Infinite if there is no connection, NaN before the first answer. */
  ohms: number;
  /** Why the number cannot be trusted, if so. */
  powered: { by: string | null; volts: number } | null;
}

export function readOhms(screen: ScopeScreen | null, sources: Source[]): OhmsReading {
  const [volts, test, ...rest] = screen?.measurements ?? [];
  if (!volts || !test) return { ohms: Number.NaN, powered: null };
  // Beyond the voltage of the test, another source even pushes its current back.
  const ohms = test.mean > 0 ? volts.mean / test.mean : Number.POSITIVE_INFINITY;
  const source = sources.find((_, index) => {
    const [v, i] = [rest[2 * index], rest[2 * index + 1]];
    if (!v || !i) return false;
    return (
      v.mean * i.mean > LEAST_POWER || (v.acRms > LEAST_SIGNAL && i.acRms * v.acRms > LEAST_POWER)
    );
  });
  // The leads alone cannot be at more than the test voltage, nor below zero.
  const foreign = volts.max > 1.01 * METER_TEST_VOLTAGE || volts.min < -1e-3;
  if (!source && !foreign) return { ohms, powered: null };
  return { ohms, powered: { by: source?.device.split(':')[0] ?? null, volts: volts.mean } };
}

export const isConnected = ({ ohms, powered }: OhmsReading): boolean =>
  !powered && ohms <= CONNECTED_OHMS;

/** What the reading means, for a warning or an explanation. */
export function explainOhms(
  { ohms, powered }: OhmsReading,
  nameOf: (partId: string) => string | undefined,
  maxOhms: number,
): string {
  if (powered) {
    const name = powered.by && nameOf(powered.by);
    return name
      ? `The circuit is powered by ${name}, so this reading is wrong. Only the current of the meter itself may flow through the part. Switch ${name} off or disconnect it, then measure again.`
      : `There is already ${formatQuantity(powered.volts, 'V')} between the leads, so this reading is wrong. A charged capacitor can do that too. Switch the power off, let the circuit discharge, then measure again.`;
  }
  if (Number.isNaN(ohms)) return 'No reading yet. The meter needs time to run.';
  if (ohms > maxOhms)
    return 'OL: no connection between V and COM, or more ohms than the meter can show.';
  if (ohms <= CONNECTED_OHMS)
    return 'V and COM are connected, by a wire or something close to one.';
  return `${formatQuantity(ohms, 'Ω')} between V and COM. In a circuit this counts every path between them, so for the value of one part, lift one of its legs.`;
}
