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
}

/** Text that is being written and can use the values of parts. */
export interface ReferencePlace {
  /** What it is, for 'Click a value to use it in the notepad'. */
  label: string;
  /** Writes the name of a value where the text cursor is. */
  insert(name: string): void;
}

/** Values of parts by name, and the way from a reading on the bench into the notepad. */
export class References implements ReferenceSource {
  source: ReferenceSource | null = null;
  /** Counts up whenever one of the values that were read last is another one now. */
  readonly version = new Observable(0);
  /** What waits for a value now. While there is something, the parts offer theirs to be picked. */
  readonly place = new Observable<ReferencePlace | null>(null);
  /** Writes a name into the notepad, and opens it for that. Set by the notepad. */
  notepad: ((name: string) => void) | null = null;

  read(name: string) {
    return this.source?.read(name) ?? null;
  }

  /** Uses a value where one is waited for, or else in the notepad. */
  pick(name: string): void {
    const place = this.place.get();
    if (place) place.insert(name);
    else this.notepad?.(name);
  }
}
