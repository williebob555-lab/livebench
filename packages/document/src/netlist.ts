import {
  type Catalog,
  defaultParams,
  effectiveParams,
  faceOf,
  type PartDefinition,
} from '@livebench/catalog';
import type { Netlist, NetlistDevice } from '@livebench/protocol';
import type { CircuitDocument, Endpoint, Part, PartId, WireId } from './types.ts';

export type Problem =
  | { kind: 'no-ground'; message: string }
  | { kind: 'unknown-part'; message: string; part: PartId }
  | { kind: 'unconnected'; message: string; part: PartId; terminal: string }
  | { kind: 'shorted'; message: string; part: PartId };

export interface CompiledCircuit {
  netlist: Netlist;
  /** Number of nets, counting ground. Nets are numbered from 0 without gaps. */
  netCount: number;
  /** Net of every part terminal, by `terminalKey`. */
  terminalNets: Map<string, number>;
  wireNets: Map<WireId, number>;
  problems: Problem[];
}

export const terminalKey = (part: PartId, terminal: string): string => `${part}/${terminal}`;

/** The engine's name for one device of a part that consists of several. */
export const deviceId = (part: PartId, device: string): string => `${part}:${device}`;

const endpointKey = (end: Endpoint): string =>
  'junction' in end ? `junction:${end.junction}` : terminalKey(end.part, end.terminal);

/** Reduces the drawing to what the engine needs: devices joined by numbered nets. */
export function compileNetlist(document: CircuitDocument, catalog: Catalog): CompiledCircuit {
  const nets = new DisjointSet();
  const problems: Problem[] = [];
  const wired = new Set<string>();

  for (const wire of Object.values(document.wires)) {
    const from = endpointKey(wire.from);
    const to = endpointKey(wire.to);
    nets.join(from, to);
    wired.add(from).add(to);
  }

  for (const part of Object.values(document.parts)) {
    for (const [first, ...rest] of catalog.get(part.type)?.joined ?? []) {
      if (first === undefined) continue;
      for (const id of rest) nets.join(terminalKey(part.id, first), terminalKey(part.id, id));
    }
  }

  const GROUND = 'ground';
  const parts = Object.values(document.parts);
  for (const part of parts) {
    const definition = catalog.get(part.type);
    const face = definition && faceOf(definition, part.model);
    for (const [terminal, { on }] of Object.entries(part.leads ?? {})) {
      const target = on && ('wire' in on ? document.wires[on.wire]?.from : on);
      // A simpler model lacks some sockets. Their cables come back with a better one.
      if (!target || !face?.sockets[terminal]) continue;
      const key = terminalKey(part.id, terminal);
      const touched = endpointKey(target);
      nets.join(key, touched);
      wired.add(key).add(touched);
    }
  }
  let grounded = false;
  for (const part of parts) {
    for (const terminal of earthedTerminals(catalog.get(part.type))) {
      const key = terminalKey(part.id, terminal);
      nets.join(GROUND, key);
      // An instrument's earth only helps once something is connected to it.
      grounded ||= wired.has(key) || catalog.get(part.type)?.simulation.kind === 'ground';
    }
  }

  const numbers = new Map<string, number>([[nets.find(GROUND), 0]]);
  const numberOf = (key: string): number => {
    const root = nets.find(key);
    const number = numbers.get(root) ?? numbers.size;
    numbers.set(root, number);
    return number;
  };

  const terminalNets = new Map<string, number>();
  const devices: NetlistDevice[] = [];
  const boards: Part[] = [];
  for (const part of parts) {
    const definition = catalog.get(part.type);
    if (!definition) {
      problems.push({
        kind: 'unknown-part',
        part: part.id,
        message: `${part.name} is a part this version does not know, so it is left out.`,
      });
      continue;
    }
    if (definition.board) {
      boards.push(part);
      continue;
    }
    const partNets = definition.terminals.map((terminal) => {
      const key = terminalKey(part.id, terminal.id);
      if (!wired.has(key) && !terminal.optional && !definition.face) {
        problems.push({
          kind: 'unconnected',
          part: part.id,
          terminal: terminal.id,
          message: `${part.name}: ${terminal.label} is not connected.`,
        });
      }
      const net = numberOf(key);
      terminalNets.set(key, net);
      return net;
    });
    const [first, second] = partNets;
    if (definition.isSupply && first === second) {
      // Before anything else, because nothing in the circuit works until it is gone.
      problems.unshift({
        kind: 'shorted',
        part: part.id,
        message: `${part.name} is shorted: wires connect its two ends directly.`,
      });
    }
    const { simulation } = definition;
    if (simulation.kind === 'devices') {
      // Parts from older files may lack parameters that were added since.
      for (const device of simulation.devices(effectiveParams(definition, part))) {
        devices.push({
          id: deviceId(part.id, device.id),
          model: device.model,
          preset: null,
          nets: device.terminals.map((terminal) => numberOf(terminalKey(part.id, terminal))),
          params: device.params,
        });
      }
    }
    if (simulation.kind === 'model') {
      devices.push({
        id: part.id,
        model: simulation.model,
        preset: part.preset ?? null,
        nets: partNets,
        params: engineParams(part, definition),
        sound: simulation.sound?.({ ...defaultParams(definition), ...part.params }),
      });
    }
  }

  // Most holes are empty. Only those that lead somewhere have a voltage.
  for (const board of boards) {
    for (const { id } of catalog.get(board.type)?.terminals ?? []) {
      const key = terminalKey(board.id, id);
      const net = numbers.get(nets.find(key));
      if (net !== undefined) terminalNets.set(key, net);
    }
  }

  // What an instrument tests with a current of its own needs no ground, nor does the rest of its
  // circuit.
  const measured = new Set(
    boards.flatMap((board) => {
      const definition = catalog.get(board.type);
      if (!definition?.board?.needsNoGround) return [];
      return definition.terminals.flatMap(
        ({ id }) => terminalNets.get(terminalKey(board.id, id)) ?? [],
      );
    }),
  );
  for (const part of parts) {
    const definition = catalog.get(part.type);
    if (definition?.simulation.kind !== 'devices') continue;
    if (!definition.simulation.testsParts?.(effectiveParams(definition, part))) continue;
    for (const { id } of definition.terminals) {
      const net = terminalNets.get(terminalKey(part.id, id));
      if (net !== undefined) measured.add(net);
    }
  }
  spread(measured, devices);
  if (!grounded && devices.some((device) => !device.nets.some((net) => measured.has(net)))) {
    problems.unshift({
      kind: 'no-ground',
      message: 'Add a ground. Every voltage is measured from it.',
    });
  }

  const wireNets = new Map(
    Object.values(document.wires).map((wire) => [wire.id, numberOf(endpointKey(wire.from))]),
  );
  // As the engine counts them. Nets that no device is on, such as a wire between two empty holes,
  // are not simulated.
  const netCount = devices.reduce(
    (count, { nets }) => Math.max(count, ...nets.map((n) => n + 1)),
    0,
  );
  return { netlist: { devices }, netCount, terminalNets, wireNets, problems };
}

/** Adds every net that can be reached through devices from the nets in the set. */
export function spread(reached: Set<number>, devices: NetlistDevice[], barrier?: number): void {
  for (let size = -1; size !== reached.size; ) {
    size = reached.size;
    for (const { nets } of devices) {
      if (!nets.some((net) => net !== barrier && reached.has(net))) continue;
      for (const net of nets) reached.add(net);
    }
  }
}

function earthedTerminals(definition: PartDefinition | undefined): string[] {
  if (definition?.simulation.kind === 'devices') return definition.simulation.earthed;
  if (definition?.simulation.kind !== 'ground') return [];
  return definition.terminals.map((terminal) => terminal.id);
}

/**
 * Leaves out session parameters, such as the file a player reads, and those that a part had in an
 * older version. The engine refuses what it does not know.
 */
function engineParams(part: Part, { params }: PartDefinition): Part['params'] {
  const known = new Set(params.filter((param) => !param.session).map((param) => param.id));
  return Object.fromEntries(Object.entries(part.params).filter(([id]) => known.has(id)));
}

class DisjointSet {
  readonly #parents = new Map<string, string>();

  find(key: string): string {
    let root = key;
    for (let next = this.#parents.get(root); next !== undefined; next = this.#parents.get(root)) {
      root = next;
    }
    for (let at = key; at !== root; ) {
      const next = this.#parents.get(at) as string;
      this.#parents.set(at, root);
      at = next;
    }
    return root;
  }

  join(a: string, b: string): void {
    const rootA = this.find(a);
    const rootB = this.find(b);
    if (rootA !== rootB) this.#parents.set(rootB, rootA);
  }
}
