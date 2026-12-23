import type { Catalog } from '@livebench/catalog';
import type { CircuitDocument, WireId } from '@livebench/document';
import { endpointId, wirePath } from './geometry.ts';

/** How much of each terminal's current a wire carries, in the wire's own direction. */
export interface WireShare {
  wire: WireId;
  terminals: { key: string; share: number }[];
}

/**
 * Works out which current flows in each drawn wire. The engine only knows nets, but a net is often
 * several wires that carry different currents, and seeing how a current splits is half the point.
 *
 * `share` multiplies the current into a device terminal. For a wire without a parallel path this is
 * Kirchhoff's current law and exact. Where wires form a loop the current divides by wire length, as
 * it would in real wire. Terminals tied to ground take whatever returns to ground through them.
 */
export function wireShares(document: CircuitDocument, catalog: Catalog): WireShare[] {
  const nodes = new Map<string, Node>();
  // A strip of a breadboard is one place, whichever of its holes a wire is in.
  const strips = new Map<string, string>();
  for (const part of Object.values(document.parts)) {
    for (const joined of catalog.get(part.type)?.joined ?? []) {
      for (const id of joined) strips.set(`${part.id}/${id}`, `${part.id}/${joined[0]}`);
    }
  }
  const nodeOf = (end: string): Node => {
    const id = strips.get(end) ?? end;
    let node = nodes.get(id);
    if (!node) {
      node = { id, edges: [], grounded: false };
      nodes.set(id, node);
    }
    return node;
  };
  for (const wire of Object.values(document.wires)) {
    const path = wirePath(document, catalog, wire);
    if (!path) continue;
    let length = 0;
    for (let index = 1; index < path.length; index += 1) {
      const a = path[index - 1];
      const b = path[index];
      if (a && b) length += Math.hypot(a.x - b.x, a.y - b.y);
    }
    const from = nodeOf(endpointId(wire.from));
    const to = nodeOf(endpointId(wire.to));
    // A wire of no length still needs some resistance for a loop to have one answer.
    const edge = { wire: wire.id, from, to, conductance: 1 / Math.max(length, 0.1) };
    from.edges.push(edge);
    to.edges.push(edge);
  }

  /** The terminals whose current enters the wires at each node. */
  const sources = new Map<Node, string[]>();
  for (const part of Object.values(document.parts)) {
    const definition = catalog.get(part.type);
    if (!definition || definition.board) continue;
    const { simulation } = definition;
    const earthed =
      simulation.kind === 'ground'
        ? definition.terminals.map((terminal) => terminal.id)
        : simulation.kind === 'devices'
          ? simulation.earthed
          : [];
    for (const terminal of definition.terminals) {
      const own = `${part.id}/${terminal.id}`;
      // A probe resting on the middle of a wire takes far too little current to be worth showing.
      const on = part.leads?.[terminal.id]?.on;
      for (const id of [own, ...(on && !('wire' in on) ? [endpointId(on)] : [])]) {
        const node = nodes.get(strips.get(id) ?? id);
        if (!node) continue;
        if (simulation.kind !== 'ground') sources.set(node, [...(sources.get(node) ?? []), own]);
        if (earthed.includes(terminal.id)) node.grounded = true;
      }
    }
  }

  const shares: WireShare[] = [];
  const seen = new Set<Node>();
  for (const first of nodes.values()) {
    if (seen.has(first)) continue;
    const component = [first];
    const edges = new Set<Edge>();
    seen.add(first);
    for (const node of component) {
      for (const edge of node.edges) {
        edges.add(edge);
        const other = edge.from === node ? edge.to : edge.from;
        if (seen.has(other)) continue;
        seen.add(other);
        component.push(other);
      }
    }
    shares.push(...solveComponent(component, [...edges], sources));
  }
  return shares;
}

interface Node {
  id: string;
  edges: Edge[];
  grounded: boolean;
}

interface Edge {
  wire: WireId;
  from: Node;
  to: Node;
  conductance: number;
}

/**
 * Nodal analysis of one connected group of wires. Current into a device terminal leaves the wires
 * there. Grounded nodes are held at zero; without any, the last node is, and the terminal currents
 * then sum to zero by themselves.
 */
function solveComponent(
  nodes: Node[],
  edges: Edge[],
  sources: ReadonlyMap<Node, string[]>,
): WireShare[] {
  const held = nodes.some((node) => node.grounded)
    ? (node: Node) => node.grounded
    : (node: Node) => node === nodes.at(-1);
  const free = nodes.filter((node) => !held(node));
  const index = new Map(free.map((node, position) => [node, position]));
  const size = free.length;
  const inputs = free.filter((node) => sources.has(node));

  const matrix = free.map(() => new Float64Array(size + inputs.length));
  for (const edge of edges) {
    const from = index.get(edge.from);
    const to = index.get(edge.to);
    if (from === to) continue;
    const row = (at: number | undefined) => (at === undefined ? undefined : matrix[at]);
    add(row(from), from, edge.conductance);
    add(row(to), to, edge.conductance);
    add(row(from), to, -edge.conductance);
    add(row(to), from, -edge.conductance);
  }
  inputs.forEach((node, column) => {
    add(matrix[index.get(node) as number], size + column, -1);
  });
  eliminate(matrix, size);

  const potential = (node: Node, column: number): number => {
    const at = index.get(node);
    return at === undefined ? 0 : ((matrix[at] as Float64Array)[size + column] as number);
  };
  return edges.map((edge) => ({
    wire: edge.wire,
    terminals: inputs.flatMap((node, column) => {
      const share = (potential(edge.from, column) - potential(edge.to, column)) * edge.conductance;
      const rounded = Math.round(share * 1e9) / 1e9;
      if (rounded === 0) return [];
      return (sources.get(node) ?? []).map((key) => ({ key, share: rounded }));
    }),
  }));
}

function add(row: Float64Array | undefined, column: number | undefined, value: number): void {
  if (row && column !== undefined) row[column] = (row[column] as number) + value;
}

/** Gauss-Jordan. The matrix is symmetric and positive definite, so it needs no pivoting. */
function eliminate(matrix: Float64Array[], size: number): void {
  for (let pivot = 0; pivot < size; pivot += 1) {
    const row = matrix[pivot] as Float64Array;
    const scale = 1 / (row[pivot] as number);
    for (let column = pivot; column < row.length; column += 1) {
      row[column] = (row[column] as number) * scale;
    }
    for (let other = 0; other < size; other += 1) {
      const target = matrix[other] as Float64Array;
      const factor = target[pivot] as number;
      if (other === pivot || factor === 0) continue;
      for (let column = pivot; column < row.length; column += 1) {
        target[column] = (target[column] as number) - factor * (row[column] as number);
      }
    }
  }
}
