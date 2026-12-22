import { catalog, type ParamValue, type PartDefinition } from '@livebench/catalog';
import {
  addPart,
  type CircuitDocument,
  type DocumentStore,
  type Gesture,
  type Part,
} from '@livebench/document';
import { type LiveCircuit, useBench } from '@livebench/module';
import type { Frame } from '@livebench/protocol';
import { useObservable } from '@livebench/ui';
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';

type Changes = Record<string, ParamValue>;

export interface Instrument {
  part: Part;
  /** All instruments of this type on the bench. */
  all: Part[];
  choose(partId: string): void;
  /** One undo step. */
  set(label: string, changes: Changes): void;
  /**
   * For knobs. `next` gets the part as it is and returns what changes. Turns that follow each
   * other quickly become one undo step.
   */
  turn(label: string, next: (part: Part) => Changes): void;
}

/** The instrument that a panel operates: the last one of its type that was selected. */
export function useInstrument(definition: PartDefinition): Instrument | null {
  const { circuit, selection } = useBench();
  const store = useObservable(circuit);
  const document = useDocument(store);
  const selected = useObservable(selection);
  const [chosen, setChosen] = useState<string | null>(null);

  const all = useMemo(
    () =>
      Object.values(document?.parts ?? {})
        .filter((part) => part.type === definition.type)
        .sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true })),
    [document, definition],
  );
  const latest = all.findLast((part) => selected.has(part.id))?.id;
  useEffect(() => {
    if (latest) setChosen(latest);
  }, [latest]);

  const part = all.find(({ id }) => id === chosen) ?? all[0];
  const id = part?.id;
  const edits = useMemo(() => (store && id ? new PartEdits(store, id) : null), [store, id]);
  useEffect(() => () => edits?.finish(), [edits]);

  if (!part || !edits) return null;
  return { part, all, choose: setChosen, set: edits.set, turn: edits.turn };
}

/** Puts an instrument on a free spot of the bench. */
export function useAddInstrument(definition: PartDefinition): (() => void) | null {
  const { circuit } = useBench();
  const store = useObservable(circuit);
  if (!store) return null;
  return () =>
    store.edit(`Add ${definition.name}`, (draft) => {
      addPart(draft, definition, freeSpot(draft, definition));
    });
}

function freeSpot(document: CircuitDocument, { symbol: { bounds } }: PartDefinition) {
  const parts = Object.values(document.parts);
  if (parts.length === 0) return { x: 0, y: 0 };
  // Rotated parts can reach as far as their longest side in any direction.
  const left = Math.min(
    ...parts.map(({ at, type }) => {
      const box = catalog.get(type)?.symbol.bounds;
      return at.x - (box ? Math.max(-box.x, -box.y, box.x + box.width, box.y + box.height) : 0);
    }),
  );
  const top = Math.min(...parts.map(({ at }) => at.y));
  return { x: Math.floor(left - 3 - (bounds.x + bounds.width)), y: top };
}

/** Longer than between two clicks of a mouse wheel in one movement. */
const SAME_TURN_MS = 500;

class PartEdits {
  readonly #store: DocumentStore;
  readonly #partId: string;
  #open: { label: string; gesture: Gesture; changes: Changes; timer: number } | null = null;

  constructor(store: DocumentStore, partId: string) {
    this.#store = store;
    this.#partId = partId;
  }

  readonly set = (label: string, changes: Changes): void => {
    this.finish();
    this.#store.edit(this.#named(label), (draft) => {
      const part = draft.parts[this.#partId];
      if (part) Object.assign(part.params, changes);
    });
  };

  readonly turn = (label: string, next: (part: Part) => Changes): void => {
    const part = this.#store.get().parts[this.#partId];
    if (!part) return;
    if (this.#open?.label !== label) {
      this.finish();
      const gesture = this.#store.gesture(this.#named(label));
      this.#open = { label, gesture, changes: {}, timer: 0 };
    }
    const open = this.#open;
    if (!open) return;
    const changes = { ...open.changes, ...next(part) };
    open.changes = changes;
    open.gesture.update((draft) => {
      const target = draft.parts[this.#partId];
      if (target) Object.assign(target.params, changes);
    });
    clearTimeout(open.timer);
    open.timer = window.setTimeout(() => this.finish(), SAME_TURN_MS);
  };

  finish(): void {
    if (!this.#open) return;
    clearTimeout(this.#open.timer);
    this.#open.gesture.commit();
    this.#open = null;
  }

  #named(label: string): string {
    return `${label} of ${this.#store.get().parts[this.#partId]?.name ?? 'instrument'}`;
  }
}

const nothing = () => () => {};

function useDocument(store: DocumentStore | null): CircuitDocument | null {
  return useSyncExternalStore(store?.subscribe ?? nothing, () => store?.get() ?? null);
}

/** Runs `draw` for every new frame, outside React. */
export function useFrames(draw: (frame: Frame | null, live: LiveCircuit | null) => void): void {
  const { core, live } = useBench();
  const latest = useRef(draw);
  latest.current = draw;
  useEffect(() => {
    const run = () => latest.current(core.frame.get(), live.get());
    run();
    return core.frame.subscribe(run);
  }, [core, live]);
}

/** A value from the newest frame for React, read a few times a second so that people can too. */
export function useReading<T>(read: (frame: Frame | null) => T, perSecond = 8): T {
  const [value, setValue] = useState<T>(() => read(null));
  const due = useRef(0);
  const pending = useRef(0);
  const latest = useRef(read);
  latest.current = read;
  const { core } = useBench();

  const refresh = useCallback(() => {
    due.current = performance.now() + 1000 / perSecond;
    setValue(() => latest.current(core.frame.get()));
  }, [core, perSecond]);
  useFrames(() => {
    clearTimeout(pending.current);
    const wait = due.current - performance.now();
    if (wait <= 0) refresh();
    // The last frame before a pause must still be shown.
    else pending.current = window.setTimeout(refresh, wait);
  });
  useEffect(() => () => clearTimeout(pending.current), []);
  return value;
}
