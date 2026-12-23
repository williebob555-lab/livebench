import type { Catalog, Point } from '@livebench/catalog';
import type { CircuitDocument } from '@livebench/document';
import {
  cableColor,
  cableRadius,
  paintCable,
  paintPlug,
  paintSleeve,
  paintTip,
} from '../looks/leads.ts';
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
        known.lead = lead;
        known.target = target;
        // The shorter way round.
        known.angle += 360 * Math.round((angle - known.angle) / 360);
      } else {
        const speeds = target.map(() => ({ x: 0, y: 0 }));
        const points = target.map((point) => ({ ...point }));
        this.#cables.set(key, { lead, target, points, speeds, angle, turning: 0 });
      }
    });
    for (const key of gone) this.#cables.delete(key);
    this.#isMoving = true;
    this.#isDirty = true;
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
      const { points, speeds, target, lead } = cable;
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
        const to = { x: goal.x + drift.x * near, y: goal.y + drift.y * near };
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
