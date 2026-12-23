import { useBench, useSetting } from '@livebench/module';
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
import { type ComponentType, useEffect, useRef, useState } from 'react';
import { attachPointer } from '../pointer.ts';
import { BenchView } from '../scene/bench-view.ts';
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
        <IconButton
          title="Draw a wire"
          description="Or just drag from a terminal, or from the middle of a wire."
          shortcut="W"
          side="top"
          aria-pressed={mode.kind === 'wire' || mode.kind === 'wire-start'}
          onClick={() => context.runCommand('workspace.wire')}
        >
          <WireIcon />
        </IconButton>
        <IconButton
          title="Right angles only"
          description="Off, wires go straight from point to point. On, slanted wires are redrawn too."
          shortcut="Shift W"
          side="top"
          aria-pressed={square}
          onClick={() => context.runCommand('workspace.rightAngles')}
        >
          <CornerDownRight />
        </IconButton>
        <span className="ws-divider" />
        <LayerButton id="showVoltage" setting={showVoltage} icon={Palette} />
        <LayerButton id="showCurrent" setting={showCurrent} icon={Waves} />
        <LayerButton id="showHeat" setting={showHeat} icon={Flame} />
        <LayerButton id="showValues" setting={showValues} icon={Hash} />
        <LayerButton id="showSymbols" setting={showSymbols} icon={CircuitBoard} />
        <span className="ws-divider" />
        <Zoom />
      </div>
      <Legend />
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
  view.canvas.tabIndex = 0;
  view.canvas.setAttribute('aria-label', 'Bench');
  view.onScales = (scales) => editor.scales.set(scales);
  view.onCamera = (camera) => {
    const origin = camera.toScreen({ x: 0, y: 0 });
    layer.style.transform = `translate(${origin.x}px, ${origin.y}px)`;
    layer.style.setProperty('--ws-scale', String(camera.scale));
    editor.cables.cameraChanged();
  };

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
  follow(context.theme, () => queueMicrotask(() => view.setTheme(context.theme.get() === 'dark')));

  let stopStore = () => {};
  follow(context.circuit, () => {
    stopStore();
    editor.cancel();
    editor.select([]);
    const store = context.circuit.get();
    if (!store) return;
    const show = () => {
      if (editor.mode.get().kind !== 'place') editor.clearPreview();
      editor.pruneSelection();
    };
    stopStore = store.subscribe(show);
    show();
    editor.fit();
  });
  cleanups.push(() => stopStore());
  follow(context.selection, () => view.setSelection(context.selection.get()));
  follow(context.live, () => view.setLive(context.live.get()));
  follow(context.circuitError, () => {
    const error = context.circuitError.get();
    const parts = (error?.devices ?? []).map((device) => device.split(':')[0] ?? device);
    view.setFaulty(new Set(parts), new Set(error?.nets));
  });

  const observer = new ResizeObserver(() => view.resize(host.clientWidth, host.clientHeight));
  observer.observe(host);
  cleanups.push(() => observer.disconnect());
  cleanups.push(attachPointer(editor, view, surface));

  let last = performance.now();
  let sincePulse = 0;
  let handle = 0;
  const loop = (now: number) => {
    handle = requestAnimationFrame(loop);
    const seconds = Math.min(0.1, (now - last) / 1000);
    last = now;
    context.core.requestFrame();
    const drawn = view.update(seconds, context.core.frame.get());
    editor.cables.update(seconds, view.camera);
    editor.zoom.set(view.camera.scale / DEFAULT_SCALE);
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

function LayerButton({
  id,
  setting,
  icon: Icon,
}: {
  id: string;
  setting: typeof showVoltage;
  icon: ComponentType;
}) {
  const { settings, runCommand } = useBench();
  const [on] = useSetting(settings, setting);
  const command = layerTexts[id];
  if (!command) return null;
  return (
    <IconButton
      title={command.title}
      description={command.description}
      shortcut={command.shortcut}
      side="top"
      aria-pressed={on}
      onClick={() => runCommand(`workspace.${id}`)}
    >
      <Icon />
    </IconButton>
  );
}

const layerTexts: Record<string, { title: string; description: string; shortcut: string }> = {
  showVoltage: {
    title: 'Colour by voltage',
    description: 'Every wire takes the colour of its voltage.',
    shortcut: '1',
  },
  showCurrent: {
    title: 'Moving current',
    description: 'Marks move along the wires. Faster means more current.',
    shortcut: '2',
  },
  showHeat: {
    title: 'Heat',
    description: 'Parts that get warm glow, with their temperature.',
    shortcut: '3',
  },
  showValues: {
    title: 'Voltage values',
    description: 'Writes the voltage on every connection.',
    shortcut: '4',
  },
  showSymbols: {
    title: 'Schematic symbols',
    description: 'Symbols instead of the parts themselves. Point at a part to see its symbol.',
    shortcut: '5',
  },
};

function Zoom() {
  const { runCommand } = useBench();
  const zoom = useObservable(useEditor().zoom);
  return (
    <>
      <IconButton
        title="Zoom out"
        shortcut="-"
        side="top"
        onClick={() => runCommand('workspace.zoomOut')}
      >
        <Minus />
      </IconButton>
      <span className="ws-zoom lb-reading">{Math.round(zoom * 100)}%</span>
      <IconButton
        title="Zoom in"
        shortcut="+"
        side="top"
        onClick={() => runCommand('workspace.zoomIn')}
      >
        <Plus />
      </IconButton>
      <IconButton
        title="Show the whole circuit"
        shortcut="F"
        side="top"
        onClick={() => runCommand('workspace.fit')}
      >
        <Maximize />
      </IconButton>
    </>
  );
}

/** What the pointer does next, while it does something special. */
function ModeHint() {
  const mode = useObservable(useEditor().mode);
  const text = {
    select: null,
    'wire-start': 'Click a terminal or a wire to begin. Esc stops.',
    wire: 'Click to turn a corner, or a terminal or wire to connect. Double-click ends it here.',
    place: 'Click to put it down. R turns it, M mirrors it, Shift keeps adding.',
  }[mode.kind];
  return text ? <p className="ws-mode">{text}</p> : null;
}
