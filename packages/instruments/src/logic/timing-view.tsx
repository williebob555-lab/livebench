import { LOGIC_INPUTS } from '@livebench/catalog';
import type { Frame, ScopeScreen } from '@livebench/protocol';
import { type CanvasPalette, formatQuantity, readCanvasPalette } from '@livebench/ui';
import { type PointerEvent, useEffect, useRef, useState } from 'react';
import { usesBus } from '../scope/bus.ts';
import { css, drawLane, LANE, symbolBoxes } from '../shared/lane.ts';
import { Marker } from '../shared/marker.tsx';
import { useFrames } from '../shared/use-instrument.ts';
import { CHANGES, HIGH, LOW, numberRuns, pulseAt, screenLevels, UNKNOWN } from './levels.ts';
import {
  COLUMNS_ACROSS,
  type InputId,
  inputIndex,
  type LogicParams,
  numberInputs,
  serialInputs,
  shownInputs,
} from './params.ts';

/** Of its 800 by 480 display, the part with the diagram. */
export const DIAGRAM = { left: 62, top: 30, width: 730, height: 400 };
/** For the scale of time along the top. */
const SCALE = 22;
/** For each line of text below the inputs. */
const TEXT_LANE = 34;

const colorOf = (id: InputId) =>
  Number.parseInt((LOGIC_INPUTS[inputIndex(id)]?.color ?? '#ffffff').slice(1), 16);

/** Where everything goes, from the top, in pixels of the display. */
export function layout(p: LogicParams) {
  const inputs = shownInputs(p);
  const texts = [...(p.numberOn ? ['number'] : []), ...(usesBus(p) ? ['serial'] : [])];
  const room = DIAGRAM.height - SCALE - texts.length * TEXT_LANE;
  // A single input would look lost in a lane that fills the screen.
  const pitch = Math.min(room / inputs.length, 90);
  const below = SCALE + pitch * inputs.length;
  return {
    pitch,
    inputs: inputs.map((id, index) => ({ id, middle: SCALE + pitch * (index + 0.5) })),
    texts: texts.map((id, index) => ({ id, middle: below + TEXT_LANE * (index + 0.5) })),
  };
}

interface TimingViewProps {
  params: LogicParams;
  readScreen(frame: Frame | null): ScopeScreen | null;
  /** Reports how many columns of pixels there are to fill. */
  onColumns(columns: number): void;
  onTurn(label: string, changes: Record<string, number>): void;
  onZoomTime(steps: number): void;
}

/** The timing diagram: a lane for each input, with what they say together below. */
export function TimingView(props: TimingViewProps) {
  const { params, readScreen, onColumns, onTurn, onZoomTime } = props;
  const plot = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const [size, setSize] = useState({ width: 0, height: 0, ratio: 1 });
  const palette = useRef<CanvasPalette | null>(null);
  const pointer = useRef<{ x: number; y: number } | null>(null);
  const lastFrame = useRef<Frame | null>(null);
  /** When the newest drawing began, and whether it is the same one as in the frame before. */
  const newest = useRef<{ from: number | null; again: boolean }>({ from: null, again: false });
  const redraw = useRef<(frame: Frame | null) => void>(() => {});

  useEffect(() => {
    const element = plot.current;
    if (!element) return;
    palette.current = readCanvasPalette(element);
    const observer = new ResizeObserver(([entry]) => {
      if (!entry) return;
      const { width, height } = entry.contentRect;
      setSize({ width, height, ratio: window.devicePixelRatio });
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  const { width, height, ratio } = size;
  const columns = Math.round(width * ratio);
  useEffect(() => {
    if (columns > 0) onColumns(columns);
  }, [columns]);

  redraw.current = (frame) => {
    const isNew = frame !== lastFrame.current;
    lastFrame.current = frame;
    const context = canvas.current?.getContext('2d');
    if (!context || !palette.current || width === 0) return;
    // From here on a unit is a pixel of the display.
    const scale = columns / DIAGRAM.width;
    context.setTransform(scale, 0, 0, scale, 0, 0);
    const screen = readScreen(frame);
    const from = screen?.sweeps[0]?.from ?? null;
    if (isNew) newest.current = { from, again: from !== null && from === newest.current.from };
    // A drawing that begins and ends between two frames would only flicker while in progress.
    draw(context, palette.current, params, screen, !newest.current.again, pointer.current);
  };
  useFrames((frame) => redraw.current(frame));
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
      const pixels = event.deltaMode === WheelEvent.DOM_DELTA_PIXEL;
      rest += pixels ? event.deltaY / 100 : event.deltaY / 3;
      const steps = Math.trunc(rest);
      rest -= steps;
      if (steps !== 0) zoom.current(steps);
    };
    element?.addEventListener('wheel', onWheel, { passive: false });
    return () => element?.removeEventListener('wheel', onWheel);
  }, []);

  const point = (at: { x: number; y: number } | null) => {
    pointer.current = at;
    redraw.current(lastFrame.current);
  };
  const onPointerMove = (event: PointerEvent<HTMLDivElement>) => {
    const box = event.currentTarget.getBoundingClientRect();
    const scale = DIAGRAM.width / box.width;
    point({ x: (event.clientX - box.left) * scale, y: (event.clientY - box.top) * scale });
  };

  const column = width / COLUMNS_ACROSS;
  const triggerX = width / 2 - (params.timeOffset / params.secondsPerDiv) * column;
  return (
    <div
      className="lb-scope-plot"
      ref={plot}
      onPointerMove={onPointerMove}
      onPointerLeave={() => point(null)}
    >
      <canvas ref={canvas} width={columns} height={Math.round(height * ratio)} />
      {width > 0 && (
        <Marker
          kind="time"
          label="Trigger point. Drag it to see more before or after."
          x={Math.min(width, Math.max(0, triggerX))}
          y={0}
          onMove={(x) =>
            onTurn('Set horizontal position', {
              timeOffset: ((width / 2 - x) / column) * params.secondsPerDiv,
            })
          }
        >
          T
        </Marker>
      )}
      {width > 0 &&
        params.cursors &&
        (['cursorA', 'cursorB'] as const).map((id) => (
          <Marker
            key={id}
            kind="cursor-time"
            label={`Cursor ${id.slice(-1)}`}
            x={width / 2 + params[id] * column}
            y={0}
            onMove={(x) => {
              const divisions = Math.round(((x - width / 2) / column) * 50) / 50;
              const limit = COLUMNS_ACROSS / 2;
              onTurn('Move cursor', { [id]: Math.min(limit, Math.max(-limit, divisions)) });
            }}
          >
            {id.slice(-1)}
          </Marker>
        ))}
    </div>
  );
}

function draw(
  context: CanvasRenderingContext2D,
  palette: CanvasPalette,
  p: LogicParams,
  screen: ScopeScreen | null,
  finished: boolean,
  pointer: { x: number; y: number } | null,
) {
  const { width, height } = DIAGRAM;
  const places = layout(p);
  context.clearRect(0, 0, width, height);
  drawScale(context, palette, p);
  if (!screen) return;

  const levels = screenLevels(screen, p.logicLevel, finished);
  const count = screen.columns;
  const step = width / count;
  const reach = places.pitch * 0.32;
  for (const { id, middle } of places.inputs) {
    const own = levels[inputIndex(id)];
    if (own?.some((level) => level !== UNKNOWN)) {
      drawInput(context, own, step, middle - reach, middle + reach, colorOf(id));
    } else if (!p.connected[inputIndex(id)]) {
      context.font = `500 13px ${fontOf(context)}`;
      context.fillStyle = css(palette['ink-2'], 0.55);
      context.textAlign = 'left';
      context.fillText('not connected', 10, middle + 4);
    }
  }

  for (const { id, middle } of places.texts) {
    context.fillStyle = css(LANE, 0.82);
    context.fillRect(0, middle - TEXT_LANE / 2, width, TEXT_LANE);
    const color = id === 'number' ? palette.ink : colorOf(serialInputs(p).at(-1) ?? 'd0');
    const surface = {
      context,
      left: 0,
      right: width,
      middle,
      half: 12,
      px: 1,
      color,
      ink: palette.ink,
    };
    if (id === 'number') {
      const bits = numberInputs(p).map((input) => levels[inputIndex(input)] ?? new Uint8Array());
      const runs = numberRuns(bits).map(({ from, to, value }) => ({
        from: from * step,
        to: to * step,
        color,
        wordings: [numberText(value, bits.length, p.numberFormat)],
      }));
      drawLane(surface, runs);
      continue;
    }
    const sweep = screen.sweeps.find(({ complete }) => complete) ?? screen.sweeps[0];
    if (!sweep) continue;
    const colors = {
      data: color,
      name: 0x6fe3ff,
      fault: palette.danger,
      other: palette['ink-2'],
    };
    const toX = (t: number) => ((t - sweep.from) / (sweep.to - sweep.from)) * width;
    drawLane(surface, symbolBoxes(screen.symbols, p, colors, toX));
  }

  const under =
    pointer && places.inputs.find(({ middle }) => Math.abs(pointer.y - middle) < places.pitch / 2);
  const own = under && levels[inputIndex(under.id)];
  if (pointer && own) drawPulse(context, palette, p, own, step, pointer.x, under.middle);
}

/** A line for each division, with the time since the trigger on every second one. */
function drawScale(context: CanvasRenderingContext2D, palette: CanvasPalette, p: LogicParams) {
  const { width, height } = DIAGRAM;
  context.lineWidth = 1;
  context.font = `500 12px ${fontOf(context)}`;
  context.textBaseline = 'alphabetic';
  const trigger = width / 2 - (p.timeOffset / screenSeconds(p)) * width;
  for (let division = 0; division <= COLUMNS_ACROSS; division += 1) {
    const x = (division / COLUMNS_ACROSS) * width;
    context.strokeStyle = css(palette['bench-grid'], 0.45);
    context.beginPath();
    context.moveTo(x, SCALE - 4);
    context.lineTo(x, height);
    context.stroke();
    // The marker of the trigger covers its own time, which is 0.
    if (division % 2 === 0 || Math.abs(x - trigger) < 30) continue;
    const time = (division - COLUMNS_ACROSS / 2) * p.secondsPerDiv + p.timeOffset;
    context.fillStyle = css(palette['ink-2']);
    context.textAlign = 'center';
    context.fillText(formatQuantity(Number(time.toPrecision(6)), 's', 4), x, SCALE - 9);
  }
  if (trigger < 0 || trigger > width) return;
  context.strokeStyle = css(0x0a9cff, 0.9);
  context.setLineDash([4, 4]);
  context.beginPath();
  context.moveTo(trigger, 0);
  context.lineTo(trigger, height);
  context.stroke();
  context.setLineDash([]);
}

const screenSeconds = (p: LogicParams) => p.secondsPerDiv * COLUMNS_ACROSS;

/** High is filled, so that it stands out from low without counting lines. */
function drawInput(
  context: CanvasRenderingContext2D,
  levels: Uint8Array,
  step: number,
  top: number,
  bottom: number,
  color: number,
) {
  const line = new Path2D();
  const high = new Path2D();
  const busy = new Path2D();
  let from = 0;
  let drawing = false;
  for (let to = 1; to <= levels.length; to += 1) {
    const level = levels[from] as number;
    if (to < levels.length && levels[to] === level) continue;
    const [left, right] = [from * step, to * step];
    if (level === UNKNOWN) {
      drawing = false;
    } else if (level === CHANGES) {
      // One edge has the width of a line. Several beside each other are a blur.
      if (to - from <= 2) {
        const x = (left + right) / 2;
        const before = levels[from - 1] === HIGH ? top : bottom;
        const after = levels[to] === HIGH ? top : bottom;
        // Both levels, even if it is back where it was: a pulse too short to be resolved.
        line.moveTo(x, before);
        line.lineTo(x, before === after ? top + bottom - before : after);
        line.moveTo(x, after);
      } else {
        busy.rect(left, top, right - left, bottom - top);
        line.moveTo(right, levels[to] === HIGH ? top : bottom);
      }
      drawing = true;
    } else {
      const y = level === LOW ? bottom : top;
      const start = drawing ? left - step / 2 : left;
      if (level === HIGH) high.rect(start, top, right - start + step / 2, bottom - top);
      line.moveTo(start, y);
      line.lineTo(right + step / 2, y);
      drawing = true;
    }
    from = to;
  }
  context.fillStyle = css(color, 0.2);
  context.fill(high);
  context.fillStyle = css(color, 0.62);
  context.fill(busy);
  context.strokeStyle = css(color);
  context.lineWidth = 1.8;
  context.lineCap = 'square';
  context.stroke(line);
  context.lineCap = 'butt';
}

/** How long the pulse under the pointer lasts. */
function drawPulse(
  context: CanvasRenderingContext2D,
  palette: CanvasPalette,
  p: LogicParams,
  levels: Uint8Array,
  step: number,
  x: number,
  middle: number,
) {
  const pulse = pulseAt(levels, Math.min(levels.length - 1, Math.max(0, Math.floor(x / step))));
  if (!pulse) return;
  const seconds = screenSeconds(p) / levels.length;
  const time = (columns: number) => formatQuantity(columns * seconds, 's');
  const [from, to] = [pulse.from * step, pulse.to * step];
  const end = pulse.next === null ? null : pulse.next * step;
  context.strokeStyle = css(palette.ink);
  context.lineWidth = 1.4;
  context.beginPath();
  for (const [a, b] of [[from, to], ...(end === null ? [] : [[to, end]])] as [number, number][]) {
    context.moveTo(a, middle - 5);
    context.lineTo(a, middle + 5);
    context.moveTo(a, middle);
    context.lineTo(b, middle);
    context.moveTo(b, middle - 5);
    context.lineTo(b, middle + 5);
  }
  context.stroke();

  const words = [`${pulse.high ? 'High' : 'Low'} for about ${time(pulse.to - pulse.from)}`];
  if (pulse.next !== null) {
    const period = pulse.next - pulse.from;
    words.push(
      `period ${time(period)}`,
      formatQuantity(1 / (period * seconds), 'Hz'),
      `high ${Math.round((100 * (pulse.high ? pulse.to - pulse.from : pulse.next - pulse.to)) / period)}\u202f%`,
    );
  }
  const text = words.join('  ·  ');
  context.font = `600 13px ${fontOf(context)}`;
  const room = context.measureText(text).width + 16;
  const left = Math.min(DIAGRAM.width - room - 2, Math.max(2, (from + (end ?? to) - room) / 2));
  const top = middle + 9 + 22 > DIAGRAM.height ? middle - 31 : middle + 9;
  context.fillStyle = css(LANE, 0.94);
  context.strokeStyle = css(palette['ink-2'], 0.6);
  context.lineWidth = 1;
  context.beginPath();
  context.roundRect(left, top, room, 22, 4);
  context.fill();
  context.stroke();
  context.fillStyle = css(palette.ink);
  context.textAlign = 'left';
  context.fillText(text, left + 8, top + 15.5);
}

const fontOf = (context: CanvasRenderingContext2D) => getComputedStyle(context.canvas).fontFamily;

export function numberText(
  value: number,
  bits: number,
  format: LogicParams['numberFormat'],
): string {
  if (format === 'decimal') return String(value);
  if (format === 'binary') return value.toString(2).padStart(bits, '0');
  return value
    .toString(16)
    .toUpperCase()
    .padStart(Math.ceil(bits / 4), '0');
}
