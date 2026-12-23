import type { CoreClient, Notice } from '@livebench/module';
import type { CircuitStatus } from '@livebench/protocol';
import { formatQuantity, Observable } from '@livebench/ui';

/** Keeps up with parts that fail and with circuits that cannot be solved, and tells the user. */
export class StatusWatch {
  readonly status = new Observable<CircuitStatus | null>(null);

  readonly #core: CoreClient;
  readonly #isOpen: () => boolean;
  readonly #notify: (notice: Notice) => void;
  readonly #retract: (title: string) => void;
  readonly #nameOf: (device: string) => string;
  /** Failures that the user knows about. Seeing one again after going back is no news. */
  #told: { device: string; time: number; title: string }[] = [];
  #revision = -1;
  #asking = false;

  constructor(
    core: CoreClient,
    /** Whether what runs is the user's. Nobody has to hear about the circuit of the menu. */
    isOpen: () => boolean,
    nameOf: (device: string) => string,
    notify: (notice: Notice) => void,
    /** Takes back a notice that is no longer true. */
    retract: (title: string) => void,
  ) {
    this.#core = core;
    this.#isOpen = isOpen;
    this.#nameOf = nameOf;
    this.#notify = notify;
    this.#retract = retract;
  }

  start(): void {
    this.#core.frame.subscribe(() => this.#look());
  }

  #look(): void {
    const frame = this.#core.frame.get();
    if (!frame || !this.#isOpen()) {
      this.#revision = -1;
      this.#told = [];
      this.status.set(null);
      return;
    }
    // After a change in the past or a new start, what came later has not happened.
    if (this.#told.some(({ time }) => time > frame.historyEnd)) {
      this.#told = this.#told.filter(({ time }) => time <= frame.historyEnd);
    }
    if (this.#asking || frame.statusRevision === this.#revision) return;
    this.#asking = true;
    const revision = frame.statusRevision;
    this.#core
      .request('circuit.status', {})
      .then(
        (status) => {
          if (!this.#isOpen()) return;
          this.#revision = revision;
          this.#tell(this.status.get(), status);
          this.status.set(status);
        },
        // The core has stopped, which is reported elsewhere.
        () => {},
      )
      .finally(() => {
        this.#asking = false;
      });
  }

  #tell(before: CircuitStatus | null, now: CircuitStatus): void {
    const isIn = (failures: { device: string; time: number }[], one: (typeof failures)[number]) =>
      failures.some(({ device, time }) => device === one.device && time === one.time);
    for (const failure of now.failures) {
      if (isIn(this.#told, failure)) continue;
      const { device, time, explanation } = failure;
      const named = (text: string) => replaceName(text, device, this.#nameOf(device));
      const title = named(explanation.what);
      this.#told.push({ device, time, title });
      this.#notify({
        tone: 'problem',
        title,
        detail: `${named(explanation.why)} ${named(explanation.remedy)}`,
      });
    }
    // Before it failed, or after starting over, the part is whole.
    for (const failure of before?.failures ?? []) {
      if (isIn(now.failures, failure)) continue;
      const { device, explanation } = failure;
      this.#retract(replaceName(explanation.what, device, this.#nameOf(device)));
    }
    if (now.problem && now.problem.time !== before?.problem?.time) {
      this.#notify({
        tone: 'problem',
        title: `Time stopped at ${formatQuantity(now.problem.time, 's')}`,
        detail: `The voltages around ${this.#names(now.problem.error.devices)} could not be worked out. Look there for parts that fight each other, such as two supplies on one wire.`,
      });
    }
  }

  #names(devices: string[]): string {
    const names = [...new Set(devices.map(this.#nameOf))].slice(0, 4);
    return names.length > 0 ? names.join(', ') : 'one of the parts';
  }
}

/** Puts the name of a part where its id stands, but not where a word happens to contain the id. */
export function replaceName(text: string, id: string, name: string): string {
  const literal = id.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return text.replace(new RegExp(`(?<![\\p{L}\\d])${literal}(?![\\p{L}\\d])`, 'gu'), () => name);
}
