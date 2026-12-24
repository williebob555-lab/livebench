import {
  applyPatches,
  enablePatches,
  freeze,
  type Patch,
  produce,
  produceWithPatches,
} from 'immer';
import { settleLinks } from './links.ts';
import type { CircuitDocument } from './types.ts';

enablePatches();

export type Recipe = (draft: CircuitDocument) => void;

/** The edit, and what follows from it for settings that are linked to others. */
const complete =
  (before: CircuitDocument, recipe: Recipe) =>
  (draft: CircuitDocument): void => {
    recipe(draft);
    settleLinks(draft, before);
  };

/** What the document would look like after an edit, for showing it before it is made. */
export const previewEdit = (document: CircuitDocument, recipe: Recipe): CircuitDocument =>
  produce(document, complete(document, recipe));

interface HistoryEntry {
  label: string;
  redo: Patch[];
  undo: Patch[];
}

export interface HistoryState {
  /** Label of the edit that undo would reverse, for example 'Move R1'. */
  undo: string | null;
  redo: string | null;
}

/** An edit in progress, such as a drag or a knob turn. It becomes one undo step. */
export interface Gesture {
  /** Replaces what the gesture has done so far with the result of this recipe. */
  update(recipe: Recipe): void;
  commit(): void;
  cancel(): void;
}

const MAX_HISTORY = 500;

/** Holds one open circuit. Every change to a circuit goes through here. */
export class DocumentStore {
  #current: CircuitDocument;
  #saved: CircuitDocument;
  #past: HistoryEntry[] = [];
  #future: HistoryEntry[] = [];
  #history: HistoryState = { undo: null, redo: null };
  #gesture: Gesture | null = null;
  readonly #listeners = new Set<() => void>();

  constructor(document: CircuitDocument, options: { saved?: boolean } = {}) {
    this.#current = freeze(document, true);
    // A document that has never been saved differs from any saved state.
    this.#saved = options.saved === false ? ({} as CircuitDocument) : this.#current;
  }

  /** Immutable. A new object after every change, so it can be compared by identity. */
  readonly get = (): CircuitDocument => this.#current;

  readonly history = (): HistoryState => this.#history;

  readonly isModified = (): boolean => this.#current !== this.#saved;

  readonly subscribe = (listener: () => void): (() => void) => {
    this.#listeners.add(listener);
    return () => this.#listeners.delete(listener);
  };

  edit(label: string, recipe: Recipe): void {
    this.#gesture?.commit();
    const [next, redo, undo] = produceWithPatches(this.#current, complete(this.#current, recipe));
    if (redo.length === 0) return;
    this.#push({ label, redo, undo });
    this.#set(next);
  }

  /**
   * Puts a circuit that was just opened in order, without a step to undo and without counting it as
   * changed. For what looks different but connects the same. Does nothing after the first edit.
   */
  prepare(recipe: Recipe): void {
    if (this.#past.length > 0 || this.#future.length > 0 || this.#gesture) return;
    const next = freeze(previewEdit(this.#current, recipe), true);
    if (next === this.#current) return;
    if (!this.isModified()) this.#saved = next;
    this.#set(next);
  }

  gesture(label: string): Gesture {
    this.#gesture?.commit();
    const base = this.#current;
    let entry: HistoryEntry | null = null;
    const finish = () => {
      if (this.#gesture !== gesture) return false;
      this.#gesture = null;
      return true;
    };
    const gesture: Gesture = {
      update: (recipe) => {
        if (this.#gesture !== gesture) return;
        const [next, redo, undo] = produceWithPatches(base, complete(base, recipe));
        entry = redo.length > 0 ? { label, redo, undo } : null;
        this.#set(entry ? next : base);
      },
      commit: () => {
        if (!finish() || !entry) return;
        this.#push(entry);
        this.#emit();
      },
      cancel: () => {
        if (finish()) this.#set(base);
      },
    };
    this.#gesture = gesture;
    return gesture;
  }

  undo(): void {
    this.#gesture?.commit();
    const entry = this.#past.pop();
    if (!entry) return;
    this.#future.push(entry);
    this.#set(applyPatches(this.#current, entry.undo));
  }

  redo(): void {
    this.#gesture?.commit();
    const entry = this.#future.pop();
    if (!entry) return;
    this.#past.push(entry);
    this.#set(applyPatches(this.#current, entry.redo));
  }

  /**
   * Call with the document that was written, which may be older than the current one. The title is
   * the name of the file. It is not an edit, so it cannot be undone.
   */
  markSaved(document: CircuitDocument, title = document.title): void {
    const titled = (one: CircuitDocument) => (one.title === title ? one : { ...one, title });
    const isCurrent = this.#current === document;
    this.#saved = freeze(titled(document), true);
    this.#current = isCurrent ? this.#saved : freeze(titled(this.#current), true);
    this.#emit();
  }

  #push(entry: HistoryEntry): void {
    this.#past.push(entry);
    if (this.#past.length > MAX_HISTORY) this.#past.shift();
    this.#future = [];
  }

  #set(next: CircuitDocument): void {
    this.#current = next;
    this.#emit();
  }

  #emit(): void {
    this.#history = {
      undo: this.#past.at(-1)?.label ?? null,
      redo: this.#future.at(-1)?.label ?? null,
    };
    for (const listener of [...this.#listeners]) listener();
  }
}
