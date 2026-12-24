import { ZOOM_GLIDE } from '@livebench/module';
import { Pace } from './pace.ts';
import 'pixi.js/unsafe-eval';
import type { Catalog, Point } from '@livebench/catalog';
import {
  type CircuitDocument,
  type Endpoint,
  endpointPosition,
  type Part,
  packageOf,
  partToBench,
} from '@livebench/document';
import type { LiveCircuit, LivePicture } from '@livebench/module';
import type { Frame } from '@livebench/protocol';
import { type CanvasPalette, readCanvasPalette } from '@livebench/ui';
import { Application, Container, Sprite, Text } from 'pixi.js';
import { gripOf, handlePosition } from '../hit.ts';
import { FlowClock, type Motion, type Scales, ScaleTracker, VoltageScale } from '../live/flow.ts';
import { type Level, levelsOf } from '../live/logic.ts';
import { LiveReadings, type Reading, swingOf } from '../live/readings.ts';
import { SteadyReadings } from '../live/steady.ts';
import { isBoard, stripAt } from '../wiring/boards.ts';
import type { Landing } from '../wiring/edits.ts';
import {
  type Box,
  boxAround,
  controlsOf,
  endpointId,
  noteBox,
  partBox,
  placedTerminals,
  simplifyPath,
  symbolOf,
  wirePath,
} from '../wiring/geometry.ts';
import { type LabelPlace, placeLabels } from '../wiring/label-places.ts';
import { Camera, DEFAULT_SCALE } from './camera.ts';
import { GridLayer } from './grid.ts';
import { FOLLOW, Pose, share, Trace, tieEnds, VANISH } from './motion.ts';
import { detailFor, solderJoint, wireEnd } from './part-textures.ts';
import { FONT, PartView } from './part-view.ts';
import { lengthOf, roundCorners, shortened } from './polyline.ts';
import { type Ribbon, RibbonLayer, type RibbonState } from './ribbons.ts';
import { paintedAt } from './scaling.ts';
import { Shapes } from './shapes.ts';
import { SmokeLayer } from './smoke.ts';

const CORNER = 0.8;
const WIRE_HALF_WIDTH = 0.105;
/** How much of a wire is stripped where it goes into a breadboard. */
const STRIPPED = 0.5;
/** Seconds the pointer rests on a part before its case turns to glass, and how long that takes. */
const REST = 0.18;
const FADE = 0.16;
/** Seconds without zooming until parts are painted for the new size. */
const SETTLED = 0.2;
/** Pixels for a grid unit below which the names of parts would only be specks. */
const SMALLEST_NAMES = 8.5;
/** Parts whose names are made sharp in one picture, so that none of them takes long. */
const AT_ONCE = 6;
const READOUT_INTERVAL = 0.12;
/** Fluttering this many times a second is still seen as movement. */
const VISIBLE_SHAKE = 7;
/** In metres. Small movements are shown larger than they are. */
const FULL_EXCURSION = 4e-4;
const VOLTAGE_FLOOR = 1e-3;
const CURRENT_FLOOR = 1e-6;
/** Seconds that the ring around a new connection takes, and the flash along a new wire. */
const RING = 0.32;
const FLASH = 0.3;
/** More rings than this at once would only be noise. */
const MOST_RINGS = 24;
/** In °C. An overloaded part smokes once it is this hot, and a broken one until it has cooled. */
const SMOKES_FROM = 65;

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
/** The boxes of labels are estimated, and small to point at. */
const LABEL_MARGIN = 0.35;

export interface Overlay {
  /** The wire being drawn, with its corners. */
  wire?: { points: Point[]; joins: boolean } | undefined;
  /** Terminals that will connect if the parts are dropped here. */
  landings?: readonly Landing[] | undefined;
  /** Strips of breadboards that what is being moved would be plugged into. */
  strips?: { board: Part; strip: number }[] | undefined;
  /** Where a held probe makes contact. */
  contact?: Point | undefined;
  /** The part that a value is about to be put into. */
  taker?: { part: string; fits: boolean } | undefined;
  /** Selection rectangle. */
  box?: Box | undefined;
}

/** Pixels that the ring around a new connection has at least, also from far away. */
const TARGET_SIZE = 9;

type RibbonSource =
  | { kind: 'wire'; wire: string }
  /** The wire being drawn, or one that was just taken away. */
  | { kind: 'loose' }
  | {
      kind: 'conductor';
      part: string;
      from: string;
      to: string | undefined;
      covered: [number, number] | undefined;
    };

/** Something that is over in a moment. */
interface Ring {
  at: Point;
  t: number;
  kind: 'joined' | 'plugged';
}

/** What the user holds: it follows the hand between the points of the grid. */
interface Hold {
  ids: ReadonlySet<string>;
  /** From the grid point to the hand. */
  by: Point;
}

const NOBODY: Hold = { ids: new Set(), by: { x: 0, y: 0 } };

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
  /** Of the boards alone. All others fall on the boards too. */
  readonly #boardShadows = new Container();
  readonly #boards = new Container();
  /** Drawn on the boards, under the parts. */
  readonly #strips = new Shapes();
  readonly #heat = new Container();
  readonly #bodies = new Container();
  readonly #shadows = new Container();
  readonly #covers = new Container();
  readonly #joints = new Container();
  readonly #wireEnds = new Container();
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
  readonly #voltageScale = new VoltageScale(VOLTAGE_FLOOR);
  readonly #currentPeak = new ScaleTracker(CURRENT_FLOOR);

  /** In front of the parts that lie on the bench. */
  readonly #raisedShadows = new Container();
  readonly #raised = new Container();
  readonly #footprints = new Shapes();
  readonly #rings = new Shapes();
  readonly #smoke = new SmokeLayer();
  readonly #poses = new Map<string, Pose>();
  readonly #junctionPoses = new Map<string, Pose>();
  readonly #traces = new Map<string, Trace>();
  readonly #flashes = new Map<string, number>();
  readonly #failed = new Set<string>();
  #leaving: { view: PartView; pose: Pose; t: number }[] = [];
  #leavingWires: { points: Point[]; t: number }[] = [];
  #ringing: Ring[] = [];
  #hold = NOBODY;
  /** The wire being drawn, and the one that was drawn a moment ago. */
  #pulled: Trace | null = null;
  #released: readonly Point[] | null = null;
  /** The document to show from the next frame on. */
  #next: CircuitDocument | null = null;
  /** The document as it was when nothing was in the hand. */
  #settled: CircuitDocument | null = null;
  #isStirring = false;

  #palette: CanvasPalette;
  #document: CircuitDocument | null = null;
  #rows: Row[] = [];
  #readings: LiveReadings | null = null;
  #frame: Frame | null = null;
  readonly #tagValues = new SteadyReadings();
  /** Which file's circuit is running. */
  #liveDocument: string | undefined;
  /** The newest frame that came, shown or not. */
  #latest: Frame | null = null;
  /** Readings of a newer circuit, for frames that come after the given one. */
  #nextReadings: { readings: LiveReadings; after: Frame | null } | null = null;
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
  #labels: ReadonlyMap<string, LabelPlace> = new Map();
  #hoveredEnd: string | null = null;
  #isOnKnob = false;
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
  /** The zoom that is still to come, as a logarithm. */
  #zoom: { left: number; around: Point } | null = null;
  #flight: {
    from: Camera['centre'];
    fromScale: number;
    to: Point;
    scale: number;
    t: number;
  } | null = null;
  #dirty = true;
  readonly #pace = new Pace();
  #cameraMoved = true;

  /** Called when the view has moved, so that other layers can follow. */
  /** What the last picture shows. The camera itself may be ahead of it. */
  readonly shown = new Camera();
  /** The devicePixelRatio of the last picture. */
  #shownRatio = 0;
  /** Parts whose names are still too coarse or too fine for the present zoom. */
  #unsharp: PartView[] = [];
  /**
   * Called just before each picture that shows another part of the bench, so that what lies above
   * the picture always moves together with it.
   */
  onCamera: (camera: Camera) => void = () => {};
  /** Called when a zoom has come to rest. */
  onRest: (camera: Camera) => void = () => {};
  /** Called when the display scales change, for the legend. */
  onScales: (scales: Scales) => void = () => {};
  /** Called when parts are drawn away from their place, with a way to look up how far. */
  onStir: (offsetOf: (part: string) => Point) => void = () => {};
  /** What is on the screens of parts that have one. */
  pictureFor: (part: Part) => LivePicture | undefined = () => undefined;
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
      this.#boardShadows,
      this.#boards,
      this.#strips.graphics,
      this.#footprints.graphics,
      this.#shadows,
      this.#ribbons.shadow,
      this.#heat,
      this.#outlines.graphics,
      this.#bodies,
      this.#wireEnds,
      this.#ribbons.mesh,
      this.#covers,
      this.#joints,
      this.#marks.graphics,
      this.#raisedShadows,
      this.#raised,
      this.#lights,
      this.#notes,
      this.#texts,
      this.#tags,
      this.#smoke.container,
      this.#rings.graphics,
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
    // Their pictures are shared with other views and may still be repainted.
    this.#clearLeaving();
    for (const view of this.#parts.values()) view.destroy();
    this.#parts.clear();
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
    this.#smoke.setTheme(dark);
    this.#clearLeaving();
    for (const view of this.#parts.values()) view.destroy();
    this.#parts.clear();
    const document = this.#document;
    if (document) this.#show(document);
    this.cameraChanged();
  }

  setOptions(options: ViewOptions): void {
    this.#options = options;
    this.cameraChanged();
    this.#applyFrame(0);
  }

  setLive(live: LiveCircuit | null): void {
    const isSame = live?.document.id === this.#liveDocument;
    this.#liveDocument = live?.document.id;
    if (live && isSame && this.#readings && this.#frame) {
      // What was read last stays in sight until the first frame of the changed circuit.
      this.#nextReadings = { readings: new LiveReadings(live, this.#catalog), after: this.#latest };
      return;
    }
    this.#nextReadings = null;
    this.#readings = live && new LiveReadings(live, this.#catalog);
    this.#frame = null;
    this.#voltageScale.reset();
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
  setHover(id: string | null, end: Endpoint | null, isOnKnob = false): void {
    if (isOnKnob !== this.#isOnKnob) this.#rested = 0;
    this.#isOnKnob = isOnKnob;
    const endKey = end && endpointId(end);
    if (id !== this.#hovered) this.#rested = 0;
    if (id === this.#hovered && endKey === this.#hoveredEnd) return;
    this.#hovered = id;
    this.#hoveredEnd = endKey;
    this.#refreshEmphasis();
    this.#drawMarks();
  }

  /** The failed part whose red mark is here. */
  brokenAt(at: Point): string | undefined {
    for (const [id, view] of this.#parts) if (view.isOnWarning(at)) return id;
    return undefined;
  }

  /** The part whose name and value are written here. */
  labelAt(at: Point): string | undefined {
    let nearest: string | undefined;
    let least = LABEL_MARGIN;
    for (const [id, { boxes }] of this.#labels) {
      for (const box of boxes) {
        const x = Math.max(box.x - at.x, 0, at.x - box.x - box.width);
        const y = Math.max(box.y - at.y, 0, at.y - box.y - box.height);
        const away = Math.hypot(x, y);
        if (away >= least) continue;
        least = away;
        nearest = id;
      }
    }
    return nearest;
  }

  setOverlay(overlay: Overlay): void {
    this.#overlay = overlay;
    this.#pull(overlay.wire?.points);
    this.#drawStrips();
    this.#drawOverlay();
  }

  /** Shows this circuit from the next frame on. Whatever changed moves there. */
  setDocument(document: CircuitDocument): void {
    this.#next = document;
  }

  /** Which parts and junctions are in the hand, and how far that is from where they would land. */
  hold(ids: ReadonlySet<string> | null, by: Point = { x: 0, y: 0 }): void {
    if (ids) this.#rested = 0;
    this.#hold = ids ? { ids, by } : NOBODY;
    this.#isStirring = true;
  }

  #show(document: CircuitDocument): void {
    const before = this.#document;
    const isSame = before?.id === document.id;
    const isAnimated = isSame && !this.#options.reducedMotion;
    this.#document = document;
    if (!isSame) this.#forgetMotion();
    for (const [id, view] of this.#parts) {
      const part = document.parts[id];
      if (part === view.part) continue;
      const pose = this.#poses.get(id) ?? new Pose();
      if (part && isAnimated) {
        displace(pose, view.part, part);
        this.#poses.set(id, pose);
      }
      if (part && isOnlyMoved(view.part, part)) {
        view.moveTo(part);
        continue;
      }
      // Anything but another value makes it look like another thing, so the two are blended.
      const changesShape =
        !part || part.onBoard !== view.part.onBoard || part.type !== view.part.type;
      this.#parts.delete(id);
      if (isAnimated && changesShape) this.#leaving.push({ view, pose: clonePose(pose), t: 0 });
      else view.destroy();
      if (!part) this.#poses.delete(id);
    }
    for (const part of Object.values(document.parts)) {
      const definition = this.#catalog.get(part.type);
      if (!definition) continue;
      const old = before?.parts[part.id];
      if (definition.face) {
        if (!old || old === part || !isAnimated) continue;
        const pose = this.#poses.get(part.id) ?? new Pose();
        displace(pose, old, part);
        this.#poses.set(part.id, pose);
        continue;
      }
      if (this.#parts.has(part.id)) continue;
      if (isAnimated && !old) {
        const pose = new Pose();
        pose.shown = 0;
        pose.lift = 1;
        this.#poses.set(part.id, pose);
      }
      this.#addPart(new PartView(part, definition, this.#palette, this.#switchedOn.has(part.id)));
    }
    this.#sideLabels(document);
    if (isAnimated) this.#moveJunctions(before, document);
    this.#traceWires(document, isAnimated);
    if (this.#hold === NOBODY) {
      if (isAnimated && this.#settled) this.#celebrate(this.#settled, document);
      this.#settled = document;
    }
    this.#buildRows(document);
    this.#drawNotes(document);
    this.#drawMarks();
    this.#clearTags();
    this.cameraChanged();
    this.#isStirring = true;
    this.#applyFrame(0);
  }

  #forgetMotion(): void {
    this.#clearLeaving();
    this.#poses.clear();
    this.#junctionPoses.clear();
    this.#traces.clear();
    this.#flashes.clear();
    this.#failed.clear();
    this.#ringing = [];
    this.#settled = null;
    this.#smoke.clear();
  }

  #clearLeaving(): void {
    for (const { view } of this.#leaving) view.destroy();
    this.#leaving = [];
    this.#leavingWires = [];
  }

  #moveJunctions(before: CircuitDocument | null, document: CircuitDocument): void {
    for (const { id, at } of Object.values(document.junctions)) {
      const old = before?.junctions[id]?.at;
      if (!old || (old.x === at.x && old.y === at.y)) continue;
      const pose = this.#junctionPoses.get(id) ?? new Pose();
      pose.x += old.x - at.x;
      pose.y += old.y - at.y;
      this.#junctionPoses.set(id, pose);
    }
    for (const id of this.#junctionPoses.keys()) {
      if (!document.junctions[id]) this.#junctionPoses.delete(id);
    }
  }

  /** Sends every wire on its way from the shape it is drawn in to its new one. */
  #traceWires(document: CircuitDocument, isAnimated: boolean): void {
    for (const [id, trace] of this.#traces) {
      if (document.wires[id]) continue;
      this.#traces.delete(id);
      this.#flashes.delete(id);
      if (isAnimated) this.#leavingWires.push({ points: [...trace.points], t: 0 });
    }
    for (const wire of Object.values(document.wires)) {
      if (wire.plugged) continue;
      const path = wirePath(document, this.#catalog, wire);
      if (!path) {
        this.#traces.delete(wire.id);
        continue;
      }
      const target = simplifyPath(path);
      const known = this.#traces.get(wire.id);
      if (known && isAnimated) known.retarget(target);
      else {
        // A wire that was just drawn goes on from the way it lay in the hand.
        const drawn = known || !isAnimated ? undefined : this.#takeReleased(target);
        this.#traces.set(wire.id, new Trace(target, drawn));
      }
    }
  }

  #takeReleased(target: readonly Point[]): Point[] | undefined {
    const drawn = this.#released;
    const [first, last] = [target[0], target.at(-1)];
    const start = drawn?.[0];
    if (!drawn || !start || !first || !last) return undefined;
    const near = (point: Point) => Math.hypot(point.x - start.x, point.y - start.y) < 0.5;
    if (!near(first) && !near(last)) return undefined;
    this.#released = null;
    return near(first) ? [...drawn] : [...drawn].reverse();
  }

  /** Shows where something was connected since the user last let go. */
  #celebrate(before: CircuitDocument, document: CircuitDocument): void {
    const known = new Set(Object.values(before.wires).map(connectionKey));
    for (const wire of Object.values(document.wires)) {
      if (known.has(connectionKey(wire))) continue;
      const ends = wire.plugged ? [wire.from] : [wire.from, wire.to];
      for (const end of ends) {
        const at = endpointPosition(document, this.#catalog, end);
        if (!at || this.#ringing.length >= MOST_RINGS) continue;
        this.#ringing.push({ at, t: 0, kind: wire.plugged ? 'plugged' : 'joined' });
      }
      if (!wire.plugged) this.#flashes.set(wire.id, 0);
    }
  }

  /** The wire in the hand follows the pointer. */
  #pull(points: readonly Point[] | undefined): void {
    const had = this.#pulled !== null;
    if (points && points.length > 0) {
      const path = simplifyPath([...points]);
      if (this.#pulled) this.#pulled.retargetSquarely(path);
      else this.#pulled = new Trace(path, [path[0] as Point, path[0] as Point]);
      if (this.#options.reducedMotion) this.#pulled = new Trace(path);
    } else {
      // Unless a new wire takes it over in the next frame, it was let go.
      if (this.#pulled) this.#released = this.#pulled.points;
      this.#pulled = null;
    }
    this.#isStirring = true;
    if (had !== (this.#pulled !== null) && this.#document) this.#buildRows(this.#document);
  }

  #addPart(view: PartView): void {
    view.setResolution(this.#textResolution());
    view.setDetail(detailFor(this.camera.scale * window.devicePixelRatio));
    view.onRepaint = () => {
      this.#dirty = true;
    };
    const { id } = view.part;
    view.setInside(this.#insides.get(id) ?? (this.#options.symbols ? 1 : 0));
    const picture = this.pictureFor(view.part);
    if (picture) view.setScreen(picture);
    this.#parts.set(view.part.id, view);
    (view.definition.board ? this.#boardShadows : this.#shadows).addChild(view.shadow);
    (view.definition.board ? this.#boards : this.#bodies).addChild(view.body);
    this.#covers.addChild(view.cover);
    this.#heat.addChild(view.heat);
    this.#lights.addChild(view.light);
    this.#texts.addChild(view.text);
    const pose = this.#poses.get(id);
    if (pose) view.setPose(pose);
  }

  /** One row for every wire and every conductor in a part, in a fixed order. */
  #buildRows(document: CircuitDocument): void {
    const rows: Row[] = [];
    const add = (key: string, source: RibbonSource, opacity = 1) => {
      let motion = this.#motions.get(key);
      if (!motion) {
        motion = { phase: 0, flow: 0, swing: 0 };
        this.#motions.set(key, motion);
      }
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
        inside: source.kind === 'conductor' ? (this.#parts.get(source.part)?.inside ?? 0) : 0,
        opacity,
        flash: null,
      });
    };
    for (const id of this.#traces.keys()) {
      if (document.wires[id]) add(id, { kind: 'wire', wire: id });
    }
    for (const [id, view] of this.#parts) {
      view.conductors.forEach(({ from, to, covered }, index) => {
        add(`${id}#${index}`, { kind: 'conductor', part: id, from, to, covered });
      });
    }
    for (const _ of this.#leavingWires) add('leaving', { kind: 'loose' });
    if (this.#pulled) add('pulled', { kind: 'loose' });
    this.#rows = rows;
    this.#layRibbons(document);
    this.#refreshEmphasis();
  }

  /** The shapes of the rows, as they are drawn now. */
  #layRibbons(document: CircuitDocument): void {
    const ribbons: Ribbon[] = [];
    for (const end of this.#wireEnds.removeChildren()) end.destroy();
    const plugged = pluggedEnds(document);
    const isInBoard = (end: Endpoint) =>
      'part' in end &&
      (isBoard(this.#catalog, document.parts[end.part]) || plugged.has(endpointId(end)));
    for (const [id, trace] of this.#traces) {
      const wire = document.wires[id];
      if (!wire) continue;
      const start = this.#drawnEnd(document, wire.from);
      const end = this.#drawnEnd(document, wire.to);
      const points = start && end ? tieEnds(trace.points, start, end) : trace.points;
      let line = roundCorners(simplifyPath([...points]), CORNER);
      if (!wire.plugged) {
        const bare = Math.min(STRIPPED, lengthOf(line) / 3);
        if (isInBoard(wire.from)) line = this.#strip(line, bare);
        if (isInBoard(wire.to)) line = this.#strip(line.reverse(), bare).reverse();
      }
      ribbons.push({ points: line, isWire: true });
    }
    for (const [id, view] of this.#parts) {
      const pose = this.#poses.get(id);
      for (const { ribbon } of view.conductors) {
        ribbons.push(
          pose ? { points: ribbon.points.map((point) => pose.apply(point, view.part.at)) } : ribbon,
        );
      }
    }
    for (const { points } of this.#leavingWires) {
      ribbons.push({ points: roundCorners(points, CORNER) });
    }
    if (this.#pulled)
      ribbons.push({ points: roundCorners(this.#pulled.points, CORNER), isWire: true });
    this.#ribbons.setRibbons(ribbons);
  }

  /** Takes the insulation off the start of a wire and puts the bare end into its hole. */
  #strip(line: Point[], bare: number): Point[] {
    const [hole] = line;
    const rest = shortened(line, bare);
    const [cut] = rest;
    if (!hole || !cut) return line;
    const dx = hole.x - cut.x;
    const dy = hole.y - cut.y;
    const length = Math.hypot(dx, dy);
    if (length === 0) return line;
    // Painted for the quarter turns, so that the light on it is right, and turned by the rest.
    const angle = (Math.atan2(dy, dx) * 180) / Math.PI;
    const quarter = 90 * Math.round(angle / 90);
    const { texture, extent } = wireEnd((quarter + 360) % 360);
    const end = new Sprite({ texture });
    end.anchor.set(-extent.x / extent.width, -extent.y / extent.height);
    end.setSize((extent.width * length) / STRIPPED, (extent.height * length) / STRIPPED);
    end.position.set(hole.x, hole.y);
    end.angle = angle - quarter;
    this.#wireEnds.addChild(end);
    return rest;
  }

  /** Where a terminal or junction is drawn now. Undefined if that is where it belongs. */
  #drawnEnd(document: CircuitDocument, end: Endpoint): Point | undefined {
    const at = endpointPosition(document, this.#catalog, end);
    if (!at) return undefined;
    if ('junction' in end) {
      const pose = this.#junctionPoses.get(end.junction);
      return pose ? { x: at.x + pose.x, y: at.y + pose.y } : at;
    }
    const part = document.parts[end.part];
    const pose = this.#poses.get(end.part);
    return part && pose ? pose.apply(at, part.at) : at;
  }

  /** Moves everything on that is not yet where it belongs. */
  #stir(seconds: number): void {
    const document = this.#document;
    if (!document || !this.#isStirring) return;
    const { reducedMotion } = this.#options;
    const { ids, by } = this.#hold;
    let isMoving = false;
    const advance = (id: string, poses: Map<string, Pose>) => {
      const held = ids.has(id) ? by : null;
      let pose = poses.get(id);
      if (!pose) {
        if (!held) return undefined;
        pose = new Pose();
        poses.set(id, pose);
      }
      if (reducedMotion) pose.finish(held);
      else pose.advance(seconds, held);
      if (pose.isStill) poses.delete(id);
      isMoving ||= !pose.isStill;
      return pose;
    };
    const carriesBoard = [...ids].some((id) => this.#parts.get(id)?.definition.board);
    for (const [id, view] of this.#parts) {
      const pose = advance(id, this.#poses);
      if (!pose) continue;
      if (ids.has(id)) pose.rides = carriesBoard && view.part.onBoard === true;
      view.setPose(pose);
      const isRaised = ids.has(id) && view.look !== undefined;
      (isRaised ? this.#raised : this.#covers).addChild(view.cover);
      if (!view.definition.board) {
        (isRaised ? this.#raisedShadows : this.#shadows).addChild(view.shadow);
      }
    }
    for (const part of Object.values(document.parts)) {
      if (!this.#parts.has(part.id)) advance(part.id, this.#poses);
    }
    for (const id of Object.keys(document.junctions)) advance(id, this.#junctionPoses);

    const near = share(seconds, FOLLOW.wire);
    for (const trace of this.#traces.values()) {
      trace.advance(near);
      isMoving ||= !trace.isStill;
    }
    this.#pulled?.advance(share(seconds, FOLLOW.pulled));
    isMoving ||= this.#pulled !== null && !this.#pulled.isStill;

    const wires = this.#leavingWires.length;
    for (const wire of this.#leavingWires) wire.t += seconds / VANISH;
    this.#leavingWires = this.#leavingWires.filter(({ t }) => t < 1);
    this.#leaving = this.#leaving.filter((item) => {
      item.t += seconds / VANISH;
      if (item.t >= 1) {
        item.view.destroy();
        return false;
      }
      // Taken off the bench.
      item.pose.lift = Math.max(item.pose.lift, item.t);
      item.view.setPose(item.pose, 1 - item.t);
      return true;
    });
    isMoving ||= this.#leaving.length > 0 || this.#leavingWires.length > 0;

    if (wires !== this.#leavingWires.length) {
      this.#buildRows(document);
      this.#applyFrame(0);
    } else this.#layRibbons(document);
    this.#updateRows();
    this.#drawMarks();
    this.#drawOutlines();
    this.#drawOverlay();
    this.#drawFootprints();
    this.onStir((id) => {
      const pose = this.#poses.get(id);
      const part = pose && document.parts[id];
      if (!part) return { x: 0, y: 0 };
      const { x, y } = pose.apply(part.at, part.at);
      return { x: x - part.at.x, y: y - part.at.y };
    });
    this.#isStirring = isMoving;
  }

  /** Fades and flashes of single wires. */
  #updateRows(): void {
    let leaving = 0;
    this.#rows.forEach((row, index) => {
      const { source } = row;
      if (source.kind === 'loose') {
        const wire = this.#leavingWires[leaving];
        leaving += 1;
        row.opacity = wire ? 1 - wire.t : 1;
      } else if (source.kind === 'conductor') {
        row.opacity = this.#poses.get(source.part)?.shown ?? 1;
      }
      this.#ribbons.setState(index, row);
    });
    this.#ribbons.upload();
  }

  /** The place on the grid where what is in the hand would come to lie. */
  #drawFootprints(): void {
    const shapes = this.#footprints.clear();
    const color = this.#palette['bench-ink'];
    const line = 1.5 / this.camera.scale;
    for (const id of this.#hold.ids) {
      const view = this.#parts.get(id);
      if (!view || view.definition.board) continue;
      shapes
        .box(view.outline, 0.3)
        .fill({ color, alpha: 0.05 })
        .stroke({ width: line, color, alpha: 0.28 });
    }
  }

  /** Rings, flashes and smoke: whatever goes by without changing where things are. */
  #playEffects(seconds: number, frame: Frame | null): void {
    const { reducedMotion } = this.#options;
    if (reducedMotion) {
      this.#ringing = [];
      this.#flashes.clear();
      return;
    }
    if (this.#flashes.size > 0) {
      this.#rows.forEach((row, index) => {
        if (row.source.kind !== 'wire') return;
        const { wire } = row.source;
        const t = this.#flashes.get(wire);
        if (t === undefined) return;
        const next = t + seconds / FLASH;
        if (next >= 1) this.#flashes.delete(wire);
        else this.#flashes.set(wire, next);
        const length = lengthOf(this.#traces.get(wire)?.points ?? []);
        row.flash = next >= 1 ? null : -1 + (length + 2) * next;
        this.#ribbons.setState(index, row);
      });
      this.#ribbons.upload();
      this.#dirty = true;
    }
    if (this.#ringing.length > 0) {
      for (const ring of this.#ringing) ring.t += seconds / RING;
      this.#ringing = this.#ringing.filter(({ t }) => t < 1);
      this.#drawRings();
      this.#dirty = true;
    }
    // Smoke belongs to the time in the circuit, not to that of the user.
    const passed = frame?.playing ? seconds * (frame.backward ? -1 : 1) : 0;
    if (passed > 0) this.#feedSmoke(passed);
    if (passed !== 0 && !this.#smoke.isEmpty) {
      this.#smoke.update(passed);
      this.#dirty = true;
    }
  }

  #feedSmoke(seconds: number): void {
    for (const [id, { condition, box }] of this.#parts) {
      if (!condition) continue;
      const { damage, temperature, stress } = condition;
      const at = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
      const isBroken = damage >= 1;
      if (isBroken && !this.#failed.has(id)) {
        this.#failed.add(id);
        this.#smoke.burst(at);
        const pose = this.#poses.get(id) ?? new Pose();
        pose.kick(16);
        this.#poses.set(id, pose);
        this.#isStirring = true;
      }
      if (!isBroken) this.#failed.delete(id);
      const heat = Math.min(1, Math.max(0, (temperature - SMOKES_FROM) / 70));
      const rate = isBroken ? 11 * heat : stress > 0.97 ? Math.min(14, 8 * stress) * heat : 0;
      if (rate > 0) this.#smoke.smoulder(id, at, rate, seconds);
    }
  }

  #drawRings(): void {
    const shapes = this.#rings.clear();
    const palette = this.#palette;
    for (const { at, t, kind } of this.#ringing) {
      const out = 1 - (1 - t) ** 3;
      const alpha = (1 - t) ** 1.5;
      const radius = kind === 'plugged' ? 0.3 + 0.4 * out : 0.3 + 0.95 * out;
      shapes.circle(at, radius).stroke({ width: 0.11 * (1 - 0.6 * t), color: palette.good, alpha });
    }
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

  /** Zooms by this much around a point on screen, gliding there within a moment. */
  zoomTowards(factor: number, around: Point): void {
    const left = (this.#zoom?.left ?? 0) + Math.log(factor);
    this.#zoom = { left, around };
  }

  #glide(seconds: number): void {
    const zoom = this.#zoom;
    if (!zoom) return;
    const isLast = this.#options.reducedMotion || Math.abs(zoom.left) < 0.002;
    const step = isLast ? zoom.left : zoom.left * (1 - Math.exp(-seconds / ZOOM_GLIDE));
    this.camera.zoomBy(Math.exp(step), zoom.around);
    this.#zoom = isLast ? null : { ...zoom, left: zoom.left - step };
    this.cameraChanged();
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
    return paintedAt(wanted, 0.35, 6);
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
    const { shown } = this;
    if (scale !== shown.scale || window.devicePixelRatio !== this.#shownRatio) {
      // Pictures and texts are only scaled for now. Making them again would hold up the zoom.
      this.#sinceZoom = 0;
      this.#shownRatio = window.devicePixelRatio;
      const labels = scale >= SMALLEST_NAMES;
      for (const view of this.#parts.values()) view.setLabelsVisible(labels);
    }
    shown.resize(camera.width, camera.height);
    shown.centre = camera.centre;
    shown.scale = scale;
    this.#drawOutlines();
    this.#drawOverlay();
    this.onCamera(shown);
  }

  // Simulation

  /** Advances the animation. Returns whether anything was drawn. */
  update(seconds: number, frame: Frame | null): boolean {
    const next = this.#next;
    this.#next = null;
    if (next && next !== this.#document) this.#show(next);
    if (this.#released) {
      // Nobody took the wire over, so it goes.
      this.#leavingWires.push({ points: [...this.#released], t: 0 });
      this.#released = null;
      this.#isStirring = true;
      if (this.#document) this.#buildRows(this.#document);
    }
    this.#fly(seconds);
    this.#glide(seconds);
    this.#lookInside(seconds);
    this.#stir(seconds);
    const { reducedMotion, current } = this.#options;
    const changed = this.#nextReadings;
    if (changed && frame && frame !== changed.after && changed.readings.fits(frame)) {
      if (!this.#readings?.hasSameNets(changed.readings)) this.#clearTags();
      this.#readings = changed.readings;
      this.#nextReadings = null;
      this.#sinceReadout = READOUT_INTERVAL;
    }
    this.#latest = frame;
    if (frame && !this.#nextReadings && this.#readings?.fits(frame)) {
      const isNew = frame !== this.#frame;
      this.#frame = frame;
      this.#clock.tick(frame, seconds, current && !reducedMotion);
      if (isNew || this.#clock.elapsed !== 0) this.#applyFrame(seconds);
    } else if (this.#frame && !frame) {
      this.#frame = null;
      this.#applyFrame(0);
    }
    this.#playEffects(seconds, frame);
    this.#sharpen(seconds);
    if (!this.#dirty || !this.#pace.allows(seconds)) return false;
    if (this.#cameraMoved) {
      this.#applyCamera();
      this.#cameraMoved = false;
    }
    this.#dirty = false;
    this.#app.render();
    return true;
  }

  /** Has everything painted for the present zoom once it rests. */
  #sharpen(seconds: number): void {
    if (this.#unsharp.length > 0) {
      const resolution = this.#textResolution();
      for (const view of this.#unsharp.splice(0, AT_ONCE)) {
        if (this.#parts.get(view.part.id) === view) view.setResolution(resolution);
      }
      this.#dirty = true;
    }
    if (this.#sinceZoom === Number.POSITIVE_INFINITY) return;
    this.#sinceZoom += seconds;
    if (this.#sinceZoom < SETTLED) return;
    const detail = detailFor(this.camera.scale * window.devicePixelRatio);
    for (const view of this.#parts.values()) view.setDetail(detail);
    this.#unsharp = [...this.#parts.values()];
    const resolution = this.#textResolution();
    for (const text of this.#tagTexts.values()) text.resolution = resolution;
    for (const text of this.#notes.children) (text as Text).resolution = resolution;
    this.#dirty = true;
    this.onRest(this.shown);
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
        symbols ||
        // What is in the hand stays the thing it is.
        (id === this.#hovered &&
          !view.definition.readFromOutside &&
          !this.#hoveredEnd &&
          // A knob can only be turned while it can be seen.
          !this.#isOnKnob &&
          this.#rested >= REST &&
          this.#hold === NOBODY)
          ? 1
          : 0;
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
          row.startSwing = Math.min(1, swingOf(start) / fullVoltage);
          row.endSwing = Math.min(1, swingOf(end ?? start) / fullVoltage);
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
    if (source.kind === 'loose') return {};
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
    let current = 0;
    for (const row of this.#rows) {
      if (row.source.kind !== 'conductor') continue;
      const reading = readings.terminalCurrent(frame, row.source.part, row.source.from);
      if (reading) current = Math.max(current, reading.rms);
    }
    const scales = {
      ...this.#voltageScale.update(frame.netRms, seconds),
      current: this.#currentPeak.update(current, seconds),
    };
    const { voltage, current: before, isExceeded = false } = this.scales;
    if (
      scales.voltage === voltage &&
      scales.current === before &&
      scales.isExceeded === isExceeded
    ) {
      return;
    }
    this.scales = scales;
    this.onScales(scales);
  }

  #isFaulty(source: RibbonSource): boolean {
    const { parts, nets } = this.#faulty;
    if (source.kind === 'loose') return false;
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
        view.setLevels(NO_LEVELS);
        continue;
      }
      const value = (name: string) => readings.part(frame, id, name);
      if (view.definition.truth) {
        view.setLevels(levelsOf(readings, frame, id, view.definition));
      }
      const { lights = [], states } = symbolOf(view.definition, view.part);
      if (states && (value(states.reading)?.now ?? 0) > 0.5 !== view.isOn) switched.push(view);
      view.setCondition(
        {
          temperature: value('temperature')?.now ?? 0,
          damage: Math.max(value('damage')?.now ?? 0, value('failed')?.now ?? 0),
          stress: value('stress')?.now ?? 0,
          lights: lights.map(({ reading }) => value(reading)?.mean ?? 0),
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
    this.#sideLabels(this.#document);
    this.#buildRows(this.#document);
  }

  #sideLabels(document: CircuitDocument): void {
    const labels = placeLabels(document, this.#catalog);
    this.#labels = labels;
    for (const [id, view] of this.#parts) {
      const place = labels.get(id);
      if (place) view.setLabelSide(place.side);
    }
  }

  // Voltage tags: one per net, on its longest piece of wire.

  #clearTags(): void {
    for (const tag of this.#tags.removeChildren()) tag.destroy();
    this.#tagTexts.clear();
    this.#tagValues.clear();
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
      const shown = reading ? this.#tagValues.line(String(net), reading, 'V') : '–';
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
      if (source.kind === 'loose') continue;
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
      const box = this.#drawnBox(view);
      if (this.#faulty.parts.has(id)) outline(box, palette.danger, 1, true);
      else if (this.#selection.has(id)) outline(box, palette.accent, 1, true);
      else if (id === this.#hovered && !view.look) {
        outline(box, palette['bench-ink'], 0.35, false);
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

  /** The box around a part where it is drawn now. */
  #drawnBox(view: PartView): Box {
    const pose = this.#poses.get(view.part.id);
    const { x, y, width, height } = view.frame;
    if (!pose) return view.frame;
    const corners = [
      { x, y },
      { x: x + width, y },
      { x, y: y + height },
      { x: x + width, y: y + height },
    ].map((corner) => pose.apply(corner, view.part.at));
    return boxAround(corners) ?? view.frame;
  }

  /** Terminals, junctions and control handles. */
  /** Shows where a board can be taken to move it, because its holes are for wires. */
  #drawGrip(shapes: Shapes, { part, box }: PartView): void {
    const pose = this.#poses.get(part.id);
    const { x, y, width, height } = gripOf(box);
    const middle = { x: x + width / 2, y: y + height / 2 };
    const { x: cx, y: cy } = pose ? pose.apply(middle, part.at) : middle;
    shapes
      .box({ x: cx - 0.42, y: cy - height / 2, width: 0.84, height }, 0.25)
      .fill(this.#palette['panel-raised'])
      .stroke({ width: 0.06, color: this.#palette['bench-ink'], alpha: 0.5 });
    for (const row of [-0.8, 0, 0.8]) {
      for (const side of [-0.16, 0.16]) shapes.circle({ x: cx + side, y: cy + row }, 0.09);
    }
    shapes.fill(this.#palette['bench-ink']);
  }

  #drawMarks(): void {
    this.#dirty = true;
    const shapes = this.#marks.clear();
    const document = this.#document;
    if (!document) return;
    const palette = this.#palette;
    const joined = new Map<string, number>();
    const plugged = pluggedEnds(document);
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
    const { soldered, covered } = this.#solderedPins(document);
    this.#drawStrips();
    for (const joint of this.#joints.removeChildren()) joint.destroy();
    // The seed is where it belongs, so a joint keeps its looks while it moves.
    const solder = (at: Point, width: number, seed: Point) => {
      const { texture, extent } = solderJoint(Math.round(seed.x * 7 + seed.y * 13));
      const joint = new Sprite({ texture, anchor: 0.5 });
      joint.setSize(extent.width * width, extent.height * width);
      joint.position.set(at.x, at.y);
      this.#joints.addChild(joint);
    };
    const pointedAt = this.#hovered === null ? undefined : this.#parts.get(this.#hovered);
    if (pointedAt?.definition.board) this.#drawGrip(shapes, pointedAt);
    for (const [id, view] of this.#parts) {
      const { board } = view.definition;
      if (board && !board.isSoldered) continue;
      const pose = this.#poses.get(id);
      const drawn = (at: Point) => (pose ? pose.apply(at, view.part.at) : at);
      if (board) {
        for (const { end, at } of placedTerminals(view.part, view.definition)) {
          const key = endpointId(end);
          if (joined.has(key) && !covered.has(key)) solder(drawn(at), 0.62, at);
        }
        continue;
      }
      for (const terminal of placedTerminals(view.part, view.definition)) {
        const key = `${id}/${terminal.end.terminal}`;
        const wires = joined.get(key) ?? 0;
        const hovered = key === this.#hoveredEnd;
        if (hovered || wires === 0) ring(drawn(terminal.at), hovered);
        else if (soldered.has(key)) continue;
        else if (plugged.has(key)) {
          // A bare leg disappears in the hole. A case that stands on its legs covers them.
          if (packageOf(view.part, view.definition)) continue;
          shapes.circle(drawn(terminal.at), 0.13).fill({ color: 0x050607, alpha: 0.7 });
        } else solder(drawn(terminal.at), wires > 1 ? 0.52 : 0.38, terminal.at);
      }
      const handle = handlePosition(view.part, view.definition);
      const isKnob = controlsOf(view.part, view.definition).some(({ kind }) => kind === 'turn');
      // A knob shows its own pointer, which is only marked as a handle when the pointer comes near.
      if (handle && isKnob) {
        if (id === this.#hovered) {
          shapes.circle(drawn(handle), 0.3).stroke({ width: 0.09, color: palette['bench-ink'] });
        }
      } else if (handle) {
        shapes
          .circle(drawn(handle), id === this.#hovered ? 0.4 : 0.32)
          .fill(palette['panel-raised'])
          .stroke({ width: 0.09, color: palette['bench-ink'] });
      }
    }
    for (const junction of Object.values(document.junctions)) {
      const hovered = junction.id === this.#hoveredEnd;
      const at = this.#drawnEnd(document, { junction: junction.id }) ?? junction.at;
      if (hovered || joined.get(junction.id) === 1) ring(at, hovered);
      else solder(at, 0.56, junction.at);
    }
  }

  /** Pins that are soldered into a board, and the holes of those that stand under their own case. */
  #solderedPins(document: CircuitDocument): { soldered: Set<string>; covered: Set<string> } {
    const soldered = new Set<string>();
    const covered = new Set<string>();
    for (const { plugged, from, to } of Object.values(document.wires)) {
      if (!plugged || !('part' in from) || !('part' in to)) continue;
      const view = this.#parts.get(from.part);
      if (!view || !this.#parts.get(to.part)?.definition.board?.isSoldered) continue;
      soldered.add(endpointId(from));
      const real = packageOf(view.part, view.definition);
      // Only the legs of a chip come out at its sides.
      if (real && real.outline !== 'DIP') covered.add(endpointId(to));
    }
    return { soldered, covered };
  }

  /** Lights up the holes that are connected with the one under the pointer, or with a held part. */
  #drawStrips(): void {
    this.#dirty = true;
    const shapes = this.#strips.clear();
    const document = this.#document;
    if (!document) return;
    const strips = [...(this.#overlay.strips ?? [])];
    const [part, terminal] = splitEnd(this.#hoveredEnd);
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
    const { wire, landings, contact, taker, box } = this.#overlay;
    const line = 1.5 / this.camera.scale;
    const target = (at: Point) =>
      shapes
        .circle(at, Math.max(0.45, TARGET_SIZE / this.camera.scale))
        .fill({ color: palette.good, alpha: 0.25 })
        .stroke({ width: Math.max(0.1, line), color: palette.good });
    const end = wire?.points.at(-1);
    if (wire?.joins && end) target(end);
    // The bare end of the wire in the hand.
    const tip = this.#pulled?.points.at(-1);
    if (tip && !wire?.joins) shapes.circle(tip, 0.2).fill(0xd9a066);
    for (const landing of landings ?? []) target(landing.target.at);
    if (contact) target(contact);
    const taking = taker && this.#parts.get(taker.part);
    if (taker && taking) {
      const color = taker.fits ? palette.good : palette.danger;
      const boxes = [partBox(taking.part, taking.definition)];
      boxes.push(...(this.#labels.get(taker.part)?.boxes ?? []));
      const around = boxAround(
        boxes.flatMap(({ x, y, width, height }) => [
          { x: x - 0.2, y: y - 0.2 },
          { x: x + width + 0.2, y: y + height + 0.2 },
        ]),
      );
      if (around) {
        shapes.box(around, 0.25).fill({ color, alpha: 0.18 }).stroke({ width: line, color });
      }
    }
    if (box) {
      shapes
        .box(box)
        .fill({ color: palette.accent, alpha: 0.12 })
        .stroke({ width: line, color: palette.accent });
    }
  }
}

/** Makes up for a change in the document, so that the part is drawn where and how it was. */
function displace(pose: Pose, from: Part, to: Part): void {
  pose.x += from.at.x - to.at.x;
  pose.y += from.at.y - to.at.y;
  if (from.mirrored === to.mirrored) {
    pose.angle = shorterTurn(pose.angle + from.rotation - to.rotation);
  } else {
    pose.flip = -pose.flip;
    pose.angle = shorterTurn(from.rotation + to.rotation - pose.angle);
  }
}

const shorterTurn = (degrees: number): number => degrees - 360 * Math.round(degrees / 360);

function clonePose(pose: Pose): Pose {
  return Object.assign(new Pose(), {
    x: pose.x,
    y: pose.y,
    angle: pose.angle,
    flip: pose.flip,
    lift: pose.lift,
    shown: pose.shown,
  });
}

/** Whether a part looks the same as before, only somewhere else. */
const isOnlyMoved = (a: Part, b: Part): boolean =>
  a.type === b.type &&
  a.name === b.name &&
  a.rotation === b.rotation &&
  a.mirrored === b.mirrored &&
  a.preset === b.preset &&
  a.onBoard === b.onBoard &&
  a.params === b.params;

const connectionKey = ({ from, to }: { from: Endpoint; to: Endpoint }): string =>
  [endpointId(from), endpointId(to)].sort().join(' ');

const NO_LEVELS: ReadonlyMap<string, Level> = new Map();

/** Names of terminals can have a slash as well, such as '/clr'. */
function splitEnd(end: string | null): [part?: string, terminal?: string] {
  const at = end?.indexOf('/') ?? -1;
  return end && at >= 0 ? [end.slice(0, at), end.slice(at + 1)] : [];
}

/** The pins of parts that are in the holes of a breadboard, where nothing is soldered. */
const pluggedEnds = (document: CircuitDocument): Set<string> =>
  new Set(
    Object.values(document.wires).flatMap((wire) => (wire.plugged ? [endpointId(wire.from)] : [])),
  );
