import type { ParamValue } from '@livebench/catalog';
import type { Frame, ScopeScreen as Screen } from '@livebench/protocol';
import { type CanvasPalette, formatQuantity, readCanvasPalette } from '@livebench/ui';
import { type PointerEvent, type ReactNode, useEffect, useRef, useState } from 'react';
import { useFrames } from '../shared/use-instrument.ts';
import { drawAnnotations, drawGraticule, TRACE_TOKENS, traceScales } from './overlay.ts';
import {
  CHANNELS,
  type ChannelKey,
  COLUMNS_ACROSS,
  ROWS,
  type ScopeParams,
  screenWidth,
  triggerLevels,
} from './params.ts';
import { fitTrace, type KeptTrace } from './storage.ts';
import { type Trace, TraceRenderer } from './trace-renderer.ts';

interface ScopeScreenProps {
  params: ScopeParams;
  readScreen(frame: Frame | null): Screen | null;
  /** Pixels across, for a display so coarse that they show. */
  pixels?: number | undefined;
  /** An earlier trace to compare with. */
  kept?: KeptTrace | null;
  /** The measurement to point out on the trace. */
  highlight: ScopeParams['measurements'][number] | null;
  /** Reports how many columns of pixels there are to fill. */
  onColumns(columns: number): void;
  onTurn(label: string, changes: Record<string, ParamValue>): void;
  onZoomTime(steps: number): void;
}

/** The plot area: graticule, traces, and markers that can be dragged. */
export function ScopeScreen(props: ScopeScreenProps) {
  const {
    params,
    readScreen,
    pixels,
    kept = null,
    highlight,
    onColumns,
    onTurn,
    onZoomTime,
  } = props;
  const plot = useRef<HTMLDivElement>(null);
  const graticule = useRef<HTMLCanvasElement>(null);
  const traces = useRef<HTMLCanvasElement>(null);
  const annotations = useRef<HTMLCanvasElement>(null);
  const [size, setSize] = useState({ width: 0, height: 0, ratio: 1 });
  const [failure, setFailure] = useState<string | null>(null);
  const drawing = useRef<{ renderer: TraceRenderer; palette: CanvasPalette } | null>(null);
  const redraw = useRef<(frame: Frame | null) => void>(() => {});
  const lastFrame = useRef<Frame | null>(null);

  useEffect(() => {
    const element = plot.current;
    if (!element || !traces.current) return;
    try {
      drawing.current = {
        renderer: new TraceRenderer(traces.current),
        palette: readCanvasPalette(element),
      };
    } catch (error) {
      setFailure(error instanceof Error ? error.message : String(error));
    }
    const observer = new ResizeObserver(([entry]) => {
      if (!entry) return;
      const { width, height } = entry.contentRect;
      setSize({ width, height, ratio: window.devicePixelRatio });
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  const { width, height } = size;
  const ratio = pixels && width > 0 ? Math.min(size.ratio, pixels / width) : size.ratio;
  const columns = Math.round(width * ratio);
  useEffect(() => {
    if (columns > 0) onColumns(columns);
  }, [columns]);

  redraw.current = (frame) => {
    lastFrame.current = frame;
    const canvas = annotations.current;
    const context = canvas?.getContext('2d');
    if (!drawing.current || !canvas || !context || width === 0) return;
    const { renderer, palette } = drawing.current;
    const screen = readScreen(frame);
    const shown = [
      ...keptTraces(params, kept, palette, height * ratio, columns),
      ...toTraces(params, screen, palette, height * ratio),
    ];
    renderer.draw(shown, columns / 770);
    context.setTransform(ratio, 0, 0, ratio, 0, 0);
    drawAnnotations({ context, width, height, palette }, params, screen, highlight);
  };
  useFrames((frame) => redraw.current(frame));

  useEffect(() => {
    const context = graticule.current?.getContext('2d');
    if (!context || !drawing.current || width === 0) return;
    context.setTransform(ratio, 0, 0, ratio, 0, 0);
    drawGraticule({ context, width, height, palette: drawing.current.palette });
  }, [width, height, ratio]);
  // A knob must move the picture while the simulation is paused, too.
  useEffect(() => redraw.current(lastFrame.current));

  const zoom = useRef(onZoomTime);
  zoom.current = onZoomTime;
  useEffect(() => {
    const element = plot.current;
    let rest = 0;
    const onWheel = (event: WheelEvent) => {
      event.preventDefault();
      event.stopPropagation();
      rest +=
        event.deltaMode === WheelEvent.DOM_DELTA_PIXEL ? event.deltaY / 100 : event.deltaY / 3;
      const steps = Math.trunc(rest);
      rest -= steps;
      if (steps !== 0) zoom.current(steps);
    };
    element?.addEventListener('wheel', onWheel, { passive: false });
    return () => element?.removeEventListener('wheel', onWheel);
  }, []);

  const canvasSize = { width: columns, height: Math.round(height * ratio) };
  const row = height / ROWS;
  const column = width / COLUMNS_ACROSS;
  const spectrum = params.math === 'fft';
  const place = (key: ChannelKey, volts: number) => {
    const { voltsPerDiv, position } = params.channels[key];
    return clamp(height / 2 - (volts / voltsPerDiv + position) * row, 0, height);
  };
  const volts = (key: ChannelKey, y: number) => {
    const { voltsPerDiv, position } = params.channels[key];
    return Number((((height / 2 - y) / row - position) * voltsPerDiv).toPrecision(3));
  };
  const triggerX = width / 2 - (params.timeOffset / params.secondsPerDiv) * column;

  return (
    <div className="lb-scope-plot" ref={plot} data-coarse={pixels ? '' : undefined}>
      <canvas ref={graticule} {...canvasSize} />
      <canvas ref={traces} {...canvasSize} data-dimmed={spectrum || undefined} />
      <canvas ref={annotations} {...canvasSize} />
      {failure && <p className="lb-scope-failure">{failure}</p>}
      {width > 0 && !spectrum && (
        <>
          {CHANNELS.filter((key) => params.channels[key].on).map((key, index) => (
            <Marker
              key={key}
              kind="ground"
              tint={TRACE_TOKENS[index === 0 && key === 'ch1' ? 0 : 1]}
              label={`${key.toUpperCase()} position. This arrow is at 0 V.`}
              x={0}
              y={place(key, 0)}
              onMove={(_, y) =>
                onTurn('Move trace', {
                  [`${key}Position`]: clamp(Math.round(((height / 2 - y) / row) * 10) / 10, -8, 8),
                })
              }
            >
              {key.slice(2)}
            </Marker>
          ))}
          {triggerLevels(params).map(({ id, name, channel, volts: level }) => (
            <Marker
              key={id}
              kind="level"
              tint={channel === 'ch1' ? 'channel-1' : 'channel-2'}
              label={`${name}: ${formatQuantity(level, 'V')}`}
              x={0}
              y={place(channel, level)}
              onMove={(_, y) => onTurn(`Set ${name}`, { [id]: volts(channel, y) })}
            >
              {id === 'triggerLowerLevel' ? 't' : 'T'}
            </Marker>
          ))}
          <Marker
            kind="time"
            label="Trigger point. Drag it to see more before or after."
            x={clamp(triggerX, 0, width)}
            y={0}
            onMove={(x) =>
              onTurn('Set horizontal position', {
                timeOffset: ((width / 2 - x) / width) * screenWidth(params),
              })
            }
          >
            T
          </Marker>
          {params.cursors !== 'off' &&
            (['cursorA', 'cursorB'] as const).map((id) => {
              const vertical = params.cursors === 'time';
              return (
                <Marker
                  key={id}
                  kind={vertical ? 'cursor-time' : 'cursor-voltage'}
                  label={`Cursor ${id.slice(-1)}`}
                  x={vertical ? width / 2 + params[id] * column : 0}
                  y={vertical ? 0 : height / 2 - params[id] * row}
                  onMove={(x, y) => {
                    const divisions = vertical ? (x - width / 2) / column : (height / 2 - y) / row;
                    const limit = (vertical ? COLUMNS_ACROSS : ROWS) / 2;
                    onTurn('Move cursor', {
                      [id]: clamp(Math.round(divisions * 50) / 50, -limit, limit),
                    });
                  }}
                >
                  {id.slice(-1)}
                </Marker>
              );
            })}
        </>
      )}
    </div>
  );
}

interface MarkerProps {
  kind: 'ground' | 'level' | 'time' | 'cursor-time' | 'cursor-voltage';
  label: string;
  tint?: string | undefined;
  x: number;
  y: number;
  /** New position within the plot, in pixels. */
  onMove(x: number, y: number): void;
  children: ReactNode;
}

function Marker({ kind, label, tint, x, y, onMove, children }: MarkerProps) {
  const grip = useRef<{ x: number; y: number } | null>(null);
  const start = (event: PointerEvent<HTMLButtonElement>) => {
    event.currentTarget.setPointerCapture(event.pointerId);
    grip.current = { x: event.clientX - x, y: event.clientY - y };
  };
  const move = (event: PointerEvent) => {
    if (grip.current) onMove(event.clientX - grip.current.x, event.clientY - grip.current.y);
  };
  const end = () => {
    grip.current = null;
  };
  return (
    <button
      type="button"
      className="lb-scope-marker"
      data-kind={kind}
      data-tint={tint}
      title={label}
      aria-label={label}
      style={{ translate: `${x}px ${y}px` }}
      onPointerDown={start}
      onPointerMove={move}
      onPointerUp={end}
      onPointerCancel={end}
      onKeyDown={(event) => {
        const step = {
          ArrowUp: [0, -2],
          ArrowDown: [0, 2],
          ArrowLeft: [-2, 0],
          ArrowRight: [2, 0],
        }[event.key];
        if (!step) return;
        event.preventDefault();
        onMove(x + (step[0] ?? 0), y + (step[1] ?? 0));
      }}
    >
      <span>{children}</span>
    </button>
  );
}

function toTraces(
  params: ScopeParams,
  screen: Screen | null,
  palette: CanvasPalette,
  height: number,
): Trace[] {
  const row = height / ROWS;
  const sweeps = screen?.sweeps ?? [];
  // Oldest first is not needed: where traces overlap, the brightest is seen.
  return sweeps.flatMap((sweep, age) =>
    traceScales(params).flatMap(({ voltsPerDiv, position }, index): Trace[] => {
      const columns = sweep.channels[index];
      const token = TRACE_TOKENS[index];
      if (!columns || !token) return [];
      const color = palette[token];
      return [
        {
          columns,
          scale: row / voltsPerDiv,
          zero: height / 2 - position * row,
          color: [(color >> 16) / 255, ((color >> 8) & 255) / 255, (color & 255) / 255],
          brightness: age <= 1 ? 1 - 0.35 * age : 0.65 * (1 - age / (sweeps.length + 1)) ** 1.5,
        },
      ];
    }),
  );
}

/** Paler than the live traces, so that the two cannot be confused. */
function keptTraces(
  params: ScopeParams,
  kept: KeptTrace | null,
  palette: CanvasPalette,
  height: number,
  columns: number,
): Trace[] {
  if (!kept) return [];
  const row = height / ROWS;
  const middle = params.timeOffset;
  const reach = screenWidth(params) / 2;
  return CHANNELS.flatMap((key, index): Trace[] => {
    const { on, voltsPerDiv, position } = params.channels[key];
    const fitted = on ? fitTrace(kept, index, middle - reach, middle + reach, columns) : null;
    if (!fitted) return [];
    const color = palette[TRACE_TOKENS[index === 0 ? 0 : 1]];
    const pale = (shift: number) => 0.45 * (((color >> shift) & 255) / 255) + 0.55;
    return [
      {
        columns: fitted,
        scale: row / voltsPerDiv,
        zero: height / 2 - position * row,
        color: [pale(16), pale(8), pale(0)],
        brightness: 0.5,
      },
    ];
  });
}

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));
