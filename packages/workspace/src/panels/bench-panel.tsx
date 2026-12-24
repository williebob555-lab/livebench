import { useBench, useSetting, useShortcut } from '@livebench/module';
import { IconButton, useObservable } from '@livebench/ui';
import {
  CircuitBoard,
  CornerDownRight,
  Flame,
  Hash,
  Maximize,
  Minus,
  Palette,
  Plus,
  Waves,
} from 'lucide-react';
import { type ComponentProps, type ComponentType, useEffect, useRef, useState } from 'react';
import { PinArea } from '../pins/pin-area.tsx';
import { attachPointer } from '../pointer.ts';
import { BenchView } from '../scene/bench-view.ts';
import type { Camera } from '../scene/camera.ts';
import { DEFAULT_SCALE } from '../scene/camera.ts';
import {
  flowDirection,
  rightAngles,
  showCurrent,
  showHeat,
  showSymbols,
  showValues,
  showVoltage,
} from '../settings.ts';
import { attachTyping } from '../typing.ts';
import { shareWays } from '../wiring/sharing.ts';
import { useDocument, useEditor } from './hooks.ts';
import { HoverCard } from './hover-card.tsx';
import { WireIcon } from './icons.tsx';
import { Instruments } from './instruments.tsx';
import { Legend } from './legend.tsx';
import { Popups } from './popups.tsx';

const PULSE = 0.125;

/** The bench: the drawing surface and the few controls that lie on it. */
export function BenchPanel() {
  const editor = useEditor();
  const context = useBench();
  const surface = useRef<HTMLDivElement>(null);
  const host = useRef<HTMLDivElement>(null);
  const layer = useRef<HTMLDivElement>(null);
  const cables = useRef<HTMLDivElement>(null);
  const [problem, setProblem] = useState<string | null>(null);

  useEffect(() => {
    const element = host.current;
    if (!element || !surface.current || !layer.current || !cables.current) return;
    const parts = { host: element, surface: surface.current, layer: layer.current };
    cables.current.append(editor.cables.canvas);
    let stop: (() => void) | null = null;
    let ended = false;
    BenchView.create(element, editor.catalog).then(
      (view) => {
        if (ended) view.destroy();
        else stop = run(editor, view, parts);
      },
      (error) => {
        console.error('The bench cannot be drawn', error);
        setProblem('The bench needs WebGL 2, which your graphics driver does not offer.');
      },
    );
    return () => {
      ended = true;
      stop?.();
    };
  }, [editor]);

  const document = useDocument();
  const isEmpty = document !== null && Object.keys(document.parts).length === 0;
  const mode = useObservable(editor.mode);
  const [square] = useSetting(context.settings, rightAngles);
  return (
    <div className="ws-bench">
      <div ref={surface} className="ws-surface">
        <div ref={host} className="ws-canvas" />
        <Instruments ref={layer} />
        <div ref={cables} className="ws-cables" />
      </div>
      {problem && <p className="ws-start">{problem}</p>}
      {isEmpty && mode.kind === 'select' && !problem && (
        <div className="ws-start">
          <h2>Build your first circuit</h2>
          <p>Drag a part here, or double-click anywhere and type what you need.</p>
          <p>Drag from one terminal to another to connect them.</p>
        </div>
      )}
      <ModeHint />
      <div className="ws-bar" role="toolbar" aria-label="Bench">
        <CommandButton
          command="workspace.wire"
          title="Draw a wire"
          description="Or just drag from a terminal, or from the middle of a wire."
          aria-pressed={mode.kind === 'wire' || mode.kind === 'wire-start'}
        >
          <WireIcon />
        </CommandButton>
        <CommandButton
          command="workspace.rightAngles"
          title="Right angles only"
          description="Off, wires go straight from point to point. On, slanted wires are redrawn too."
          aria-pressed={square}
        >
          <CornerDownRight />
        </CommandButton>
        <span className="ws-divider" />
        <LayerButton id="showVoltage" setting={showVoltage} icon={Palette} />
        <LayerButton id="showCurrent" setting={showCurrent} icon={Waves} />
        <LayerButton id="showHeat" setting={showHeat} icon={Flame} />
        <LayerButton id="showValues" setting={showValues} icon={Hash} />
        <LayerButton id="showSymbols" setting={showSymbols} icon={CircuitBoard} />
        <span className="ws-divider" />
        <Zoom />
      </div>
      <PinArea legend={<Legend />} />
      <HoverCard />
      <Popups />
    </div>
  );
}

interface Elements {
  host: HTMLElement;
  /** Receives all pointer events of the bench. */
  surface: HTMLElement;
  layer: HTMLElement;
}

function run(
  editor: ReturnType<typeof useEditor>,
  view: BenchView,
  { host, surface, layer }: Elements,
) {
  const { context } = editor;
  const cleanups: (() => void)[] = [];
  const follow = (source: { subscribe(listener: () => void): () => void }, update: () => void) => {
    cleanups.push(source.subscribe(update));
    update();
  };

  editor.view = view;
  const pointer = attachPointer(editor, view, surface);
  view.canvas.tabIndex = 0;
  view.canvas.setAttribute('aria-label', 'Bench');
  view.onScales = (scales) => editor.scales.set(scales);
  // Laying out all front panels takes several pictures' time, and their texts and borders jump from
  // one whole pixel to the next. So they are only scaled as pictures until the zoom rests.
  let laidOut = 0;
  const placeLayer = (camera: Camera) => {
    const { x, y } = camera.toScreen({ x: 0, y: 0 });
    const zoom = camera.scale / laidOut;
    layer.style.transform = `translate(${x}px, ${y}px)${zoom === 1 ? '' : ` scale(${zoom})`}`;
    layer.style.willChange = zoom === 1 ? '' : 'transform';
  };
  const layOut = (camera: Camera) => {
    if (laidOut === camera.scale) return;
    laidOut = camera.scale;
    layer.style.setProperty('--ws-scale', String(laidOut));
    placeLayer(camera);
  };
  view.onRest = layOut;
  view.onCamera = (camera) => {
    if (laidOut === 0) layOut(camera);
    placeLayer(camera);
    editor.cables.cameraChanged();
    pointer.cameraChanged();
  };

  view.pictureFor = ({ type, id }) => context.devices[type]?.picture?.(context, id);

  // Instruments glide like the parts, in the layer above them.
  view.onStir = (offsetOf) => {
    for (const face of layer.querySelectorAll<HTMLElement>('.ws-face')) {
      const { x, y } = offsetOf(face.dataset.part ?? '');
      face.style.translate =
        x === 0 && y === 0 ? '' : `calc(${x}px * var(--ws-scale)) calc(${y}px * var(--ws-scale))`;
    }
    editor.cables.follow(offsetOf);
  };

  const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
  const applyOptions = () => {
    editor.cables.reducedMotion = motion.matches;
    view.setOptions({
      voltage: context.settings.get(showVoltage),
      current: context.settings.get(showCurrent),
      heat: context.settings.get(showHeat),
      values: context.settings.get(showValues),
      symbols: context.settings.get(showSymbols),
      flow: context.settings.get(flowDirection),
      reducedMotion: motion.matches,
    });
  };
  for (const setting of [showVoltage, showCurrent, showHeat, showValues, showSymbols]) {
    cleanups.push(context.settings.watch(setting).subscribe(applyOptions));
  }
  cleanups.push(context.settings.watch(flowDirection).subscribe(applyOptions));
  motion.addEventListener('change', applyOptions);
  cleanups.push(() => motion.removeEventListener('change', applyOptions));
  applyOptions();

  // The theme's variables change with the attribute, one step after the observable.
  const applyTheme = () => queueMicrotask(() => view.setTheme(context.theme.get() === 'dark'));
  follow(context.theme, applyTheme);
  follow(context.materials, applyTheme);

  let stopStore = () => {};
  follow(context.circuit, () => {
    stopStore();
    editor.cancel();
    editor.formula.set(null);
    editor.select([]);
    const store = context.circuit.get();
    if (!store) return;
    // Circuits from elsewhere may have wires of one connection on top of each other.
    store.prepare((draft) => shareWays(draft, editor.catalog));
    const show = () => {
      if (editor.mode.get().kind !== 'place') editor.clearPreview();
      editor.pruneSelection();
    };
    stopStore = store.subscribe(show);
    show();
    editor.fit();
    // Again when the cards of this circuit are up, so that none of them covers it.
    requestAnimationFrame(() => requestAnimationFrame(() => editor.fit()));
  });
  cleanups.push(() => stopStore());
  follow(context.selection, () => view.setSelection(context.selection.get()));
  follow(context.live, () => view.setLive(context.live.get()));
  follow(context.circuitError, () => {
    const error = context.circuitError.get();
    const parts = (error?.devices ?? []).map((device) => device.split(':')[0] ?? device);
    view.setFaulty(new Set(parts), new Set(error?.nets));
  });

  editor.covers = () => {
    const bench = host.closest('.ws-bench');
    const origin = host.getBoundingClientRect();
    return [...(bench?.querySelectorAll('.ws-pin, .ws-pins-middle > *, .ws-legend, .ws-bar') ?? [])]
      .map((card) => card.getBoundingClientRect())
      .filter(({ width, height }) => width > 0 && height > 0)
      .map(({ x, y, width, height }) => ({ x: x - origin.x, y: y - origin.y, width, height }));
  };

  const observer = new ResizeObserver(() => view.resize(host.clientWidth, host.clientHeight));
  observer.observe(host);
  cleanups.push(() => observer.disconnect());
  cleanups.push(pointer.detach, attachTyping(editor));

  let last = performance.now();
  let sincePulse = 0;
  let handle = 0;
  const loop = (now: number) => {
    handle = requestAnimationFrame(loop);
    const seconds = Math.min(0.1, (now - last) / 1000);
    last = now;
    context.core.requestFrame();
    const drawn = view.update(seconds, context.core.frame.get());
    editor.cables.update(seconds, view.shown);
    editor.zoom.set(view.shown.scale / DEFAULT_SCALE);
    sincePulse += seconds;
    if (drawn && sincePulse >= PULSE) {
      sincePulse = 0;
      editor.pulse.set(editor.pulse.get() + 1);
    }
  };
  handle = requestAnimationFrame(loop);

  return () => {
    cancelAnimationFrame(handle);
    for (const cleanup of cleanups) cleanup();
    editor.view = null;
    view.destroy();
  };
}

/** A button of the bench's toolbar. Its tooltip has the key that the command has at present. */
function CommandButton({
  command,
  ...props
}: { command: string } & Omit<ComponentProps<typeof IconButton>, 'shortcut'>) {
  const { runCommand } = useBench();
  const shortcut = useShortcut(command);
  return (
    <IconButton shortcut={shortcut} side="top" onClick={() => runCommand(command)} {...props} />
  );
}

function LayerButton({
  id,
  setting,
  icon: Icon,
}: {
  id: string;
  setting: typeof showVoltage;
  icon: ComponentType;
}) {
  const { settings } = useBench();
  const [on] = useSetting(settings, setting);
  const command = layerTexts[id];
  if (!command) return null;
  return (
    <CommandButton
      command={`workspace.${id}`}
      title={command.title}
      description={command.description}
      aria-pressed={on}
    >
      <Icon />
    </CommandButton>
  );
}

const layerTexts: Record<string, { title: string; description: string }> = {
  showVoltage: {
    title: 'Colour by voltage',
    description: 'Every wire takes the colour of its voltage.',
  },
  showCurrent: {
    title: 'Moving current',
    description: 'Marks move along the wires. Faster means more current.',
  },
  showHeat: {
    title: 'Heat',
    description: 'Parts that get warm glow, with their temperature.',
  },
  showValues: {
    title: 'Voltage values',
    description: 'Writes the voltage on every connection.',
  },
  showSymbols: {
    title: 'Schematic symbols',
    description: 'Symbols instead of the parts themselves. Point at a part to see its symbol.',
  },
};

function Zoom() {
  const zoom = useObservable(useEditor().zoom);
  return (
    <>
      <CommandButton command="workspace.zoomOut" title="Zoom out">
        <Minus />
      </CommandButton>
      <span className="ws-zoom lb-reading">{Math.round(zoom * 100)}%</span>
      <CommandButton command="workspace.zoomIn" title="Zoom in">
        <Plus />
      </CommandButton>
      <CommandButton command="workspace.fit" title="Show the whole circuit">
        <Maximize />
      </CommandButton>
    </>
  );
}

/** What the pointer does next, while it does something special. */
function ModeHint() {
  const editor = useEditor();
  const mode = useObservable(editor.mode);
  const value = useObservable(editor.context.valueInHand.copied);
  const isWriting = useObservable(editor.formula) !== null;
  const stop = useShortcut('workspace.escape');
  const turn = useShortcut('workspace.rotate');
  const mirror = useShortcut('workspace.mirror');
  const again = useShortcut('workspace.keepPlacing');
  const stops = stop && `${stop} stops.`;
  const text = {
    select: isWriting
      ? ['Click a part, then the value to use.', stops]
      : value === null
        ? null
        : [`Click the label of a part to give it ${value}.`, stops],
    'wire-start': ['Click a terminal or a wire to begin.', stops],
    wire: [
      'Click to turn a corner, or a terminal or wire to connect. Double-click ends it here.',
      stops,
    ],
    place: [
      'Click to put it down.',
      turn && `${turn} turns it.`,
      mirror && `${mirror} mirrors it.`,
      again && `Hold ${again} to place several.`,
    ],
  }[mode.kind]
    ?.filter(Boolean)
    .join(' ');
  return (
    text && (
      <div className="ws-mode-area">
        <p className="ws-mode">{text}</p>
      </div>
    )
  );
}
