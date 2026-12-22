import type { ParamValue, PartDefinition, TerminalDefinition } from './types.ts';

export class Catalog {
  readonly #parts = new Map<string, PartDefinition>();

  constructor(definitions: Iterable<PartDefinition>) {
    for (const definition of definitions) {
      if (this.#parts.has(definition.type)) {
        throw new Error(`Part type '${definition.type}' is defined twice`);
      }
      this.#parts.set(definition.type, definition);
    }
  }

  get(type: string): PartDefinition | undefined {
    return this.#parts.get(type);
  }

  all(): PartDefinition[] {
    return [...this.#parts.values()];
  }

  terminal(type: string, id: string): TerminalDefinition | undefined {
    return this.get(type)?.terminals.find((terminal) => terminal.id === id);
  }
}

/** What a new part stores. The engine fills in advanced values of its own models by itself. */
export function defaultParams({ params, simulation }: PartDefinition): Record<string, ParamValue> {
  const stored = params.filter((param) => simulation.kind !== 'model' || !param.advanced);
  return Object.fromEntries(stored.map((param) => [param.id, param.default]));
}

/** Every value a part works with: its own, then those of the real part it is, then the defaults. */
export function effectiveParams(
  definition: PartDefinition,
  { params, preset }: { params: Record<string, ParamValue>; preset?: string },
): Record<string, ParamValue> {
  return {
    ...Object.fromEntries(definition.params.map((param) => [param.id, param.default])),
    ...definition.presets?.find((candidate) => candidate.id === preset)?.params,
    ...params,
  };
}
