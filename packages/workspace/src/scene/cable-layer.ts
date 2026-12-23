import type { Catalog, Point } from '@livebench/catalog';
import type { CircuitDocument } from '@livebench/document';
import {
  cableColor,
  cableRadius,
  paintCable,
  paintPlug,
  paintSleeve,
  paintTip,
} from '@livebench/looks';
import { CableRouter, cableEnd } from '../wiring/cables.ts';
import type { PlacedLead } from '../wiring/leads.ts';
import type { Camera } from './camera.ts';

/** How fast a cable follows, and how soon it stops swinging. */
const STIFFNESS = 260;
const DAMPING = 26;
/** Below this speed, in grid units per second, a cable lies still. */
const STILL = 0.02;
const STEP = 1 / 120;

interface Cable {
  /** As it belongs. */
  placed: PlacedLead;
  /** As it is drawn, while its instrument or what it touches is on the move. */
  lead: PlacedLead;
  target: Point[];
  points: Point[];
  speeds: Point[];
  angle: number;
  turning: number;
  isMoving: boolean;
}

/**
 * Draws the leads of the instruments over everything else: plugs, cables and probes. A cable
 * swings into its new place when something moves, and costs nothing while it lies still.
 */
export class CableLayer {
  readonly canvas = document.createElement('canvas');
  readonly #pen: CanvasRenderingContext2D;
  /** The cables that lie still, which are painted again only when the view changes. */
  readonly #still = document.createElement('canvas');
  readonly #stillPen: CanvasRenderingContext2D;
  /** What is painted there. */
  #painted = '';
  readonly #router = new CableRouter();
  /** The one that moved last is at the end, and on top. */
  readonly #cables = new Map<string, Cable>();
  /** The circuit they belong to. */
  #circuit = '';
  #isMoving = false;
  #isDirty = true;
  #rest = 0;
  reducedMotion = false;
  #offsetOf: (part: string) => Point = () => ({ x: 0, y: 0 });

  constructor() {
    const pen = this.canvas.getContext('2d');
    const stillPen = this.#still.getContext('2d');
    if (!pen || !stillPen) throw new Error('2D canvas is not available');
    this.#pen = pen;
    this.#stillPen = stillPen;
    this.canvas.className = 'ws-cables';
  }

  /** `isMoving` tells that something is in the hand, so that it is not yet final. */
  setLeads(
    circuit: CircuitDocument,
    catalog: Catalog,
    leads: readonly PlacedLead[],
    isMoving: boolean,
  ): void {
    // Those of another circuit have nothing to do with these, even if they share a name.
    if (circuit.id !== this.#circuit) this.#cables.clear();
    this.#circuit = circuit.id;
    const shapes = this.#router.lay(circuit, catalog, leads, isMoving);
    const gone = new Set(this.#cables.keys());
    leads.forEach((lead, index) => {
      const key = `${lead.part}/${lead.terminal}`;
      const target = shapes[index] as Point[];
      const angle = (Math.atan2(lead.tail.x, -lead.tail.y) * 180) / Math.PI;
      const known = this.#cables.get(key);
      gone.delete(key);
      if (known?.target === target && isDrawnAlike(known.placed, lead)) {
        known.placed = lead;
        return;
      }
      if (known && known.points.length === target.length && !this.reducedMotion) {
        known.placed = lead;
        known.lead = lead;
        known.target = target;
        this.#wake(key, known);
        // The shorter way round.
        known.angle += 360 * Math.round((angle - known.angle) / 360);
      } else {
        const speeds = target.map(() => ({ x: 0, y: 0 }));
        const points = target.map((point) => ({ ...point }));
        this.#cables.set(key, {
          placed: lead,
          lead,
          target,
          points,
          speeds,
          angle,
          turning: 0,
          isMoving: true,
        });
      }
    });
    for (const key of gone) this.#cables.delete(key);
    this.#shift();
    this.#isMoving = true;
    this.#isDirty = true;
  }

  /** Keeps the ends at parts and instruments that are drawn away from their place. */
  follow(offsetOf: (part: string) => Point): void {
    this.#offsetOf = offsetOf;
    if (this.#cables.size === 0) return;
    this.#shift();
    this.#isDirty = true;
  }

  #wake(key: string, cable: Cable): void {
    cable.isMoving = true;
    this.#isMoving = true;
    this.#cables.delete(key);
    this.#cables.set(key, cable);
  }

  #shift(): void {
    const none = { x: 0, y: 0 };
    for (const [key, cable] of [...this.#cables]) {
      const { placed } = cable;
      const own = this.#offsetOf(placed.part);
      // A tip that hangs at its instrument goes with it, and one on a part goes with that.
      const tip = placed.on ? this.#offsetOf(placed.on) : placed.parked ? own : none;
      const probe = placed.onProbe ? this.#probeOf(cable) : undefined;
      const from = probe ? minus(probe.lead.tip, probe.placed.tip) : own;
      const lead =
        isNone(from) && isNone(tip)
          ? placed
          : { ...placed, from: plus(placed.from, from), tip: plus(placed.tip, tip) };
      const isShifted = !isAt(lead.from, cable.lead.from) || !isAt(lead.tip, cable.lead.tip);
      cable.lead = lead;
      if (isShifted) this.#wake(key, cable);
    }
  }

  /** The probe that a ground clip hangs from. Probes come before their clips. */
  #probeOf({ placed }: Cable): Cable | undefined {
    let nearest: Cable | undefined;
    let least = Number.POSITIVE_INFINITY;
    for (const cable of this.#cables.values()) {
      if (cable.placed.kind !== 'probe' || cable.placed.part !== placed.part) continue;
      const { tip } = cable.placed;
      const distance = Math.hypot(tip.x - placed.from.x, tip.y - placed.from.y);
      if (distance < least) [nearest, least] = [cable, distance];
    }
    return nearest;
  }

  cameraChanged(): void {
    this.#isDirty = true;
  }

  update(seconds: number, camera: Camera): void {
    if (this.#isMoving) {
      this.#rest = Math.min(0.05, this.#rest + seconds);
      let fastest = 0;
      for (; this.#rest >= STEP; this.#rest -= STEP) fastest = this.#swing();
      if (fastest < STILL && this.#rest < STEP) this.#isMoving = false;
      this.#isDirty = true;
    }
    if (!this.#isDirty) return;
    this.#isDirty = false;
    this.#draw(camera);
  }

  /** One step of the movement. Returns the highest speed, or 0 when everything has arrived. */
  #swing(): number {
    let any = 0;
    for (const cable of this.#cables.values()) {
      if (!cable.isMoving) continue;
      let fastest = 0;
      const { points, speeds, target, lead, placed } = cable;
      const start = minus(lead.from, placed.from);
      const wanted = (Math.atan2(lead.tail.x, -lead.tail.y) * 180) / Math.PI;
      const turn = 360 * Math.round((wanted - cable.angle) / 360);
      const off = wanted - turn - cable.angle;
      cable.turning += (off * 420 - cable.turning * 36) * STEP;
      cable.angle += cable.turning * STEP;
      fastest = Math.max(fastest, Math.abs(cable.turning) / 30, Math.abs(off) / 30);

      const count = points.length - 1;
      // The cable enters the handle where the handle is now, not where it is turning to.
      const direction = (cable.angle * Math.PI) / 180;
      const length = Math.hypot(cableEnd(lead).x - lead.tip.x, cableEnd(lead).y - lead.tip.y);
      const end = {
        x: lead.tip.x + Math.sin(direction) * length,
        y: lead.tip.y - Math.cos(direction) * length,
      };
      const last = target[count] as Point;
      const drift = { x: end.x - last.x, y: end.y - last.y };
      for (let index = 0; index <= count; index += 1) {
        const point = points[index] as Point;
        const speed = speeds[index] as Point;
        const goal = target[index] as Point;
        const t = index / count;
        const near = t ** 6;
        const far = (1 - t) ** 6;
        const to = {
          x: goal.x + drift.x * near + start.x * far,
          y: goal.y + drift.y * near + start.y * far,
        };
        if (index === 0 || index === count) {
          point.x = to.x;
          point.y = to.y;
          continue;
        }
        // The middle hangs loosely, the ends are held.
        const hold = STIFFNESS * (1 + 5 * (2 * t - 1) ** 4);
        const damping = DAMPING * (1 + 1.5 * (2 * t - 1) ** 4);
        const before = points[index - 1] as Point;
        const after = points[index + 1] as Point;
        const pull = 900;
        const goalBefore = target[index - 1] as Point;
        const goalAfter = target[index + 1] as Point;
        // Neighbours carry each other along, relative to the shape at rest.
        const bendX = before.x + after.x - 2 * point.x - (goalBefore.x + goalAfter.x - 2 * goal.x);
        const bendY = before.y + after.y - 2 * point.y - (goalBefore.y + goalAfter.y - 2 * goal.y);
        speed.x += ((to.x - point.x) * hold + bendX * pull - speed.x * damping) * STEP;
        speed.y += ((to.y - point.y) * hold + bendY * pull - speed.y * damping) * STEP;
        point.x += speed.x * STEP;
        point.y += speed.y * STEP;
        const rest = Math.hypot(to.x - point.x, to.y - point.y);
        fastest = Math.max(fastest, Math.hypot(speed.x, speed.y), rest);
      }
      if (fastest < STILL) {
        cable.isMoving = false;
        this.#painted = '';
      }
      any = Math.max(any, fastest);
    }
    return any;
  }

  #draw(camera: Camera): void {
    const ratio = window.devicePixelRatio;
    const width = Math.round(camera.width * ratio);
    const height = Math.round(camera.height * ratio);
    const unit = camera.scale * ratio;
    const origin = camera.toScreen({ x: 0, y: 0 });
    const x = origin.x * ratio;
    const y = origin.y * ratio;
    for (const canvas of [this.canvas, this.#still]) {
      if (canvas.width === width && canvas.height === height) continue;
      canvas.width = width;
      canvas.height = height;
      this.#painted = '';
    }
    const clear = (pen: CanvasRenderingContext2D) => {
      pen.setTransform(1, 0, 0, 1, 0, 0);
      pen.clearRect(0, 0, width, height);
    };
    const look = (pen: CanvasRenderingContext2D) => pen.setTransform(unit, 0, 0, unit, x, y);

    const still: Cable[] = [];
    const moving: Cable[] = [];
    let wanted = [x, y, unit, window.devicePixelRatio].join();
    for (const [key, cable] of this.#cables) {
      (cable.isMoving ? moving : still).push(cable);
      if (!cable.isMoving) wanted += `,${key}`;
    }
    if (wanted !== this.#painted) {
      this.#painted = wanted;
      clear(this.#stillPen);
      look(this.#stillPen);
      paint(this.#stillPen, still, unit);
    }
    clear(this.#pen);
    if (still.length > 0) this.#pen.drawImage(this.#still, 0, 0);
    look(this.#pen);
    paint(this.#pen, moving, unit);
  }
}

function paint(pen: CanvasRenderingContext2D, cables: readonly Cable[], unit: number): void {
  const plugged = new Set<string>();
  for (const { lead } of cables) {
    const place = `${lead.from.x},${lead.from.y}`;
    if (lead.onProbe || plugged.has(place)) continue;
    plugged.add(place);
    paintPlug(pen, lead, unit);
  }
  for (const { lead, points } of cables) {
    paintCable(pen, points, cableColor(lead), cableRadius(lead), unit);
  }
  for (const { lead, points } of cables) if (!lead.onProbe) paintSleeve(pen, lead, points, unit);
  // Probes last: they are what the user reaches for.
  for (const { lead, angle } of cables) if (lead.kind !== 'probe') paintTip(pen, lead, angle, unit);
  for (const { lead, angle } of cables) if (lead.kind === 'probe') paintTip(pen, lead, angle, unit);
}

const isDrawnAlike = (a: PlacedLead, b: PlacedLead): boolean =>
  a.color === b.color && a.tenfold === b.tenfold && a.on === b.on && a.connector === b.connector;
const isAt = (a: Point, b: Point): boolean => a.x === b.x && a.y === b.y;
const plus = (a: Point, b: Point): Point => ({ x: a.x + b.x, y: a.y + b.y });
const minus = (a: Point, b: Point): Point => ({ x: a.x - b.x, y: a.y - b.y });
const isNone = ({ x, y }: Point): boolean => x === 0 && y === 0;
