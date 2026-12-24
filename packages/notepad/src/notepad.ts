import {
  copyText,
  hasRoomForValue,
  placeName,
  plainText,
  quantityOf,
  referencesIn,
} from '@livebench/formula';
import type { BenchContext, PartValue, ReferencePlace, Setting } from '@livebench/module';
import { Observable } from '@livebench/ui';
import { calculate, type LineResult, type PartValues } from './calculate.ts';

export const NOTEPAD_PANEL = 'notepad';

const pageSetting: Setting<string> = {
  key: 'notepad.page',
  default: `Low-pass filter
cut-off: 1/(2π R C)
R = 10k
C = 100n

Current through a resistor
9V = I * 470Ω

Two in parallel
10k || 4k7
`,
  accepts: (value): value is string => typeof value === 'string',
};

/** The text field on the screen. It types as the user would, so that undo in it takes this back. */
export interface PageField {
  type(from: number, to: number, text: string): void;
}

/** The one page of notes and calculations. It stays the same for every circuit. */
export class Notepad {
  readonly #context: BenchContext;
  /** The line with the text cursor. */
  readonly line = new Observable(0);
  /** The line whose result was copied a moment ago. */
  readonly copied = new Observable<number | null>(null);
  readonly page;
  /** Counts up when a value of a part that the page uses is another one now. */
  readonly partsVersion;
  field: PageField | null = null;
  /** Where the text cursor is, or was when the notepad was closed. Null before its first use. */
  cursor: number | null = null;
  /** While the text at the cursor waits for a value, a click on one of a part puts it there. */
  readonly #place: ReferencePlace = {
    label: 'the notepad',
    insert: (name) => this.insert(name),
  };
  #results: { page: string; version: number; lines: LineResult[] } | null = null;
  #timer = 0;

  constructor(context: BenchContext) {
    this.#context = context;
    this.page = context.settings.watch(pageSetting);
    this.partsVersion = context.references.version;
  }

  write(page: string): void {
    this.copied.set(null);
    this.#context.settings.set(pageSetting, page);
  }

  /** A value that was copied from a page, for the next click in the notepad. */
  incoming(): string | null {
    const { copied, from } = this.#context.valueInHand;
    return from === 'page' ? copied.get() : null;
  }

  stopWaiting(): void {
    if (this.incoming() !== null) this.#context.valueInHand.copied.set(null);
  }

  get results(): LineResult[] {
    const page = this.page.get();
    const version = this.partsVersion.get();
    if (this.#results?.page !== page || this.#results.version !== version) {
      this.#results = { page, version, lines: calculate(page, this.#parts) };
    }
    return this.#results.lines;
  }

  readonly #parts: PartValues = {
    read: (name) => {
      const found = this.#context.references.read(name);
      return found && 'value' in found ? { quantity: quantityOf(found.value, found.unit) } : found;
    },
  };

  /** What a line takes from measurements on the bench, so that its result moves with them. */
  measuredIn(line: string): PartValue[] {
    const names = new Set(referencesIn(line).map(({ name }) => name));
    return [...names].flatMap((name) => {
      const found = this.#context.references.read(name);
      return found && 'value' in found && found.kind === 'measured' ? [found] : [];
    });
  }

  /** Offers the place of the text cursor to the values of parts, if one can go there. */
  offerPlace(from: number, to: number): void {
    const page = this.page.get();
    const start = page.lastIndexOf('\n', from - 1) + 1;
    const end = page.indexOf('\n', to);
    const rest = page.slice(to, end < 0 ? page.length : end);
    if (from === to && hasRoomForValue(page.slice(start, from), rest)) {
      this.#context.references.place.set(this.#place);
    } else this.leavePlace();
  }

  /** The user has turned to something else. */
  leavePlace(): void {
    const { place } = this.#context.references;
    if (place.get() === this.#place) place.set(null);
  }

  isPlace(place: ReferencePlace | null): boolean {
    return place === this.#place;
  }

  /** Whether the line with the text cursor has nothing in it yet. */
  get isOnEmptyLine(): boolean {
    return !this.page.get().split('\n')[this.line.get()]?.trim();
  }

  /** Writes the numbers of this moment in place of what is measured in a line. */
  holdMeasured(index: number): void {
    const lines = this.page.get().split('\n');
    const line = lines[index] ?? '';
    const start = lines.slice(0, index).reduce((length, { length: more }) => length + more + 1, 0);
    this.#replace(start, start + line.length, withNumbersFor(line, this.measuredIn(line)));
  }

  /** Puts the name of a value where the text cursor is, and opens the notepad for that. */
  insert(name: string): void {
    this.stopWaiting();
    const page = this.page.get();
    const at = Math.min(this.cursor ?? page.length, page.length);
    const before = page.slice(0, at);
    // Without a place chosen, it goes on a line of its own.
    const isLoose = this.cursor === null && /[^\n]$/.test(before);
    const { over, text } = isLoose ? { over: 0, text: `\n${name}` } : placeName(before, name);
    this.#replace(at - over, at, text);
    if (!this.field) this.#context.runCommand(`panel.${NOTEPAD_PANEL}`);
  }

  #replace(from: number, to: number, text: string): void {
    if (this.field) {
      this.field.type(from, to, text);
      return;
    }
    const page = this.page.get();
    this.write(page.slice(0, from) + text + page.slice(to));
    this.cursor = from + text.length;
  }

  async copy(line: number): Promise<void> {
    const result = this.results[line];
    if (result?.kind !== 'value' && result?.kind !== 'formula') return;
    const isValue = result.kind === 'value';
    const text = isValue ? copyText(result.quantity) : plainText(result.text);
    // The next click on a part's label puts it there. That click can come before the clipboard is
    // written.
    if (isValue) this.#context.valueInHand.copy(text, 'notepad');
    else this.#context.valueInHand.copied.set(null);
    await navigator.clipboard.writeText(text);
    this.copied.set(line);
    window.clearTimeout(this.#timer);
    this.#timer = window.setTimeout(() => this.copied.set(null), 1500);
  }
}

/** 'LED1.V' becomes '2.01 V', in parentheses where something else belongs to it. */
export function withNumbersFor(line: string, values: PartValue[]): string {
  let text = line;
  for (const { name, from, to } of referencesIn(line).reverse()) {
    const found = values.find((value) => value.name === name);
    if (!found) continue;
    const number = copyText(quantityOf(found.value, found.unit));
    const isAlone =
      /(^|[=:+\-−(])\s*$/.test(line.slice(0, from)) && /^\s*($|[=+\-−)])/.test(line.slice(to));
    text = text.slice(0, from) + (isAlone ? number : `(${number})`) + text.slice(to);
  }
  return text;
}

const notepads = new WeakMap<BenchContext, Notepad>();

export function notepadFor(context: BenchContext): Notepad {
  let notepad = notepads.get(context);
  if (!notepad) {
    notepad = new Notepad(context);
    notepads.set(context, notepad);
  }
  return notepad;
}
