import type { CoreClient, LiveCircuit } from '@livebench/module';
import type { CircuitStatus, Netlist } from '@livebench/protocol';
import type { Readable } from '@livebench/ui';
import { replaceName } from '../circuit-status.ts';
import { changedParams } from '../circuit-sync.ts';

export interface TimeMark {
  time: number;
  kind: 'change' | 'failure';
  /** For example 'R1 changed' or 'C1 overheated'. */
  label: string;
}

/** Changes that follow each other this quickly, in real milliseconds, are one, such as a turn of a knob. */
const SAME_CHANGE_MS = 1000;
const MOST = 500;

/** Remembers what happened in the recorded time: changes by the user and parts that failed. */
export class TimelineMarks {
  readonly #core: CoreClient;
  readonly #live: Readable<LiveCircuit | null>;
  readonly #status: Readable<CircuitStatus | null>;
  #marks: TimeMark[] = [];
  #before: LiveCircuit | null = null;
  #latest = { label: '', at: 0 };

  constructor(
    core: CoreClient,
    live: Readable<LiveCircuit | null>,
    status: Readable<CircuitStatus | null>,
  ) {
    this.#core = core;
    this.#live = live;
    this.#status = status;
  }

  start(): void {
    this.#live.subscribe(() => this.#noticeChange());
    this.#status.subscribe(() => this.#noticeFailures());
    this.#core.frame.subscribe(() => this.#forget());
  }

  all(): readonly TimeMark[] {
    return this.#marks;
  }

  #noticeChange(): void {
    const before = this.#before;
    const live = this.#live.get();
    this.#before = live;
    const frame = this.#core.frame.get();
    if (!before || !live || before.document.id !== live.document.id) {
      this.#marks = [];
      return;
    }
    // Before time has run for the first time, building is not something that happened in it.
    if (!frame || frame.historyEnd === 0) return;
    const label = describeChange(before.compiled.netlist, live.compiled.netlist, (device) =>
      nameOf(device, live, before),
    );
    if (!label) return;
    const now = performance.now();
    const isSame = label === this.#latest.label && now - this.#latest.at < SAME_CHANGE_MS;
    this.#latest = { label, at: now };
    if (!isSame) this.#add({ time: frame.time, kind: 'change', label });
  }

  #noticeFailures(): void {
    const live = this.#live.get();
    for (const { device, time, explanation } of this.#status.get()?.failures ?? []) {
      const named = replaceName(explanation.what, device, live ? nameOf(device, live) : device);
      const label = named.replace(/\.$/, '');
      // After going back, it is seen to happen again.
      const isKnown = this.#marks.some(
        (mark) => mark.kind === 'failure' && mark.time === time && mark.label === label,
      );
      if (!isKnown) this.#add({ time, kind: 'failure', label });
    }
  }

  #add(mark: TimeMark): void {
    this.#marks = [...this.#marks, mark].sort((a, b) => a.time - b.time).slice(-MOST);
  }

  /** Drops what is no longer recorded, or no longer happened because the past was changed. */
  #forget(): void {
    const frame = this.#core.frame.get();
    const isRecorded = ({ time }: TimeMark) =>
      frame !== null && time >= frame.historyStart && time <= frame.historyEnd;
    if (!this.#marks.every(isRecorded)) this.#marks = this.#marks.filter(isRecorded);
  }
}

/** Devices of an instrument are called by its part's id, a colon and their own name. */
function nameOf(device: string, ...circuits: LiveCircuit[]): string {
  const [part = device] = device.split(':');
  for (const { document } of circuits) {
    const name = document.parts[part]?.name;
    if (name) return name;
  }
  return device;
}

/** What the user did, in a few words, or null if it makes no difference to the simulation. */
export function describeChange(
  before: Netlist,
  after: Netlist,
  nameOf: (device: string) => string,
): string | null {
  const params = changedParams(before, after);
  if (params?.length === 0) return null;
  const listed = (devices: string[]) => {
    const names = [...new Set(devices.map(nameOf))];
    return names.length > 2 ? `${names.length} parts` : names.join(' and ');
  };
  if (params) return `${listed(params.map(({ device }) => device))} changed`;
  const missingIn = (netlist: Netlist, other: Netlist) => {
    const ids = new Set(netlist.devices.map(({ id }) => id));
    return other.devices.map(({ id }) => id).filter((id) => !ids.has(id));
  };
  const added = missingIn(before, after);
  if (added.length > 0) return `${listed(added)} added`;
  const removed = missingIn(after, before);
  if (removed.length > 0) return `${listed(removed)} removed`;
  return 'Wiring changed';
}
