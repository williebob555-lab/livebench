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
import { cableEnd, layCables } from '../wiring/cables.ts';
import type { PlacedLead } from '../wiring/leads.ts';
import type { Camera } from './camera.ts';

/** How fast a cable follows, and how soon it stops swinging. */
const STIFFNESS = 190;
const DAMPING = 17;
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
}

/**
 * Draws the leads of the instruments over everything else: plugs, cables and probes. A cable
 * swings into its new place when something moves, and costs nothing while it lies still.
 */
export class CableLayer {
  readonly canvas = document.createElement('canvas');
  readonly #pen: CanvasRenderingContext2D;
  readonly #cables = new Map<string, Cable>();
  #isMoving = false;
  #isDirty = true;
  #rest = 0;
  reducedMotion = false;
  #offsetOf: (part: string) => Point = () => ({ x: 0, y: 0 });

  constructor() {
    const pen = this.canvas.getContext('2d');
    if (!pen) throw new Error('2D canvas is not available');
    this.#pen = pen;
    this.canvas.className = 'ws-cables';
  }

  setLeads(circuit: CircuitDocument, catalog: Catalog, leads: readonly PlacedLead[]): void {
    const shapes = layCables(circuit, catalog, leads);
    const gone = new Set(this.#cables.keys());
    leads.forEach((lead, index) => {
      const key = `${lead.part}/${lead.terminal}`;
      const target = shapes[index] as Point[];
      const angle = (Math.atan2(lead.tail.x, -lead.tail.y) * 180) / Math.PI;
      const known = this.#cables.get(key);
      gone.delete(key);
      if (known && known.points.length === target.length && !this.reducedMotion) {
        known.placed = lead;
        known.lead = lead;
        known.target = target;
        // The shorter way round.
        known.angle += 360 * Math.round((angle - known.angle) / 360);
      } else {
        const speeds = target.map(() => ({ x: 0, y: 0 }));
        const points = target.map((point) => ({ ...point }));
        this.#cables.set(key, { placed: lead, lead, target, points, speeds, angle, turning: 0 });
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
    this.#isMoving = true;
    this.#isDirty = true;
  }

  #shift(): void {
    const none = { x: 0, y: 0 };
    for (const cable of this.#cables.values()) {
      const { placed } = cable;
      const own = this.#offsetOf(placed.part);
      // A tip that hangs at its instrument goes with it, and one on a part goes with that.
      const tip = placed.on ? this.#offsetOf(placed.on) : placed.parked ? own : none;
      const probe = placed.onProbe ? this.#probeOf(cable) : undefined;
      const from = probe ? minus(probe.lead.tip, probe.placed.tip) : own;
      cable.lead =
        isNone(from) && isNone(tip)
          ? placed
          : { ...placed, from: plus(placed.from, from), tip: plus(placed.tip, tip) };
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
      if (fastest < STILL && this.#rest < STEP) this.#isMoving = fastest > 0;
      this.#isDirty = true;
    }
    if (!this.#isDirty) return;
    this.#isDirty = false;
    this.#draw(camera);
  }

  /** One step of the movement. Returns the highest speed, or 0 when everything has arrived. */
  #swing(): number {
    let fastest = 0;
    for (const cable of this.#cables.values()) {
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
    }
    return fastest;
  }

  #draw(camera: Camera): void {
    const { canvas } = this;
    const pen = this.#pen;
    const ratio = window.devicePixelRatio;
    const width = Math.round(camera.width * ratio);
    const height = Math.round(camera.height * ratio);
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
    }
    pen.setTransform(1, 0, 0, 1, 0, 0);
    pen.clearRect(0, 0, width, height);
    if (this.#cables.size === 0) return;
    const unit = camera.scale * ratio;
    const origin = camera.toScreen({ x: 0, y: 0 });
    pen.setTransform(unit, 0, 0, unit, origin.x * ratio, origin.y * ratio);

    const cables = [...this.#cables.values()];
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
    for (const { lead, angle } of cables)
      if (lead.kind !== 'probe') paintTip(pen, lead, angle, unit);
    for (const { lead, angle } of cables)
      if (lead.kind === 'probe') paintTip(pen, lead, angle, unit);
  }
}

const plus = (a: Point, b: Point): Point => ({ x: a.x + b.x, y: a.y + b.y });
const minus = (a: Point, b: Point): Point => ({ x: a.x - b.x, y: a.y - b.y });
const isNone = ({ x, y }: Point): boolean => x === 0 && y === 0;
