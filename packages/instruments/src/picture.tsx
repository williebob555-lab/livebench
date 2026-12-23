import { catalog, effectiveParams, type ParamValue, type PartDefinition } from '@livebench/catalog';
import { addPart, compileNetlist, createDocument, DocumentStore } from '@livebench/document';
import {
  type BenchContext,
  BenchProvider,
  CoreClient,
  type CorePort,
  type FaceComponent,
  type LiveCircuit,
  SettingsStore,
} from '@livebench/module';
import type { Frame, ScopeMeasurements, ScopeRequest, ScopeScreen } from '@livebench/protocol';
import { Observable } from '@livebench/ui';
import { useEffect, useMemo } from 'react';

type Signal = (t: number) => number;

/** What an instrument shows in its picture. */
export interface Example {
  params: Record<string, ParamValue>;
  /** What its inputs read, in the order in which it asks for them. */
  signals(params: Record<string, ParamValue>): Signal[];
}

/** An instrument at work, as a picture: the real front panel, reading made-up signals. */
export function pictureOf(definition: PartDefinition, Face: FaceComponent, example: Example) {
  return function InstrumentPicture({ model }: { model: string }) {
    const still = useMemo(() => new Still(definition, model, example), [model]);
    useEffect(() => still.start(), [still]);
    return (
      <div className="lb-picture" inert aria-hidden="true">
        <BenchProvider value={still.bench}>
          <Face partId={still.partId} />
        </BenchProvider>
      </div>
    );
  };
}

/** A bench with one instrument on it, where time stands still. */
class Still {
  readonly bench: BenchContext;
  readonly partId: string;
  readonly #core = new CoreClient();
  readonly #signals: Signal[];

  constructor(definition: PartDefinition, model: string, example: Example) {
    const store = new DocumentStore(createDocument('Picture'));
    let partId = '';
    store.edit('Place', (draft) => {
      const part = addPart(draft, definition, { x: 0, y: 0 }, { params: example.params });
      part.model = model;
      partId = part.id;
    });
    this.partId = partId;
    const document = store.get();
    const part = document.parts[partId];
    this.#signals = example.signals(part ? effectiveParams(definition, part) : {});
    const compiled = compileNetlist(document, catalog);
    // Front panels use the circuit, the core and notices. Nothing else can be reached in a picture.
    this.bench = {
      circuit: new Observable<DocumentStore | null>(store),
      core: this.#core,
      live: new Observable<LiveCircuit | null>({ document, compiled, readings: [] }),
      notify: () => {},
      settings: new SettingsStore({}, () => {}),
    } as Partial<BenchContext> as BenchContext;
  }

  /** Answers requests for scope screens, as the simulation would. */
  start(): () => void {
    const port: CorePort = {
      onmessage: null,
      close: () => {},
      postMessage: (message) => {
        if (message.kind !== 'request' || message.command !== 'scopes.set') return;
        const { scopes } = message.args as { scopes: ScopeRequest[] };
        const screens = scopes.map((request) => screenOf(request, this.#signals));
        const data = { kind: 'result', id: message.id, value: null } as const;
        port.onmessage?.({ data } as MessageEvent);
        // After the answer has been taken in.
        setTimeout(() => this.#core.frame.set({ time: 0, scopes: screens } as unknown as Frame));
      },
    };
    this.#core.connect(port);
    return () => this.#core.disconnect('failed');
  }
}

const POINTS = 2000;

function screenOf({ settings, channels }: ScopeRequest, signals: Signal[]): ScopeScreen {
  const width = settings.timePerDiv * settings.divisions;
  const from = -settings.triggerPosition * width;
  const { columns } = settings;
  const value = (channel: number, t: number) =>
    (signals[channel]?.(t) ?? Number.NaN) * (Math.sign(channels[channel]?.gain ?? 1) || 1);
  return {
    status: 'triggered',
    columns,
    sweeps: [
      {
        from,
        to: from + width,
        trigger: 0,
        complete: true,
        channels: channels.map(({ on }, channel) => {
          const pairs = new Float32Array(2 * columns).fill(Number.NaN);
          if (!on) return pairs;
          for (let i = 0; i < columns; i++) {
            const a = value(channel, from + (width * i) / columns);
            const b = value(channel, from + (width * (i + 1)) / columns);
            pairs.set([Math.min(a, b), Math.max(a, b)], 2 * i);
          }
          return pairs;
        }),
      },
    ],
    measurements: channels.map(({ on }, channel) =>
      on ? measure((t) => value(channel, t), from, width) : null,
    ),
    phase: Number.NaN,
    averaged: 0,
    triggerRate: Number.NaN,
    symbols: [],
    mask: { tested: 0, failed: 0 },
    spectrum: null,
  };
}

function measure(signal: Signal, from: number, width: number): ScopeMeasurements {
  const values = Array.from({ length: POINTS }, (_, i) => signal(from + (width * i) / POINTS));
  const mean = values.reduce((sum, v) => sum + v, 0) / POINTS;
  const square = values.reduce((sum, v) => sum + v * v, 0) / POINTS;
  const [min, max] = [Math.min(...values), Math.max(...values)];
  const rises = values.flatMap((v, i) => (v >= mean && (values[i - 1] ?? v) < mean ? [i] : []));
  const [first = 0, last = 0] = [rises[0], rises.at(-1)];
  const period = ((last - first) / (rises.length - 1)) * (width / POINTS);
  const unknown = Number.NaN;
  return {
    min,
    max,
    top: max,
    base: min,
    mean,
    rms: Math.sqrt(square),
    acRms: Math.sqrt(Math.max(0, square - mean * mean)),
    frequency: 1 / period,
    period,
    duty: unknown,
    riseTime: unknown,
    fallTime: unknown,
    overshoot: unknown,
    cycles: Math.max(0, rises.length - 1),
    cyclesSpan: null,
    periodSpan: null,
    riseSpan: null,
    fallSpan: null,
  };
}
