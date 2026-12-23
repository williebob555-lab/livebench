import { catalog, componentTester, testerTerminals } from '@livebench/catalog';
import { type CircuitDocument, compileNetlist, terminalKey } from '@livebench/document';
import type { BenchContext, LivePicture } from '@livebench/module';
import type { TesterFinding, TesterRequest } from '@livebench/protocol';
import { Observable } from '@livebench/ui';
import { type Lcd, PICTURE, paintLcd } from './lcd.ts';
import { resultScreen, testingScreen } from './screens.ts';

/** The real one switches itself off to save its battery. In milliseconds. */
const STAYS_ON = 28_000;

/** One tester on the bench. It works in the user's time, also while the circuit stands still. */
export class Tester implements LivePicture {
  readonly canvas = document.createElement('canvas');
  /** What it found last, also after its display has gone dark. */
  readonly finding = new Observable<TesterFinding | null>(null);
  /** The contacts, from 1 to 3, that had something plugged in at that time. */
  used: readonly number[] = [];
  readonly isTesting = new Observable(false);
  readonly #context: BenchContext;
  readonly #partId: string;
  readonly #listeners = new Set<() => void>();
  #offTimer = 0;

  constructor(context: BenchContext, partId: string) {
    this.#context = context;
    this.#partId = partId;
    this.canvas.width = PICTURE.width;
    this.canvas.height = PICTURE.height;
    this.#show(null);
  }

  readonly subscribe = (listener: () => void): (() => void) => {
    this.#listeners.add(listener);
    return () => this.#listeners.delete(listener);
  };

  async press(): Promise<void> {
    const circuit = this.#context.circuit.get()?.get();
    if (this.isTesting.get() || !circuit) return;
    window.clearTimeout(this.#offTimer);
    this.isTesting.set(true);
    this.finding.set(null);
    this.used = usedContacts(circuit, this.#partId);
    this.#show(testingScreen());
    const began = performance.now();
    try {
      const { seconds, finding } = await this.#context.core.request(
        'tester.run',
        requestFor(circuit, this.#partId),
      );
      const left = 1000 * seconds - (performance.now() - began);
      await new Promise((resolve) => window.setTimeout(resolve, Math.max(0, left)));
      this.finding.set(finding);
      this.#show(resultScreen(finding));
      this.#offTimer = window.setTimeout(() => this.#show(null), STAYS_ON);
    } catch (error) {
      console.error('The component tester could not finish', error);
      this.#show(null);
    } finally {
      this.isTesting.set(false);
    }
  }

  #show(lcd: Lcd | null): void {
    const pen = this.canvas.getContext('2d');
    if (pen) paintLcd(pen, lcd);
    for (const listener of this.#listeners) listener();
  }
}

/** Everything on the bench, and where the tester's contacts are in it. */
export function requestFor(circuit: CircuitDocument, partId: string): TesterRequest {
  const { netlist, terminalNets } = compileNetlist(circuit, catalog);
  const [first = null, second = null, third = null] = testerTerminals.map((terminal) =>
    terminalNets.get(terminalKey(partId, terminal)),
  );
  return { netlist, contacts: [first, second, third] };
}

export function usedContacts(circuit: CircuitDocument, partId: string): number[] {
  const ends = Object.values(circuit.wires).flatMap(({ from, to }) => [from, to]);
  return (componentTester.joined ?? []).flatMap((strip, index) =>
    ends.some((end) => 'part' in end && end.part === partId && strip.includes(end.terminal))
      ? [index + 1]
      : [],
  );
}

const known = new WeakMap<object, Map<string, Tester>>();

/** The tester with this id in the open circuit. */
export function testerOf(context: BenchContext, partId: string): Tester {
  const key = context.circuit.get() ?? context;
  const testers = known.get(key) ?? new Map<string, Tester>();
  known.set(key, testers);
  const tester = testers.get(partId) ?? new Tester(context, partId);
  testers.set(partId, tester);
  return tester;
}

export const TESTER = componentTester.type;
