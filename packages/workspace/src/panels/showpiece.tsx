import { catalog, effectiveParams, type PartControl } from '@livebench/catalog';
import { type CircuitDocument, type DocumentStore, partToBench } from '@livebench/document';
import { type LiveCircuit, useBench } from '@livebench/module';
import { type Readable, useObservable } from '@livebench/ui';
import { type RefObject, useEffect, useRef, useSyncExternalStore } from 'react';
import { BenchView } from '../scene/bench-view.ts';
import { DEFAULT_SCALE } from '../scene/camera.ts';
import { flowDirection, showSymbols } from '../settings.ts';
import { type Box, controlsOf, documentBox, partBox } from '../wiring/geometry.ts';

/** Grid units that stay free around the circuit. The names of the parts are beside them. */
const ROOM = { x: 5.5, y: 1.5 };
/** Pixels for a grid unit below which there is not enough room for the circuit. */
const SMALLEST = 8;

/**
 * A running circuit to look at. Its switches and buttons work, and nothing else about it can be
 * changed. The mat fills the parent, and the circuit lies where `area` is.
 */
export function Showpiece({
  store,
  live,
  area,
  onFits,
}: {
  store: DocumentStore;
  live: Readable<LiveCircuit | null>;
  area: RefObject<HTMLElement | null>;
  /** Told whether there is room to show it. Has to stay the same function. */
  onFits: (fits: boolean) => void;
}) {
  const bench = useBench();
  const host = useRef<HTMLDivElement>(null);
  const layer = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const element = host.current;
    if (!element) return;
    let stop: (() => void) | null = null;
    let ended = false;
    const place = (origin: { x: number; y: number }, scale: number, fits: boolean) => {
      if (!layer.current) return;
      onFits(fits);
      layer.current.hidden = !fits;
      layer.current.style.transform = `translate(${origin.x}px, ${origin.y}px)`;
      layer.current.style.setProperty('--ws-scale', String(scale));
    };
    BenchView.create(element, catalog).then(
      (view) => {
        if (ended) view.destroy();
        else stop = run({ bench, view, host: element, area, store, live, place });
      },
      // The menu works without a picture.
      (error) => console.error('The circuit of the start screen cannot be drawn', error),
    );
    return () => {
      ended = true;
      stop?.();
    };
  }, [bench, store, live, area, onFits]);

  const document = useSyncExternalStore(store.subscribe, store.get);
  const isLive = useObservable(live) !== null;
  return (
    <div className="ws-showpiece">
      <div ref={host} className="ws-canvas" aria-hidden />
      <div ref={layer} className="ws-showpiece-controls" hidden>
        {isLive &&
          controlsIn(document).map((control) => (
            <button
              key={control.name}
              type="button"
              aria-label={control.name}
              aria-pressed={control.isOn}
              style={{
                left: `calc(${control.box.x}px * var(--ws-scale))`,
                top: `calc(${control.box.y}px * var(--ws-scale))`,
                width: `calc(${control.box.width}px * var(--ws-scale))`,
                height: `calc(${control.box.height}px * var(--ws-scale))`,
              }}
              onClick={() =>
                store.edit(control.name, (draft) => {
                  const part = draft.parts[control.part];
                  if (part) part.params[control.param] = control.next;
                })
              }
            />
          ))}
      </div>
    </div>
  );
}

interface Control {
  part: string;
  name: string;
  box: Box;
  param: string;
  /** What a click sets the parameter to. */
  next: boolean | number;
  isOn?: boolean;
}

/** The switches and buttons of a circuit. Knobs and sliders are left alone. */
export function controlsIn(document: CircuitDocument): Control[] {
  return Object.values(document.parts).flatMap((part) => {
    const definition = catalog.get(part.type);
    if (!definition) return [];
    const values = effectiveParams(definition, part);
    const boxOf = ({ area }: { area?: Box }): Box => {
      if (!area) return partBox(part, definition);
      const a = partToBench(part, area);
      const b = partToBench(part, { x: area.x + area.width, y: area.y + area.height });
      return {
        x: Math.min(a.x, b.x),
        y: Math.min(a.y, b.y),
        width: Math.abs(a.x - b.x),
        height: Math.abs(a.y - b.y),
      };
    };
    return controlsOf(part, definition).flatMap((control: PartControl): Control[] => {
      if (control.kind === 'toggle') {
        const { param } = control;
        const label = definition.params.find(({ id }) => id === param)?.label ?? param;
        const isOn = values[param] === true;
        const name = `${part.name}: ${label.toLowerCase()}`;
        return [{ part: part.id, name, box: boxOf(control), param, next: !isOn, isOn }];
      }
      if (control.kind !== 'pulse') return [];
      const { param } = control;
      const next = Number(values[param] ?? 0) + 1;
      return [{ part: part.id, name: `${part.name}: one step`, box: boxOf(control), param, next }];
    });
  });
}

function run({
  bench,
  view,
  host,
  area,
  store,
  live,
  place,
}: {
  bench: ReturnType<typeof useBench>;
  view: BenchView;
  host: HTMLElement;
  area: RefObject<HTMLElement | null>;
  store: DocumentStore;
  live: Readable<LiveCircuit | null>;
  place: (origin: { x: number; y: number }, scale: number, fits: boolean) => void;
}): () => void {
  const cleanups: (() => void)[] = [];
  const follow = (source: { subscribe(listener: () => void): () => void }, update: () => void) => {
    cleanups.push(source.subscribe(update));
    update();
  };
  const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
  view.setOptions({
    voltage: true,
    current: true,
    heat: false,
    values: false,
    symbols: bench.settings.get(showSymbols),
    flow: bench.settings.get(flowDirection),
    reducedMotion: motion.matches,
  });
  // The theme's variables change with the attribute, one step after the observable.
  const applyTheme = () => queueMicrotask(() => view.setTheme(bench.theme.get() === 'dark'));
  follow(bench.theme, applyTheme);
  follow(bench.materials, applyTheme);
  follow(live, () => view.setLive(live.get()));

  let fits = false;
  const show = () => {
    const document = store.get();
    view.setDocument(fits ? document : { ...document, parts: {}, wires: {}, junctions: {} });
  };
  cleanups.push(store.subscribe(show));

  const arrange = () => {
    view.resize(host.clientWidth, host.clientHeight);
    const box = documentBox(store.get(), catalog);
    const room = area.current?.getBoundingClientRect();
    if (!box || !room) return;
    const origin = host.getBoundingClientRect();
    const scale = Math.min(
      room.width / (box.width + 2 * ROOM.x),
      room.height / (box.height + 2 * ROOM.y),
      1.25 * DEFAULT_SCALE,
    );
    fits = scale >= SMALLEST;
    const { camera } = view;
    camera.scale = fits ? scale : DEFAULT_SCALE;
    const middle = {
      x: room.x - origin.x + room.width / 2,
      y: room.y - origin.y + room.height / 2,
    };
    camera.centre = {
      x: box.x + box.width / 2 - (middle.x - camera.width / 2) / camera.scale,
      y: box.y + box.height / 2 - (middle.y - camera.height / 2) / camera.scale,
    };
    view.cameraChanged();
    place(camera.toScreen({ x: 0, y: 0 }), camera.scale, fits);
    show();
  };
  const observer = new ResizeObserver(arrange);
  observer.observe(host);
  if (area.current) observer.observe(area.current);
  cleanups.push(() => observer.disconnect());
  arrange();

  let last = performance.now();
  let handle = 0;
  const loop = (now: number) => {
    handle = requestAnimationFrame(loop);
    const seconds = Math.min(0.1, (now - last) / 1000);
    last = now;
    if (live.get()) bench.core.requestFrame();
    view.update(seconds, bench.core.frame.get());
  };
  handle = requestAnimationFrame(loop);

  return () => {
    cancelAnimationFrame(handle);
    for (const cleanup of cleanups) cleanup();
    view.destroy();
  };
}
