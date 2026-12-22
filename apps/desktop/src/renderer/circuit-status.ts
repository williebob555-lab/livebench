import type { CoreClient, Notice } from '@livebench/module';
import type { CircuitStatus } from '@livebench/protocol';
import { formatQuantity, Observable } from '@livebench/ui';

/** Keeps up with parts that fail and with circuits that cannot be solved, and tells the user. */
export class StatusWatch {
  readonly status = new Observable<CircuitStatus | null>(null);

  readonly #core: CoreClient;
  readonly #notify: (notice: Notice) => void;
  readonly #nameOf: (device: string) => string;
  #revision = -1;
  #asking = false;

  constructor(
    core: CoreClient,
    nameOf: (device: string) => string,
    notify: (notice: Notice) => void,
  ) {
    this.#core = core;
    this.#nameOf = nameOf;
    this.#notify = notify;
  }

  start(): void {
    this.#core.frame.subscribe(() => this.#look());
  }

  #look(): void {
    const frame = this.#core.frame.get();
    if (!frame) {
      this.#revision = -1;
      this.status.set(null);
      return;
    }
    if (this.#asking || frame.statusRevision === this.#revision) return;
    this.#asking = true;
    const revision = frame.statusRevision;
    this.#core
      .request('circuit.status', {})
      .then(
        (status) => {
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
    const known = new Set(before?.failures.map((failure) => `${failure.device} ${failure.time}`));
    for (const { device, time, explanation } of now.failures) {
      if (known.has(`${device} ${time}`)) continue;
      const named = (text: string) => text.replaceAll(device, this.#nameOf(device));
      this.#notify({
        tone: 'problem',
        title: named(explanation.what),
        detail: `${named(explanation.why)} ${named(explanation.remedy)}`,
      });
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
