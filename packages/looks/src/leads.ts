import type { Point } from '@livebench/catalog';
import { around, Brush, box, circle, type Pen, rounded, tone } from './light.ts';

const STEEL = { color: '#c3c9d0', gloss: 0.95 };
/** Lighter than real black plastic, or it would vanish on a dark bench. */
const BLACK = '#30353c';

const plastic = (color: string): string => (isBlack(color) ? BLACK : color);

function isBlack(color: string): boolean {
  const value = Number.parseInt(color.slice(1), 16);
  return Math.max(value >> 16, (value >> 8) & 255, value & 255) < 60;
}

/** The outer radius of a cable, in grid units. */
/** What has to be known about an instrument's lead to draw it. */
export interface LeadLook {
  kind: 'probe' | 'clip' | 'plug';
  /** As #rrggbb. */
  color: string;
  connector: 'bnc' | 'banana';
  /** The position of the slide switch on the probe, if it has one. */
  tenfold: boolean | undefined;
  from: Point;
  tip: Point;
  /** Leaves the handle of a probe instead of a socket. */
  onProbe: boolean;
}

export function cableRadius(lead: LeadLook): number {
  if (lead.onProbe) return 0.085;
  return lead.connector === 'bnc' && lead.kind === 'probe' ? 0.17 : 0.145;
}

/** A probe's cable takes a little of its channel's colour, so that it can be followed. */
export function cableColor(lead: LeadLook): string {
  if (lead.connector !== 'bnc' || lead.kind !== 'probe') return plastic(lead.color);
  return mix(BLACK, lead.color, 0.2);
}

function mix(a: string, b: string, share: number): string {
  const from = Number.parseInt(a.slice(1), 16);
  const to = Number.parseInt(b.slice(1), 16);
  const channel = (shift: number) => {
    const start = (from >> shift) & 255;
    return Math.round(start + (((to >> shift) & 255) - start) * share) << shift;
  };
  const color = channel(16) | channel(8) | channel(0);
  return `#${color.toString(16).padStart(6, '0')}`;
}

function curve(points: readonly Point[]): Path2D {
  const path = new Path2D();
  const [first] = points;
  if (!first) return path;
  path.moveTo(first.x, first.y);
  for (let index = 1; index + 1 < points.length; index += 1) {
    const at = points[index] as Point;
    const next = points[index + 1] as Point;
    path.quadraticCurveTo(at.x, at.y, (at.x + next.x) / 2, (at.y + next.y) / 2);
  }
  const last = points.at(-1) as Point;
  path.lineTo(last.x, last.y);
  return path;
}

/** Paints a shadow for whatever `paint` draws. `unit` is the size of a grid unit in pixels. */
export function withShadow(pen: Pen, unit: number, height: number, paint: () => void): void {
  pen.save();
  pen.shadowColor = 'rgb(0 0 0 / 0.6)';
  pen.shadowBlur = height * 1.1 * unit;
  pen.shadowOffsetX = height * 0.42 * unit;
  pen.shadowOffsetY = height * 0.72 * unit;
  paint();
  pen.restore();
}

/** A round, slightly glossy cable. */
export function paintCable(
  pen: Pen,
  points: readonly Point[],
  color: string,
  radius: number,
  unit: number,
): void {
  const path = curve(points);
  pen.lineCap = 'butt';
  pen.lineJoin = 'round';
  withShadow(pen, unit, 0.55, () => pass(pen, path, '#07090b', 2 * radius + 0.06, 0));
  paintRound(pen, path, color, radius, unit);
}

function pass(pen: Pen, path: Path2D, style: string, width: number, shift: number): void {
  pen.save();
  pen.translate(-0.57 * shift, -0.82 * shift);
  pen.strokeStyle = style;
  pen.lineWidth = width;
  pen.stroke(path);
  pen.restore();
}

/** Narrower and lighter strokes, each a little closer to the lamp, make a line look round. */
function paintRound(pen: Pen, path: Path2D, color: string, radius: number, unit: number): void {
  const steps = Math.min(12, Math.max(3, Math.round(radius * unit * 0.8)));
  for (let step = 0; step <= steps; step += 1) {
    const t = step / steps;
    const shade = tone(color, -0.5 + 0.78 * Math.sin((t * Math.PI) / 2));
    pass(pen, path, shade, 2 * radius * (1 - 0.82 * t), 0.44 * radius * t);
  }
  pass(pen, path, 'rgb(255 255 255 / 0.32)', 0.18 * radius, 0.5 * radius);
}

/** The plug in the front of an instrument, seen from the front, before its cable. */
export function paintPlug(pen: Pen, lead: LeadLook, unit: number): void {
  pen.save();
  pen.translate(lead.from.x, lead.from.y);
  const brush = new Brush(pen);
  const middle = { x: 0, y: 0 };
  if (lead.connector === 'bnc') {
    withShadow(pen, unit, 0.5, () => brush.fill(circle(middle, 0.66), '#0b0d10'));
    const ridges = 28;
    const collar = new Path2D();
    for (let index = 0; index < ridges * 2; index += 1) {
      const angle = (index * Math.PI) / ridges;
      const reach = index % 2 === 0 ? 0.68 : 0.62;
      collar.lineTo(reach * Math.cos(angle), reach * Math.sin(angle));
    }
    collar.closePath();
    brush.slab(collar, around(middle, 0.68), { color: '#a9afb6', gloss: 1 }, 0.1);
    for (let index = 0; index < ridges; index += 1) {
      const angle = (index * 2 * Math.PI) / ridges;
      const ridge = new Path2D();
      ridge.moveTo(0.5 * Math.cos(angle), 0.5 * Math.sin(angle));
      ridge.lineTo(0.64 * Math.cos(angle), 0.64 * Math.sin(angle));
      brush.line(ridge, 'rgb(0 0 0 / 0.35)', 0.025);
    }
    brush.slab(circle(middle, 0.48), around(middle, 0.48), STEEL, 0.07);
  } else {
    withShadow(pen, unit, 0.5, () => brush.fill(circle(middle, 0.42), '#0b0d10'));
    brush.slab(circle(middle, 0.42), around(middle, 0.42), {
      color: plastic(lead.color),
      gloss: 0.9,
    });
  }
  pen.restore();
}

/** The rubber sleeve where the cable leaves its plug, on top of the cable. */
export function paintSleeve(
  pen: Pen,
  lead: LeadLook,
  points: readonly Point[],
  unit: number,
): void {
  const isBnc = lead.connector === 'bnc';
  const start = isBnc ? 0.34 : 0.3;
  const color = isBnc ? BLACK : plastic(lead.color);
  const brush = new Brush(pen);
  const steps = 7;
  let travelled = 0;
  let index = 1;
  const at = (distance: number): Point => {
    while (index < points.length - 1) {
      const a = points[index - 1] as Point;
      const b = points[index] as Point;
      const length = Math.hypot(b.x - a.x, b.y - a.y);
      if (travelled + length >= distance) {
        const t = length > 0 ? (distance - travelled) / length : 0;
        return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
      }
      travelled += length;
      index += 1;
    }
    return points.at(-1) as Point;
  };
  const spots = Array.from({ length: steps }, (_, step) => at(step * 0.17)).map((spot, step) => ({
    spot,
    radius: start - ((start - cableRadius(lead) - 0.03) * step) / (steps - 1),
  }));
  // Drawn from the cable towards the plug, because the plug end is nearest to the eye.
  for (const { spot, radius } of spots.reverse()) {
    brush.fill(circle(spot, radius + 0.03), '#07090b');
    brush.dome(spot, radius, { color, gloss: 0.7 }, 0.85);
  }
  if (lead.kind === 'probe' && isBnc) {
    const ring = curve([at(1.15), at(1.25), at(1.42)]);
    pen.lineCap = 'butt';
    pass(pen, ring, '#07090b', 0.5, 0);
    paintRound(pen, ring, lead.color, 0.21, unit);
  }
}

/** The loose end of a lead. Its tip is at the origin and its handle points up. */
export function paintTip(pen: Pen, lead: LeadLook, angle: number, unit: number): void {
  pen.save();
  pen.translate(lead.tip.x, lead.tip.y);
  pen.rotate((angle * Math.PI) / 180);
  const brush = new Brush(pen, angle);
  if (lead.kind !== 'probe') clip(brush, plastic(lead.color), unit);
  else if (lead.connector === 'bnc') hookProbe(brush, lead, unit);
  else needleProbe(brush, plastic(lead.color), unit);
  pen.restore();
}

/** An outline symmetric about the axis, from pairs of distance from the tip and half width. */
function turned(profile: readonly (readonly [number, number])[]): Path2D {
  const path = new Path2D();
  const side = (list: readonly (readonly [number, number])[], sign: number, begin: boolean) => {
    list.forEach(([y, half], index) => {
      const at = { x: sign * half, y: -y };
      if (index === 0) {
        if (begin) path.moveTo(at.x, at.y);
        else path.lineTo(at.x, at.y);
        return;
      }
      const [beforeY, beforeHalf] = list[index - 1] as readonly [number, number];
      const middle = -(beforeY + y) / 2;
      path.bezierCurveTo(sign * beforeHalf, middle, at.x, middle, at.x, at.y);
    });
  };
  side(profile, -1, true);
  side([...profile].reverse(), 1, false);
  path.closePath();
  return path;
}

const outline = (brush: Brush, path: Path2D) => brush.line(path, 'rgb(5 7 9 / 0.9)', 0.05);

function strainRelief(brush: Brush, from: number, to: number, start: number, color: string): void {
  const ribs = 5;
  const step = (to - from) / ribs;
  for (let index = ribs - 1; index >= 0; index -= 1) {
    const half = start - ((start - 0.17) * index) / ribs;
    const rib = rounded(box(-half, -(from + (index + 1) * step), 2 * half, step * 0.78), 0.05);
    outline(brush, rib);
    brush.cylinder(rib, 'y', 0, half, { color, gloss: 0.5 });
  }
}

/** Two sprung steel jaws in a bulging rubber boot. */
function clip(brush: Brush, color: string, unit: number): void {
  const jaws = new Path2D(
    'M-.02 0L-.13 -.1L-.2 -.75H.2L.13 -.1L.02 0L.045 -.14L-.03 -.2L.04 -.27L-.04 -.34L.04 -.41L-.04 -.48L.035 -.55L-.03 -.62L-.03 -.2L-.045 -.14Z',
  );
  const boot = turned([
    [0.58, 0.2],
    [0.72, 0.25],
    [1.05, 0.36],
    [1.5, 0.27],
    [1.72, 0.2],
  ]);
  withShadow(brush.pen, unit, 0.5, () => {
    brush.fill(jaws, '#0b0d10');
    brush.fill(boot, '#0b0d10');
  });
  outline(brush, jaws);
  brush.cylinder(jaws, 'y', 0, 0.21, STEEL);
  brush.line(new Path2D('M0 -.1L.03 -.2L-.03 -.3L.03 -.4L-.03 -.5L0 -.6'), '#20252b', 0.035);
  strainRelief(brush, 1.62, 2, 0.21, color);
  outline(brush, boot);
  brush.cylinder(boot, 'y', 0, 0.37, { color, gloss: 0.85 });
  // Grips for finger and thumb.
  for (let index = 0; index < 3; index += 1) {
    const y = -0.92 - index * 0.13;
    const grip = new Path2D(`M-.17 ${y}Q0 ${y - 0.05} .17 ${y}`);
    brush.line(grip, 'rgb(0 0 0 / 0.35)', 0.045);
    brush.line(
      new Path2D(`M-.17 ${y + 0.04}Q0 ${y - 0.01} .17 ${y + 0.04}`),
      'rgb(255 255 255 / 0.14)',
      0.025,
    );
  }
}

/** An oscilloscope probe: spring hook, finger guard, slide switch and channel ring. */
function hookProbe(brush: Brush, lead: LeadLook, unit: number): void {
  const { pen } = brush;
  const hook = new Path2D('M.075 -.09A.08 .08 0 1 1 -.055 -.07L-.02 -.42');
  const sleeve = turned([
    [0.3, 0.075],
    [0.55, 0.11],
    [1, 0.2],
    [1.42, 0.22],
  ]);
  const guard = rounded(box(-0.52, -1.62, 1.04, 0.24), 0.11);
  const body = turned([
    [1.55, 0.27],
    [2, 0.25],
    [2.9, 0.3],
    [3.45, 0.3],
    [3.58, 0.24],
  ]);
  withShadow(pen, unit, 0.65, () => {
    for (const path of [sleeve, guard, body]) brush.fill(path, '#0b0d10');
  });
  brush.line(hook, '#0b0d10', 0.1);
  brush.line(hook, '#d9dee4', 0.055);
  outline(brush, sleeve);
  brush.cylinder(sleeve, 'y', 0, 0.23, { color: '#2a2e34', gloss: 0.9 });
  strainRelief(brush, 3.5, 4.2, 0.25, '#2a2e34');
  outline(brush, body);
  brush.cylinder(body, 'y', 0, 0.31, { color: '#434a53', gloss: 0.8 });
  outline(brush, guard);
  brush.cylinder(guard, 'y', 0, 0.54, { color: '#353b43', gloss: 0.7 });
  const lip = new Path2D('M-.42 -1.57H.42');
  brush.line(lip, 'rgb(255 255 255 / 0.22)', 0.035);

  const ring = rounded(box(-0.305, -3.38, 0.61, 0.24), 0.03);
  outline(brush, ring);
  brush.cylinder(ring, 'y', 0, 0.31, { color: lead.color, gloss: 0.7 });

  if (lead.tenfold !== undefined) {
    const slot = box(-0.1, -2.72, 0.2, 0.62);
    brush.hollow(rounded(slot, 0.05), slot, '#14171b', 0.04);
    const key = box(-0.08, lead.tenfold ? -2.7 : -2.4, 0.16, 0.28);
    brush.slab(rounded(key, 0.03), key, { color: '#d5d9de', gloss: 0.6 }, 0.03);
    brush.print(lead.tenfold ? '10X' : '1X', { x: 0, y: -2.94 }, 0.2, '#e8ecf1');
  }
}

/** A multimeter probe: a needle in a slim handle with a guard. */
function needleProbe(brush: Brush, color: string, unit: number): void {
  const needle = turned([
    [0, 0.008],
    [0.16, 0.05],
    [0.9, 0.05],
  ]);
  const nose = turned([
    [0.75, 0.1],
    [1.1, 0.16],
    [1.5, 0.2],
  ]);
  const guard = rounded(box(-0.42, -1.7, 0.84, 0.22), 0.1);
  const handle = turned([
    [1.6, 0.22],
    [2.1, 0.27],
    [3.1, 0.25],
    [3.65, 0.22],
  ]);
  withShadow(brush.pen, unit, 0.65, () => {
    for (const path of [needle, nose, guard, handle]) brush.fill(path, '#0b0d10');
  });
  outline(brush, needle);
  brush.cylinder(needle, 'y', 0, 0.055, STEEL);
  outline(brush, nose);
  brush.cylinder(nose, 'y', 0, 0.21, { color, gloss: 0.75 });
  strainRelief(brush, 3.55, 4.2, 0.22, color);
  outline(brush, handle);
  brush.cylinder(handle, 'y', 0, 0.28, { color, gloss: 0.75 });
  for (let index = 0; index < 6; index += 1) {
    const y = -2.05 - index * 0.17;
    brush.line(new Path2D(`M-.2 ${y}H.2`), 'rgb(0 0 0 / 0.4)', 0.05);
    brush.line(new Path2D(`M-.2 ${y + 0.05}H.2`), 'rgb(255 255 255 / 0.13)', 0.025);
  }
  outline(brush, guard);
  brush.cylinder(guard, 'y', 0, 0.44, { color, gloss: 0.7 });
}
