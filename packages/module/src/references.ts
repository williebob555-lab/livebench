import { Observable } from '@livebench/ui';

/**
 * A value of a part that can be used by its name. A setting changes only when somebody edits the
 * circuit. What is measured belongs to the moment that the bench shows, and is the average there.
 */
export interface PartValue {
  /** 'R1.R' or 'LED1.V'. */
  name: string;
  /** What it is, for example 'Voltage across'. */
  label: string;
  kind: 'setting' | 'measured';
  /** In SI base units, and rounded as the inspector shows it if it is measured. */
  value: number;
  unit: string;
}

/** Whoever knows the parts. The bench is the only one. */
export interface ReferenceSource {
  /** The value, or why there is none. Null if the name is not about a part at all. */
  read(name: string): PartValue | { problem: string } | null;
  /** All that can be used of the part with this name. Empty if there is no such part. */
  valuesOf(part: string): PartValue[];
}

/** Values of parts by name, and the way from a reading on the bench into the notepad. */
export class References implements ReferenceSource {
  source: ReferenceSource | null = null;
  /** Counts up whenever one of the values that were read last is another one now. */
  readonly version = new Observable(0);
  /** Writes a name where the text cursor is. Set by the notepad. */
  taker: ((name: string) => void) | null = null;

  read(name: string) {
    return this.source?.read(name) ?? null;
  }

  valuesOf(part: string): PartValue[] {
    return this.source?.valuesOf(part) ?? [];
  }

  insert(name: string): void {
    this.taker?.(name);
  }
}
