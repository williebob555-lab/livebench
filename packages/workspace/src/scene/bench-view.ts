import 'pixi.js/unsafe-eval';
import type { Catalog, Point } from '@livebench/catalog';
import { type CircuitDocument, type Endpoint, type Part, partToBench } from '@livebench/document';
import type { LiveCircuit } from '@livebench/module';
import type { Frame } from '@livebench/protocol';
import { type CanvasPalette, readCanvasPalette } from '@livebench/ui';
import { Application, Container, Sprite, Text } from 'pixi.js';
import { noteBox, slideHandle } from '../hit.ts';
import { FlowClock, type Motion, type Scales, ScaleTracker } from '../live/flow.ts';
import { describeReading, LiveReadings, type Reading, swingOf } from '../live/readings.ts';
import { stripAt } from '../wiring/boards.ts';
import type { Landing } from '../wiring/edits.ts';
import {
  type Box,
  endpointId,
  placedTerminals,
  simplifyPath,
  symbolOf,
  wirePath,
} from '../wiring/geometry.ts';
import { Camera, DEFAULT_SCALE } from './camera.ts';
import { GridLayer } from './grid.ts';
import { detailFor, solderJoint } from './part-textures.ts';
import { FONT, PartView } from './part-view.ts';
import { roundCorners } from './polyline.ts';
import { type Ribbon, RibbonLayer, type RibbonState } from './ribbons.ts';
import { Shapes } from './shapes.ts';

const CORNER = 0.8;
const WIRE_HALF_WIDTH = 0.105;
/** Seconds the pointer rests on a part before its case turns to glass, and how long that takes. */
const REST = 0.18;
const FADE = 0.16;
/** Seconds without zooming until parts are painted for the new size. */
const SETTLED = 0.12;
const READOUT_INTERVAL = 0.12;
/** Fluttering this many times a second is still seen as movement. */
const VISIBLE_SHAKE = 7;
/** In metres. Small movements are shown larger than they are. */
const FULL_EXCURSION = 4e-4;
const VOLTAGE_FLOOR = 1e-3;
const CURRENT_FLOOR = 1e-9;

export interface ViewOptions {
  voltage: boolean;
  current: boolean;
  heat: boolean;
  values: boolean;
  /** Schematic symbols instead of the parts themselves. */
  symbols: boolean;
  /** Which way the marks move: with conventional current or with the electrons. */
  flow: 'conventional' | 'electrons';
  reducedMotion: boolean;
}

/** Things the user is in the middle of doing. Drawn over the circuit, never part of it. */
export interface Overlay {
  /** The wire being drawn, with its corners. */
  wire?: { points: Point[]; joins: boolean } | undefined;
  /** Terminals that will connect if the parts are dropped here. */
  landings?: readonly Landing[] | undefined;
  /** Strips of breadboards that what is being moved would be plugged into. */
  strips?: { board: Part; strip: number }[] | undefined;
  /** Where a held probe makes contact. */
  contact?: Point | undefined;
  /** Selection rectangle. */
  box?: Box | undefined;
}

type RibbonSource =
  | { kind: 'wire'; wire: string }
  | {
      kind: 'conductor';
      part: string;
      from: string;
      to: string | undefined;
      covered: [number, number] | undefined;
    };

interface Row extends RibbonState {
  source: RibbonSource;
  motion: Motion;
}

/** Draws one circuit and what the simulation says about it. Knows nothing about editing. */
export class BenchView {
  readonly camera = new Camera();
  readonly #app: Application;
  readonly #catalog: Catalog;
  readonly #world = new Container();
  readonly #grid = new GridLayer();
  readonly #ribbons = new RibbonLayer();
  readonly #boards = new Container();
  /** Drawn on the boards, under the parts. */
  readonly #strips = new Shapes();
  readonly #heat = new Container();
  readonly #bodies = new Container();
  readonly #shadows = new Container();
  readonly #covers = new Container();
  readonly #joints = new Container();
  readonly #marks = new Shapes();
  readonly #lights = new Container();
  readonly #texts = new Container();
  readonly #notes = new Container();
  readonly #tags = new Container();
  readonly #outlines = new Shapes();
  readonly #overlayMarks = new Shapes();
  readonly #parts = new Map<string, PartView>();
  /** Parts such as relays that are in their second position. */
  readonly #switchedOn = new Set<string>();
  /** How far the inside of a part shows, for those where it does. Outlives a part's view. */
  readonly #insides = new Map<string, number>();
  readonly #motions = new Map<string, Motion>();
  readonly #tagTexts = new Map<number, Text>();
  readonly #clock = new FlowClock();
  readonly #voltagePeak = new ScaleTracker(VOLTAGE_FLOOR);
  readonly #currentPeak = new ScaleTracker(CURRENT_FLOOR);

  #palette: CanvasPalette;
  #document: CircuitDocument | null = null;
  #rows: Row[] = [];
  #readings: LiveReadings | null = null;
  #frame: Frame | null = null;
  #options: ViewOptions = {
    voltage: true,
    current: true,
    heat: true,
    values: false,
    symbols: false,
    flow: 'conventional',
    reducedMotion: false,
  };
  #selection: ReadonlySet<string> = new Set();
  #hovered: string | null = null;
  #hoveredEnd: string | null = null;
  #rested = 0;
  #shake = 0;
  /** Seconds since the camera moved, until every part is painted for the new zoom. */
  #sinceZoom = Number.POSITIVE_INFINITY;
  #faulty: { parts: ReadonlySet<string>; nets: ReadonlySet<number> } = {
    parts: new Set(),
    nets: new Set(),
  };
  #overlay: Overlay = {};
  #sinceReadout = 0;
  #flight: {
    from: Camera['centre'];
    fromScale: number;
    to: Point;
    scale: number;
    t: number;
  } | null = null;
  #dirty = true;
  #cameraMoved = true;

  /** Called when the view has moved, so that other layers can follow. */
  onCamera: (camera: Camera) => void = () => {};
  /** Called when the display scales change, for the legend. */
  onScales: (scales: Scales) => void = () => {};
  scales: Scales = { voltage: 1, current: 1e-3 };

  static async create(host: HTMLElement, catalog: Catalog): Promise<BenchView> {
    const app = new Application();
    await app.init({
      preference: 'webgl',
      antialias: true,
      autoDensity: true,
      resolution: window.devicePixelRatio,
      width: Math.max(1, host.clientWidth),
      height: Math.max(1, host.clientHeight),
      backgroundAlpha: 1,
      autoStart: false,
      sharedTicker: false,
      eventMode: 'none',
    });
    // Text is drawn once, so the fonts have to be there first.
    await Promise.all(
      [400, 650].map((weight) => document.fonts.load(`${weight} 16px "Inter Variable"`)),
    );
    host.append(app.canvas);
    return new BenchView(app, catalog);
  }

  private constructor(app: Application, catalog: Catalog) {
    this.#app = app;
    this.#catalog = catalog;
    this.#palette = readCanvasPalette();
    this.#world.addChild(
      this.#boards,
      this.#strips.graphics,
      this.#shadows,
      this.#ribbons.shadow,
      this.#heat,
      this.#outlines.graphics,
      this.#bodies,
      this.#ribbons.mesh,
      this.#covers,
      this.#joints,
      this.#marks.graphics,
      this.#lights,
      this.#notes,
      this.#texts,
      this.#tags,
      this.#overlayMarks.graphics,
    );
    app.stage.addChild(this.#grid.mesh, this.#world);
    this.camera.resize(app.screen.width, app.screen.height);
    this.setTheme(true);
  }

  get canvas(): HTMLCanvasElement {
    return this.#app.canvas;
  }

  destroy(): void {
    this.#app.destroy({ removeView: true }, { children: true });
  }

  resize(width: number, height: number): void {
    if (width < 1 || height < 1) return;
    this.#app.renderer.resolution = window.devicePixelRatio;
    this.#app.renderer.resize(width, height);
    this.camera.resize(width, height);
    this.cameraChanged();
  }

  /** Reads the colours of the current theme again. */
  setTheme(dark: boolean): void {
    this.#palette = readCanvasPalette();
    const palette = this.#palette;
    this.#app.renderer.background.color = palette.bench;
    this.#grid.setColors(palette.bench, palette['bench-grid'], dark);
    this.#ribbons.setStyle(
      {
        negative: palette['voltage-negative'],
        zero: palette['voltage-zero'],
        positive: palette['voltage-positive'],
        idle: palette['ink-3'],
        edge: palette['wire-edge'],
        core: palette['wire-core'],
        emphasis: palette.accent,
        danger: palette.danger,
      },
      dark,
    );
    this.#lights.blendMode = dark ? 'add' : 'normal';
    for (const view of this.#parts.values()) view.destroy();
    this.#parts.clear();
    const document = this.#document;
    this.#document = null;
    if (document) this.setDocument(document);
    this.cameraChanged();
  }

  setOptions(options: ViewOptions): void {
    this.#options = options;
    this.cameraChanged();
    this.#applyFrame(0);
  }

  setLive(live: LiveCircuit | null): void {
    this.#readings = live && new LiveReadings(live, this.#catalog);
    this.#frame = null;
    this.#voltagePeak.reset();
    this.#currentPeak.reset();
    this.#clearTags();
    this.#applyFrame(0);
  }

  get readings(): LiveReadings | null {
    return this.#readings;
  }

  get frame(): Frame | null {
    return this.#frame;
  }

  setFaulty(parts: ReadonlySet<string>, nets: ReadonlySet<number>): void {
    this.#faulty = { parts, nets };
    this.#applyFrame(0);
    this.#drawOutlines();
  }

  setSelection(selection: ReadonlySet<string>): void {
    this.#selection = selection;
    this.#refreshEmphasis();
  }

  /** `end` is set while the pointer is on a terminal or junction. */
  setHover(id: string | null, end: Endpoint | null): void {
    const endKey = end && endpointId(end);
    if (id !== this.#hovered) this.#rested = 0;
    if (id === this.#hovered && endKey === this.#hoveredEnd) return;
    this.#hovered = id;
    this.#hoveredEnd = endKey;
    this.#refreshEmphasis();
    this.#drawMarks();
  }

  setOverlay(overlay: Overlay): void {
    this.#overlay = overlay;
    this.#drawStrips();
    this.#drawOverlay();
  }

  setDocument(document: CircuitDocument): void {
    if (document === this.#document) return;
    this.#document = document;
    for (const [id, view] of this.#parts) {
      if (document.parts[id] === view.part) continue;
      view.destroy();
      this.#parts.delete(id);
    }
    for (const part of Object.values(document.parts)) {
      const definition = this.#catalog.get(part.type);
      // Instruments are drawn by their own front panel, in a layer above this one.
      if (!definition || definition.face || this.#parts.has(part.id)) continue;
      this.#addPart(new PartView(part, definition, this.#palette, this.#switchedOn.has(part.id)));
    }
    this.#buildRibbons(document);
    this.#drawNotes(document);
    this.#drawMarks();
    this.#clearTags();
    this.cameraChanged();
    this.#applyFrame(0);
  }

  #addPart(view: PartView): void {
    view.setResolution(this.#textResolution());
    view.setDetail(detailFor(this.camera.scale * window.devicePixelRatio));
    view.onRepaint = () => {
      this.#dirty = true;
    };
    const { id } = view.part;
    view.setInside(this.#insides.get(id) ?? (this.#options.symbols ? 1 : 0));
    this.#parts.set(view.part.id, view);
    this.#shadows.addChild(view.shadow);
    (view.definition.board ? this.#boards : this.#bodies).addChild(view.body);
    this.#covers.addChild(view.cover);
    this.#heat.addChild(view.heat);
    this.#lights.addChild(view.light);
    this.#texts.addChild(view.text);
  }

  #buildRibbons(document: CircuitDocument): void {
    const ribbons: Ribbon[] = [];
    const rows: Row[] = [];
    const add = (ribbon: Ribbon, key: string, source: RibbonSource) => {
      if (ribbon.points.length < 2) return;
      let motion = this.#motions.get(key);
      if (!motion) {
        motion = { phase: 0, flow: 0, swing: 0 };
        this.#motions.set(key, motion);
      }
      ribbons.push(ribbon);
      rows.push({
        source,
        motion,
        start: null,
        end: 0,
        startSwing: 0,
        endSwing: 0,
        phase: 0,
        flow: 0,
        swing: 0,
        emphasis: 0,
        faulty: false,
        covered: source.kind === 'conductor' ? source.covered : undefined,
        inside: 0,
      });
    };
    for (const wire of Object.values(document.wires)) {
      const path = wirePath(document, this.#catalog, wire);
      if (!path) continue;
      add({ points: roundCorners(simplifyPath(path), CORNER), isWire: true }, wire.id, {
        kind: 'wire',
        wire: wire.id,
      });
    }
    for (const [id, view] of this.#parts) {
      view.conductors.forEach(({ ribbon, from, to, covered }, index) => {
        add(ribbon, `${id}#${index}`, { kind: 'conductor', part: id, from, to, covered });
      });
    }
    for (const row of rows) {
      if (row.source.kind === 'conductor') {
        row.inside = this.#parts.get(row.source.part)?.inside ?? 0;
      }
    }
    this.#rows = rows;
    this.#ribbons.setRibbons(ribbons);
    this.#refreshEmphasis();
  }

  // Camera

  cameraChanged(): void {
    this.#cameraMoved = true;
    this.#dirty = true;
  }

  /** Moves the view smoothly, or at once if the user prefers less motion. */
  flyTo(view: { centre: Point; scale: number }): void {
    const { centre, scale } = this.camera;
    this.#flight = {
      from: centre,
      fromScale: scale,
      to: view.centre,
      scale: view.scale,
      t: this.#options.reducedMotion ? 1 : 0,
    };
    this.#dirty = true;
  }

  stopFlight(): void {
    this.#flight = null;
  }

  #fly(seconds: number): void {
    const flight = this.#flight;
    if (!flight) return;
    flight.t = Math.min(1, flight.t + seconds / 0.28);
    const eased = 1 - (1 - flight.t) ** 3;
    this.camera.scale = flight.fromScale * (flight.scale / flight.fromScale) ** eased;
    this.camera.centre = {
      x: flight.from.x + (flight.to.x - flight.from.x) * eased,
      y: flight.from.y + (flight.to.y - flight.from.y) * eased,
    };
    if (flight.t === 1) this.#flight = null;
    this.cameraChanged();
  }

  #textResolution(): number {
    const wanted = (this.camera.scale / DEFAULT_SCALE) * window.devicePixelRatio;
    return [1, 1.5, 2, 3, 4, 6].find((step) => step >= wanted) ?? 6;
  }

  #applyCamera(): void {
    const { camera } = this;
    const { scale } = camera;
    const origin = camera.toBench({ x: 0, y: 0 });
    this.#world.scale.set(scale);
    this.#world.position.set(-origin.x * scale, -origin.y * scale);
    this.#grid.setView(camera.width, camera.height, origin.x, origin.y, scale);
    // Wires never get thinner than they can be seen.
    this.#ribbons.setView(Math.max(WIRE_HALF_WIDTH, 1 / scale), this.#options.voltage);
    const resolution = this.#textResolution();
    const labels = scale >= 11;
    this.#sinceZoom = 0;
    for (const view of this.#parts.values()) {
      view.setResolution(resolution);
      view.setLabelsVisible(labels);
    }
    for (const text of this.#tagTexts.values()) text.resolution = resolution;
    for (const text of this.#notes.children) (text as Text).resolution = resolution;
    this.#drawOutlines();
    this.#drawOverlay();
    this.onCamera(camera);
  }

  // Simulation

  /** Advances the animation. Returns whether anything was drawn. */
  update(seconds: number, frame: Frame | null): boolean {
    this.#fly(seconds);
    this.#lookInside(seconds);
    const { reducedMotion, current } = this.#options;
    if (frame && this.#readings && frame.netVoltages.length === this.#netCount()) {
      const isNew = frame !== this.#frame;
      this.#frame = frame;
      this.#clock.tick(frame, seconds, current && !reducedMotion);
      if (isNew || this.#clock.elapsed !== 0) this.#applyFrame(seconds);
    } else if (this.#frame && !frame) {
      this.#frame = null;
      this.#applyFrame(0);
    }
    if (this.#cameraMoved) {
      this.#applyCamera();
      this.#cameraMoved = false;
    }
    this.#sharpen(seconds);
    if (!this.#dirty) return false;
    this.#dirty = false;
    this.#app.render();
    return true;
  }

  /** Has parts painted for the present zoom once it rests. */
  #sharpen(seconds: number): void {
    if (this.#sinceZoom === Number.POSITIVE_INFINITY) return;
    this.#sinceZoom += seconds;
    if (this.#sinceZoom < SETTLED) return;
    const detail = detailFor(this.camera.scale * window.devicePixelRatio);
    for (const view of this.#parts.values()) view.setDetail(detail);
    this.#sinceZoom = Number.POSITIVE_INFINITY;
  }

  /** Turns the case of the part under the pointer to glass, and the others back. */
  #lookInside(seconds: number): void {
    const { symbols, reducedMotion } = this.#options;
    this.#rested += seconds;
    let changed = false;
    for (const [id, view] of this.#parts) {
      if (!view.look) continue;
      const target =
        symbols || (id === this.#hovered && !this.#hoveredEnd && this.#rested >= REST) ? 1 : 0;
      if (view.inside === target) continue;
      const step = reducedMotion ? 1 : seconds / FADE;
      const inside =
        target > view.inside
          ? Math.min(target, view.inside + step)
          : Math.max(target, view.inside - step);
      view.setInside(inside);
      if (inside > 0) this.#insides.set(id, inside);
      else this.#insides.delete(id);
      changed = true;
    }
    if (!changed) return;
    this.#rows.forEach((row, index) => {
      if (!row.covered || row.source.kind !== 'conductor') return;
      row.inside = this.#parts.get(row.source.part)?.inside ?? 0;
      this.#ribbons.setState(index, row);
    });
    this.#ribbons.upload();
    this.#dirty = true;
  }

  #netCount(): number {
    return this.#readings?.circuit.compiled.netCount ?? -1;
  }

  #applyFrame(seconds: number): void {
    this.#dirty = true;
    const frame = this.#frame;
    const readings = this.#readings;
    const live = frame && readings;
    if (live) this.#updateScales(frame, readings, seconds);
    const { voltage: fullVoltage, current: fullCurrent } = this.scales;
    const sense = this.#options.flow === 'conventional' ? 1 : -1;

    this.#rows.forEach((row, index) => {
      row.start = null;
      row.faulty = this.#isFaulty(row.source);
      if (live) {
        const { start, end, current } = this.#electrical(frame, readings, row.source);
        if (start) {
          row.start = start.mean / fullVoltage;
          row.end = (end ?? start).mean / fullVoltage;
          row.startSwing = swingOf(start) / fullVoltage;
          row.endSwing = swingOf(end ?? start) / fullVoltage;
        }
        if (current && this.#options.current) {
          this.#clock.advance(row.motion, current, fullCurrent, sense);
        } else {
          row.motion.flow = 0;
          row.motion.swing = 0;
        }
        row.flow = row.motion.flow;
        row.swing = row.motion.swing;
        row.phase = row.motion.phase + this.#clock.swingOffset(row.motion);
      }
      this.#ribbons.setState(index, row);
    });
    this.#ribbons.upload();

    if (live) this.#moveCones(frame, readings, seconds);
    this.#sinceReadout += seconds;
    if (seconds > 0 && this.#sinceReadout < READOUT_INTERVAL) return;
    this.#sinceReadout = 0;
    this.#updateParts(live ? frame : null);
    this.#updateTags(live ? frame : null);
  }

  /** Moves loudspeaker cones, slowed down to what can be seen when they move faster than that. */
  #moveCones(frame: Frame, readings: LiveReadings, seconds: number): void {
    this.#shake += this.#clock.elapsed === 0 ? 0 : seconds;
    for (const [id, view] of this.#parts) {
      const name = view.look?.moving?.reading;
      const reading = name && readings.part(frame, id, name);
      if (!reading) continue;
      const swing = swingOf(reading);
      const metres =
        reading.mean + Math.SQRT2 * swing * Math.sin(2 * Math.PI * VISIBLE_SHAKE * this.#shake);
      view.setExcursion(Math.tanh(metres / FULL_EXCURSION));
    }
  }

  #electrical(
    frame: Frame,
    readings: LiveReadings,
    source: RibbonSource,
  ): { start?: Reading | undefined; end?: Reading | undefined; current?: Reading | undefined } {
    if (source.kind === 'wire') {
      return {
        start: readings.voltage(frame, readings.wireNet(source.wire)),
        current: readings.wireCurrent(frame, source.wire),
      };
    }
    const { part, from, to } = source;
    return {
      start: readings.voltage(frame, readings.terminalNet(part, from)),
      end: to === undefined ? undefined : readings.voltage(frame, readings.terminalNet(part, to)),
      current: readings.terminalCurrent(frame, part, from),
    };
  }

  #updateScales(frame: Frame, readings: LiveReadings, seconds: number): void {
    let voltage = 0;
    for (const value of frame.netRms) if (value > voltage) voltage = value;
    let current = 0;
    for (const row of this.#rows) {
      if (row.source.kind !== 'conductor') continue;
      const reading = readings.terminalCurrent(frame, row.source.part, row.source.from);
      if (reading) current = Math.max(current, reading.rms);
    }
    const scales = {
      voltage: this.#voltagePeak.update(voltage, seconds),
      current: this.#currentPeak.update(current, seconds),
    };
    if (scales.voltage === this.scales.voltage && scales.current === this.scales.current) return;
    this.scales = scales;
    this.onScales(scales);
  }

  #isFaulty(source: RibbonSource): boolean {
    const { parts, nets } = this.#faulty;
    if (source.kind === 'conductor') return parts.has(source.part);
    const net = this.#readings?.wireNet(source.wire);
    return net !== undefined && nets.has(net);
  }

  #updateParts(frame: Frame | null): void {
    const switched: PartView[] = [];
    for (const [id, view] of this.#parts) {
      const readings = this.#readings;
      if (!frame || !readings) {
        view.setCondition(null, false);
        continue;
      }
      const value = (name: string) => readings.part(frame, id, name);
      const { light, states } = symbolOf(view.definition, view.part);
      if (states && (value(states.reading)?.now ?? 0) > 0.5 !== view.isOn) switched.push(view);
      view.setCondition(
        {
          temperature: value('temperature')?.now ?? 0,
          damage: Math.max(value('damage')?.now ?? 0, value('failed')?.now ?? 0),
          light: light ? (value(light.reading)?.mean ?? 0) : 0,
        },
        this.#options.heat,
      );
    }
    this.#switch(switched);
  }

  /** Draws parts such as relays in their other position. */
  #switch(views: PartView[]): void {
    if (views.length === 0 || !this.#document) return;
    for (const { part, definition, isOn } of views) {
      this.#parts.get(part.id)?.destroy();
      if (isOn) this.#switchedOn.delete(part.id);
      else this.#switchedOn.add(part.id);
      this.#addPart(new PartView(part, definition, this.#palette, !isOn));
    }
    this.#buildRibbons(this.#document);
  }

  // Voltage tags: one per net, on its longest piece of wire.

  #clearTags(): void {
    for (const tag of this.#tags.removeChildren()) tag.destroy();
    this.#tagTexts.clear();
  }

  #updateTags(frame: Frame | null): void {
    const document = this.#document;
    const readings = this.#readings;
    if (!frame || !document || !readings || !this.#options.values) {
      this.#clearTags();
      return;
    }
    if (this.#tagTexts.size === 0) this.#placeTags(document, readings);
    for (const [net, text] of this.#tagTexts) {
      const reading = readings.voltage(frame, net);
      const shown = reading ? describeReading(reading, 'V') : '–';
      if (text.text !== shown) text.text = shown;
    }
  }

  #placeTags(document: CircuitDocument, readings: LiveReadings): void {
    const longest = new Map<number, { length: number; at: Point }>();
    for (const wire of Object.values(document.wires)) {
      const net = readings.wireNet(wire.id);
      const path = wirePath(document, this.#catalog, wire);
      if (net === undefined || !path) continue;
      const points = simplifyPath(path);
      for (let index = 0; index + 1 < points.length; index += 1) {
        const a = points[index] as Point;
        const b = points[index + 1] as Point;
        // Text is wide, so a level piece of the same length is the better place.
        const length = Math.abs(a.x - b.x) * 1.5 + Math.abs(a.y - b.y);
        if (length <= (longest.get(net)?.length ?? 0)) continue;
        longest.set(net, { length, at: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 } });
      }
    }
    for (const [net, { at }] of longest) {
      const text = new Text({
        text: '',
        style: {
          fontFamily: FONT,
          fontSize: 16,
          fill: this.#palette['bench-ink'],
          stroke: { color: this.#palette.bench, width: 6, join: 'round' },
        },
        anchor: 0.5,
        resolution: this.#textResolution(),
      });
      text.position.set(at.x, at.y);
      text.scale.set(0.6 / 16);
      this.#tags.addChild(text);
      this.#tagTexts.set(net, text);
    }
  }

  // Marks and outlines

  #refreshEmphasis(): void {
    for (const row of this.#rows) {
      const { source } = row;
      const id = source.kind === 'wire' ? source.wire : null;
      row.emphasis = id && this.#selection.has(id) ? 0.85 : id && id === this.#hovered ? 0.35 : 0;
    }
    this.#rows.forEach((row, index) => {
      this.#ribbons.setState(index, row);
    });
    this.#ribbons.upload();
    this.#drawOutlines();
  }

  #drawOutlines(): void {
    this.#dirty = true;
    const shapes = this.#outlines.clear();
    const palette = this.#palette;
    const line = 2 / this.camera.scale;
    const outline = (box: Box, color: number, alpha: number, filled: boolean) => {
      const margin = 0.12;
      shapes.box(
        {
          x: box.x - margin,
          y: box.y - margin,
          width: box.width + 2 * margin,
          height: box.height + 2 * margin,
        },
        0.44,
      );
      if (filled) shapes.fill({ color, alpha: alpha * 0.1 });
      shapes.stroke({ width: line, color, alpha });
    };
    for (const [id, view] of this.#parts) {
      if (this.#faulty.parts.has(id)) outline(view.outline, palette.danger, 1, true);
      else if (this.#selection.has(id)) outline(view.outline, palette.accent, 1, true);
      else if (id === this.#hovered && !view.look) {
        outline(view.outline, palette['bench-ink'], 0.35, false);
      }
    }
    for (const note of Object.values(this.#document?.notes ?? {})) {
      if (this.#selection.has(note.id)) outline(noteBox(note), palette.accent, 1, true);
      else if (note.id === this.#hovered) outline(noteBox(note), palette['bench-ink'], 0.35, false);
    }
    for (const junction of Object.values(this.#document?.junctions ?? {})) {
      if (!this.#selection.has(junction.id)) continue;
      shapes.circle(junction.at, 0.45);
      shapes.stroke({ width: line, color: palette.accent });
    }
  }

  /** Terminals, junctions and control handles. */
  #drawMarks(): void {
    this.#dirty = true;
    const shapes = this.#marks.clear();
    const document = this.#document;
    if (!document) return;
    const palette = this.#palette;
    const joined = new Map<string, number>();
    for (const wire of Object.values(document.wires)) {
      for (const end of [wire.from, wire.to]) {
        const key = endpointId(end);
        joined.set(key, (joined.get(key) ?? 0) + 1);
      }
    }
    const ring = (at: Point, hovered: boolean) => {
      shapes
        .circle(at, hovered ? 0.34 : 0.2)
        .fill(palette.bench)
        .stroke({ width: hovered ? 0.12 : 0.08, color: palette['bench-ink'] });
    };
    this.#drawStrips();
    for (const joint of this.#joints.removeChildren()) joint.destroy();
    const solder = (at: Point, width: number) => {
      const { texture, extent } = solderJoint(Math.round(at.x * 7 + at.y * 13));
      const joint = new Sprite({ texture, anchor: 0.5 });
      joint.setSize(extent.width * width, extent.height * width);
      joint.position.set(at.x, at.y);
      this.#joints.addChild(joint);
    };
    for (const [id, view] of this.#parts) {
      if (view.definition.board) continue;
      for (const terminal of placedTerminals(view.part, view.definition)) {
        const key = `${id}/${terminal.end.terminal}`;
        const wires = joined.get(key) ?? 0;
        const hovered = key === this.#hoveredEnd;
        if (hovered || wires === 0) ring(terminal.at, hovered);
        else solder(terminal.at, wires > 1 ? 0.52 : 0.38);
      }
      const handle = slideHandle(view.part, view.definition);
      if (handle) {
        shapes
          .circle(handle, id === this.#hovered ? 0.4 : 0.32)
          .fill(palette['panel-raised'])
          .stroke({ width: 0.09, color: palette['bench-ink'] });
      }
    }
    for (const junction of Object.values(document.junctions)) {
      const hovered = junction.id === this.#hoveredEnd;
      if (hovered || joined.get(junction.id) === 1) ring(junction.at, hovered);
      else solder(junction.at, 0.56);
    }
  }

  /** Lights up the holes that are connected with the one under the pointer, or with a held part. */
  #drawStrips(): void {
    this.#dirty = true;
    const shapes = this.#strips.clear();
    const document = this.#document;
    if (!document) return;
    const strips = [...(this.#overlay.strips ?? [])];
    const [part, terminal] = this.#hoveredEnd?.split('/') ?? [];
    if (part && terminal) {
      const own = Object.values(document.wires).find(
        (wire) =>
          wire.plugged &&
          'part' in wire.from &&
          wire.from.part === part &&
          wire.from.terminal === terminal,
      );
      const found = stripAt(document, this.#catalog, own?.to ?? { part, terminal });
      if (found) strips.push(found);
    }
    const color = this.#palette.accent;
    for (const { board, strip } of strips) {
      for (const hole of this.#catalog.get(board.type)?.board?.holes ?? []) {
        if (hole.strip !== strip) continue;
        const at = partToBench(board, hole.at);
        shapes.box({ x: at.x - 0.42, y: at.y - 0.42, width: 0.84, height: 0.84 }, 0.16);
        shapes.fill({ color, alpha: 0.3 }).stroke({ width: 0.07, color, alpha: 0.9 });
      }
    }
  }

  #drawNotes(document: CircuitDocument): void {
    for (const child of this.#notes.removeChildren()) child.destroy();
    for (const note of Object.values(document.notes)) {
      const text = new Text({
        text: note.text,
        style: {
          fontFamily: FONT,
          fontSize: 16,
          lineHeight: 21,
          fill: this.#palette['ink-2'],
        },
        resolution: this.#textResolution(),
      });
      text.position.set(note.at.x, note.at.y);
      text.scale.set(0.65 / 16);
      this.#notes.addChild(text);
    }
  }

  #drawOverlay(): void {
    this.#dirty = true;
    const shapes = this.#overlayMarks.clear();
    const palette = this.#palette;
    const { wire, landings, contact, box } = this.#overlay;
    const line = 1.5 / this.camera.scale;
    if (wire && wire.points.length > 1) {
      shapes.line(roundCorners(simplifyPath(wire.points), CORNER)).stroke({
        width: Math.max(0.17, 2 / this.camera.scale),
        color: palette['bench-ink'],
        alpha: wire.joins ? 1 : 0.65,
        cap: 'round',
        join: 'round',
      });
    }
    const target = (at: Point) =>
      shapes
        .circle(at, 0.45)
        .fill({ color: palette.good, alpha: 0.25 })
        .stroke({ width: Math.max(0.1, line), color: palette.good });
    const end = wire?.points.at(-1);
    if (wire?.joins && end) target(end);
    for (const landing of landings ?? []) target(landing.target.at);
    if (contact) target(contact);
    if (box) {
      shapes
        .box(box)
        .fill({ color: palette.accent, alpha: 0.12 })
        .stroke({ width: line, color: palette.accent });
    }
  }
}
