import type { Controls } from '@livebench/module';
import type { App } from '../app.ts';
import type { TimeMark } from './timeline-marks.ts';
import { baseSpacing, formatTime, markLabel, rulerScale } from './timeline-scale.ts';
import type { TimelineView } from './timeline-view.ts';

/** Heights in pixels, from the top. */
const BAR = { top: 13, height: 3 };
const TICKS_TOP = BAR.top + BAR.height;
const LABELS_TOP = 29;
const OVERVIEW = { top: 47, height: 7 };
/** From here down, the pointer is on the overview. */
const OVERVIEW_ZONE = 43;

/** One notch of a mouse wheel is 100 to 120 pixels and changes the scale by about a sixth. */
const ZOOM_PER_PIXEL = 0.0014;
/** Pixels around a mark in which a press goes to it. */
const REACH = 6;
const LINE_HEIGHT = 16;

export const timelineGestures = [
  {
    id: 'timeline.zoom',
    title: 'Zoom the timeline',
    description: 'Shows a shorter or longer stretch of time, around the pointer.',
    group: 'Mouse on the timeline',
    kind: 'mouse' as const,
    area: 'timeline',
    defaults: ['Wheel', 'Mod+Wheel'],
  },
  {
    id: 'timeline.pan',
    title: 'Move along the timeline',
    description: 'Looks at an earlier or later stretch without going there.',
    group: 'Mouse on the timeline',
    kind: 'mouse' as const,
    area: 'timeline',
    defaults: ['Shift+Wheel', 'MiddleDrag', 'RightDrag'],
  },
];

type Drag =
  | { kind: 'time'; x: number }
  /** `scale` is how far the view moves with the pointer, in seconds per pixel. */
  | { kind: 'view'; x: number; start: number; scale: number };

interface Colors {
  past: string;
  future: string;
  present: string;
  tick: string;
  label: string;
  failure: string;
  behind: string;
  font: string;
}

/**
 * Draws the timeline and answers to the pointer. Works on a canvas, as it changes with every frame.
 * Frames stop coming when time stands still, so it also draws for what happens in the view itself.
 */
export class TimelineSurface {
  /** The time to read off: under the pointer while it is dragged, or else the present. */
  onTime: (time: number | null) => void = () => {};

  readonly #app: App;
  readonly #controls: Controls;
  readonly #view: TimelineView;
  readonly #canvas: HTMLCanvasElement;
  readonly #context: CanvasRenderingContext2D;
  #colors: Colors;
  #width = 0;
  #height = 0;
  #pointer: { x: number; y: number } | null = null;
  #drag: Drag | null = null;
  #drawnAt = 0;
  #next: number | null = null;

  constructor(app: App, canvas: HTMLCanvasElement, context: CanvasRenderingContext2D) {
    this.#app = app;
    this.#controls = app.controls;
    this.#view = app.timeline;
    this.#canvas = canvas;
    this.#context = context;
    this.#colors = readColors(canvas);
  }

  /** Returns a function that stops everything. */
  start(): () => void {
    const canvas = this.#canvas;
    const stop = new AbortController();
    const options = { signal: stop.signal };
    const resize = new ResizeObserver(() => {
      this.#view.resize(canvas.clientWidth);
      this.#draw();
    });
    resize.observe(canvas);
    const redraw = () => this.#redraw();
    const recolor = () => {
      this.#colors = readColors(canvas);
      redraw();
    };
    this.#view.onMove = redraw;
    const calm = matchMedia('(prefers-reduced-motion: reduce)');
    const setPace = () => {
      this.#view.instant = calm.matches;
    };
    setPace();
    calm.addEventListener('change', setPace, options);
    canvas.addEventListener('pointerdown', (event) => this.#press(event), options);
    canvas.addEventListener('pointermove', (event) => this.#move(event), options);
    canvas.addEventListener('pointerup', () => this.#release(), options);
    canvas.addEventListener('pointercancel', () => this.#release(), options);
    canvas.addEventListener(
      'pointerleave',
      () => {
        if (!this.#drag) this.#pointer = null;
        redraw();
      },
      options,
    );
    canvas.addEventListener('contextmenu', (event) => event.preventDefault(), options);
    canvas.addEventListener('wheel', (event) => this.#wheel(event), {
      ...options,
      passive: false,
    });
    const unsubscribe = [
      this.#app.core.frame.subscribe(redraw),
      this.#app.theme.subscribe(recolor),
      this.#app.materials.subscribe(recolor),
    ];
    return () => {
      this.#release();
      stop.abort();
      this.#view.onMove = () => {};
      if (this.#next !== null) cancelAnimationFrame(this.#next);
      this.#next = null;
      resize.disconnect();
      for (const end of unsubscribe) end();
    };
  }

  // --- Pointer ---

  #press(event: PointerEvent): void {
    const frame = this.#app.core.frame.get();
    if (!frame || this.#drag) return;
    // The keyboard stays with the bench.
    event.preventDefault();
    const { offsetX: x, offsetY: y } = event;
    const view = this.#view;
    view.stop();
    if (this.#controls.isGesture('timeline.pan', event)) {
      this.#drag = { kind: 'view', x, start: view.start, scale: -view.span / this.#width };
    } else if (event.button !== 0) {
      return;
    } else if (y >= OVERVIEW_ZONE) {
      const overview = this.#overview(frame);
      const time = overview.start + x * overview.scale;
      // Beside the window, the view first comes to the pointer.
      if (time < view.start || time > view.end) view.moveTo(time - view.span / 2);
      this.#drag = { kind: 'view', x, start: view.start, scale: overview.scale };
    } else {
      this.#app.transport.grab();
      this.#drag = { kind: 'time', x };
      const mark = this.#markAt(x, y);
      this.#app.transport.seek(mark?.time ?? this.#recordedAt(x));
    }
    this.#pointer = { x, y };
    this.#canvas.setPointerCapture(event.pointerId);
    this.#setCursor();
  }

  #move(event: PointerEvent): void {
    const { offsetX: x, offsetY: y } = event;
    this.#pointer = { x, y };
    const drag = this.#drag;
    if (drag?.kind === 'view') {
      this.#view.moveTo(drag.start + (x - drag.x) * drag.scale);
    } else if (drag && x !== drag.x) {
      // A press on a mark stays exact until the pointer really moves.
      drag.x = Number.NaN;
      this.#app.transport.seek(this.#recordedAt(x));
    }
    this.#setCursor();
  }

  #release(): void {
    const drag = this.#drag;
    this.#drag = null;
    if (drag?.kind === 'time') this.#app.transport.letGo();
    this.#setCursor();
  }

  #wheel(event: WheelEvent): void {
    event.preventDefault();
    if (!this.#app.core.frame.get() || this.#drag) return;
    const unit = event.deltaMode === WheelEvent.DOM_DELTA_LINE ? LINE_HEIGHT : 1;
    const across = event.deltaX * unit;
    const along = event.deltaY * unit;
    // A touchpad can move sideways by itself.
    if (this.#controls.isGesture('timeline.pan', event) || Math.abs(across) > Math.abs(along)) {
      this.#view.pan((across || along) / this.#width);
    } else if (this.#controls.isGesture('timeline.zoom', event)) {
      // Pinching a touchpad arrives as small turns of the wheel with Ctrl.
      const strength = event.ctrlKey && Math.abs(along) < 50 ? 6 : 1;
      const factor = Math.exp(along * strength * ZOOM_PER_PIXEL);
      const isRunning = this.#app.core.frame.get()?.playing;
      // While time runs, the present moment is what people look at.
      if (isRunning) this.#view.zoom(factor);
      else this.#view.zoom(factor, this.#zoomShare(event.offsetX));
    }
  }

  /** The pointer, or the present moment if the pointer is all but on it. */
  #zoomShare(x: number): number {
    const frame = this.#app.core.frame.get();
    const now = frame ? this.#view.shareOf(frame.time) : Number.NaN;
    return Math.abs(now * this.#width - x) < 2 * REACH ? now : x / this.#width;
  }

  #setCursor(): void {
    const drag = this.#drag;
    const isOverview = (this.#pointer?.y ?? 0) >= OVERVIEW_ZONE;
    const cursor = drag
      ? drag.kind === 'view'
        ? 'grabbing'
        : 'ew-resize'
      : isOverview
        ? 'grab'
        : 'ew-resize';
    this.#canvas.style.cursor = this.#app.core.frame.get() ? cursor : 'default';
    this.#redraw();
  }

  #recordedAt(x: number): number {
    const frame = this.#app.core.frame.get();
    const time = this.#view.timeAt(x / this.#width);
    return frame ? Math.min(frame.historyEnd, Math.max(frame.historyStart, time)) : time;
  }

  #markAt(x: number, y: number): TimeMark | null {
    if (y >= OVERVIEW_ZONE) return null;
    let nearest: TimeMark | null = null;
    let distance = REACH;
    for (const mark of this.#app.marks.all()) {
      const away = Math.abs(this.#xOf(mark.time) - x);
      if (away > distance) continue;
      nearest = mark;
      distance = away;
    }
    return nearest;
  }

  // --- Drawing ---

  #xOf(time: number): number {
    return this.#view.shareOf(time) * this.#width;
  }

  /** The strip with everything that is recorded, and what the ruler shows of it. */
  #overview({ historyStart, historyEnd }: { historyStart: number; historyEnd: number }) {
    const start = Math.min(historyStart, this.#view.start);
    const end = Math.max(historyEnd, this.#view.end);
    return { start, scale: (end - start) / this.#width };
  }

  /** Draws once with the next refresh of the screen, however often it is asked for. */
  #redraw(): void {
    this.#next ??= requestAnimationFrame(() => {
      this.#next = null;
      this.#draw();
      const hasTime = this.#app.core.frame.get() !== null;
      if (hasTime && (this.#drag || !this.#view.rests)) this.#redraw();
      // After a rest, a movement starts from now.
      else this.#drawnAt = 0;
    });
  }

  #draw(): void {
    const now = performance.now();
    const seconds = this.#drawnAt === 0 ? 1 / 60 : Math.min(0.1, (now - this.#drawnAt) / 1000);
    this.#drawnAt = now;
    this.#fit();
    this.#context.clearRect(0, 0, this.#width, this.#height);
    const frame = this.#app.core.frame.get();
    const isHeld = this.#drag !== null;
    if (isHeld && this.#drag?.kind === 'time') this.#scrollAtEdge(seconds);
    this.#view.advance(frame, seconds, { hold: isHeld });
    if (!frame || this.#width === 0) {
      this.onTime(null);
      return;
    }
    // Under the hand, time follows at once, even if working it out takes a moment.
    const heading = this.#drag?.kind === 'time' ? this.#app.transport.heading : null;
    const time = heading ?? frame.time;
    this.onTime(time);
    this.#drawRuler();
    this.#drawBar(time, frame.historyStart, frame.historyEnd);
    this.#drawOverview(time, frame);
    this.#drawMarks();
    this.#drawPresent(time);
    if (this.#pointer && !this.#drag) this.#drawPointer(this.#pointer);
  }

  /** Dragging past an end of the view takes it along, faster the farther out the pointer is. */
  #scrollAtEdge(seconds: number): void {
    const x = this.#pointer?.x ?? 0;
    const out = x < 0 ? x : Math.max(0, x - this.#width);
    if (out === 0) return;
    const pace = Math.sign(out) * Math.min(2, Math.abs(out) / 60);
    this.#view.moveTo(this.#view.start + pace * seconds * this.#view.span);
    const edge = this.#recordedAt(Math.min(this.#width, Math.max(0, x)));
    this.#app.transport.seek(edge);
  }

  #fit(): void {
    const canvas = this.#canvas;
    const ratio = window.devicePixelRatio;
    this.#width = canvas.clientWidth;
    this.#height = canvas.clientHeight;
    const width = Math.round(this.#width * ratio);
    const height = Math.round(this.#height * ratio);
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
    }
    this.#context.setTransform(ratio, 0, 0, ratio, 0, 0);
  }

  #drawRuler(): void {
    const context = this.#context;
    const view = this.#view;
    const { major, divisions, minor } = rulerScale(view.span, this.#width);
    const first = Math.max(0, Math.ceil(view.start / minor - 1e-6));
    const last = Math.floor(view.end / minor + 1e-6);
    context.textBaseline = 'top';
    context.font = `500 11px ${this.#colors.font}`;

    // The full time that all marks share stays in view when its own mark has left it.
    let free = 0;
    const start = Math.max(0, view.start);
    const leading = markLabel(start + 0.51 * major, major, view.end);
    if (!leading.full) {
      const spacing = baseSpacing(major);
      const base = Math.floor(start / spacing + 1e-6) * spacing;
      const text = formatTime(base, spacing);
      const next = this.#xOf(base + spacing);
      const width = context.measureText(text).width;
      const x = Math.min(2, next - width - 10);
      context.fillStyle = this.#colors.present;
      context.fillText(text, x, LABELS_TOP);
      free = x + width + 8;
    }
    for (let index = first; index <= last; index += 1) {
      const isMajor = index % divisions === 0;
      const x = Math.round(this.#xOf(index * minor)) + 0.5;
      context.fillStyle = isMajor ? this.#colors.label : this.#colors.tick;
      context.fillRect(x, TICKS_TOP, 1, isMajor ? 9 : 5);
      if (!isMajor) continue;
      const label = markLabel(index * minor, major, view.end);
      const width = context.measureText(label.text).width;
      const left = Math.max(2, x - width / 2);
      if (left < free || left + width > this.#width) continue;
      context.fillStyle = label.full ? this.#colors.present : this.#colors.label;
      context.fillText(label.text, left, LABELS_TOP);
      free = left + width + 8;
    }
  }

  /** What lies after the present has happened before and will replay the same way. */
  #drawBar(time: number, start: number, end: number): void {
    const context = this.#context;
    const inView = (moment: number) => Math.min(this.#width, Math.max(0, this.#xOf(moment)));
    const [from, now, to] = [inView(start), inView(time), inView(end)];
    context.fillStyle = this.#colors.past;
    context.fillRect(from, BAR.top, now - from, BAR.height);
    context.fillStyle = this.#colors.future;
    context.fillRect(now, BAR.top, to - now, BAR.height);
  }

  #drawOverview(time: number, history: { historyStart: number; historyEnd: number }): void {
    const context = this.#context;
    const { start, scale } = this.#overview(history);
    const xOf = (moment: number) => (moment - start) / scale;
    const middle = OVERVIEW.top + OVERVIEW.height / 2;
    const line = (from: number, to: number) => context.fillRect(from, middle - 1, to - from, 2);
    context.fillStyle = this.#colors.future;
    line(xOf(history.historyStart), xOf(history.historyEnd));
    context.fillStyle = this.#colors.past;
    line(xOf(history.historyStart), xOf(time));

    const width = Math.max(10, this.#view.span / scale);
    const centre = xOf(this.#view.start + this.#view.span / 2);
    const left = Math.min(this.#width - width, Math.max(0, centre - width / 2));
    const isHeld = this.#drag?.kind === 'view';
    context.strokeStyle = isHeld ? this.#colors.present : this.#colors.label;
    context.lineWidth = 1;
    context.beginPath();
    context.roundRect(left + 0.5, OVERVIEW.top + 0.5, width - 1, OVERVIEW.height - 1, 2.5);
    context.stroke();
    for (const mark of this.#app.marks.all()) {
      context.fillStyle = mark.kind === 'failure' ? this.#colors.failure : this.#colors.present;
      context.fillRect(xOf(mark.time) - 0.5, OVERVIEW.top + 2, 1, OVERVIEW.height - 4);
    }
  }

  /** A diamond for a change, a cross for a part that failed. */
  #drawMarks(): void {
    const context = this.#context;
    for (const mark of this.#app.marks.all()) {
      const x = this.#xOf(mark.time);
      if (x < -5 || x > this.#width + 5) continue;
      const y = BAR.top + BAR.height / 2;
      context.beginPath();
      if (mark.kind === 'change') {
        context.moveTo(x, y - 4.5);
        context.lineTo(x + 4.5, y);
        context.lineTo(x, y + 4.5);
        context.lineTo(x - 4.5, y);
        context.closePath();
        context.fillStyle = this.#colors.behind;
        context.fill();
        context.strokeStyle = this.#colors.present;
        context.lineWidth = 1.5;
      } else {
        context.moveTo(x - 4, y - 4);
        context.lineTo(x + 4, y + 4);
        context.moveTo(x + 4, y - 4);
        context.lineTo(x - 4, y + 4);
        context.strokeStyle = this.#colors.failure;
        context.lineWidth = 2.5;
      }
      context.stroke();
    }
  }

  #drawPresent(time: number): void {
    const context = this.#context;
    const x = this.#xOf(time);
    context.fillStyle = this.#colors.present;
    if (x < 0 || x > this.#width) {
      // An arrow at the edge says where the present went.
      const [edge, inward] = x < 0 ? [2, 1] : [this.#width - 2, -1];
      context.beginPath();
      context.moveTo(edge, 6);
      context.lineTo(edge + 6 * inward, 1);
      context.lineTo(edge + 6 * inward, 11);
      context.fill();
      return;
    }
    context.fillRect(x - 1, 2, 2, LABELS_TOP - 4);
    context.beginPath();
    context.moveTo(x - 5.5, 0);
    context.lineTo(x + 5.5, 0);
    context.lineTo(x + 5.5, 5);
    context.lineTo(x, 11);
    context.lineTo(x - 5.5, 5);
    context.fill();
  }

  /** Says which moment is under the pointer, or what happened there. */
  #drawPointer({ x, y }: { x: number; y: number }): void {
    if (y >= OVERVIEW_ZONE || x < 0 || x > this.#width) return;
    const context = this.#context;
    const mark = this.#markAt(x, y);
    const at = mark ? this.#xOf(mark.time) : this.#xOf(this.#recordedAt(x));
    const time = formatTime(mark?.time ?? this.#recordedAt(x), this.#view.step.get() / 20);
    const text = mark ? `${mark.label} · ${time}` : time;
    context.fillStyle = this.#colors.label;
    context.fillRect(at - 0.5, 0, 1, LABELS_TOP - 2);
    context.font = `600 11px ${this.#colors.font}`;
    const width = context.measureText(text).width;
    // Beside the pointer, on the side with more room.
    const left = at + 10 + width > this.#width ? at - 8 - width : at + 8;
    // Light like the present and not like a label, so that it is not taken for a mark of the ruler.
    context.fillStyle = mark?.kind === 'failure' ? this.#colors.failure : this.#colors.present;
    context.beginPath();
    context.roundRect(left - 4, LABELS_TOP - 3, width + 8, 16, 3);
    context.fill();
    context.fillStyle = this.#colors.behind;
    context.fillText(text, left, LABELS_TOP);
  }
}

function readColors(canvas: HTMLCanvasElement): Colors {
  const style = getComputedStyle(canvas);
  const color = (token: string) => style.getPropertyValue(`--${token}`);
  return {
    past: color('accent'),
    future: color('line-strong'),
    present: color('ink'),
    tick: color('line-strong'),
    label: color('ink-3'),
    failure: color('failure'),
    behind: color('glass'),
    font: color('font-label'),
  };
}
