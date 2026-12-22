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

export function defaultParams(definition: PartDefinition): Record<string, ParamValue> {
  return Object.fromEntries(definition.params.map((param) => [param.id, param.default]));
}
