import type { BenchContext, Setting } from '@livebench/module';
import { Observable } from '@livebench/ui';
import { calculate, type LineResult } from './calculate.ts';
import { copyText, plainText } from './format.ts';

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

/** The one page of notes and calculations. It stays the same for every circuit. */
export class Notepad {
  readonly #context: BenchContext;
  /** The line with the text cursor. */
  readonly line = new Observable(0);
  /** The line whose result was copied a moment ago. */
  readonly copied = new Observable<number | null>(null);
  readonly page;
  #results: { page: string; lines: LineResult[] } | null = null;
  #timer = 0;

  constructor(context: BenchContext) {
    this.#context = context;
    this.page = context.settings.watch(pageSetting);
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
    if (this.#results?.page !== page) this.#results = { page, lines: calculate(page) };
    return this.#results.lines;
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

const notepads = new WeakMap<BenchContext, Notepad>();

export function notepadFor(context: BenchContext): Notepad {
  let notepad = notepads.get(context);
  if (!notepad) {
    notepad = new Notepad(context);
    notepads.set(context, notepad);
  }
  return notepad;
}
