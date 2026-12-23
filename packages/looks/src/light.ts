import type { Point } from '@livebench/catalog';

/**
 * One lamp stands at the upper left of the bench, in front of it. Everything with height is shaded
 * from it, so a part that is turned keeps its highlight on the side of the lamp.
 */
const LAMP = { x: -0.42, y: -0.6, z: 0.68 };

export type Pen = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;
type Rgb = readonly [number, number, number];

const parsed = new Map<string, Rgb>();

function rgb(color: string): Rgb {
  let value = parsed.get(color);
  if (!value) {
    const number = Number.parseInt(color.slice(1), 16);
    value = [(number >> 16) & 255, (number >> 8) & 255, number & 255];
    parsed.set(color, value);
  }
  return value;
}

/** Positive amounts go towards white, negative ones towards black. */
export function tone(color: string, amount: number, alpha = 1): string {
  const target = amount > 0 ? 255 : 0;
  const share = Math.min(1, Math.abs(amount));
  const [r, g, b] = rgb(color).map((channel) => Math.round(channel + (target - channel) * share));
  return `rgb(${r} ${g} ${b} / ${alpha})`;
}

export interface Surface {
  color: string;
  /** 0 is chalk, 1 is glass or polished metal. */
  gloss?: number;
}

/** Paints lit shapes in grid units, in the part's own directions. */
export class Brush {
  readonly pen: Pen;
  readonly #lamp: { x: number; y: number; z: number };
  readonly #mirrored: boolean;
  readonly #rotation: number;

  constructor(pen: Pen, rotation = 0, mirrored = false) {
    this.pen = pen;
    this.#mirrored = mirrored;
    this.#rotation = rotation;
    const angle = (-rotation * Math.PI) / 180;
    const x = LAMP.x * Math.cos(angle) - LAMP.y * Math.sin(angle);
    const y = LAMP.x * Math.sin(angle) + LAMP.y * Math.cos(angle);
    this.#lamp = { x: mirrored ? -x : x, y, z: LAMP.z };
    pen.lineCap = 'round';
    pen.lineJoin = 'round';
  }

  #shade({ color, gloss = 0.4 }: Surface, x: number, y: number, z: number): string {
    const lamp = this.#lamp;
    const facing = Math.max(0, x * lamp.x + y * lamp.y + z * lamp.z);
    // The reflection towards the viewer, who looks straight down.
    const reflected = Math.max(0, 2 * facing * z - lamp.z);
    const shine = gloss * reflected ** (8 + 40 * gloss) * 0.9;
    const light = 0.3 + 0.95 * facing;
    const channels = rgb(color).map((channel) =>
      Math.round(Math.min(255, channel * light + 255 * shine)),
    );
    return `rgb(${channels.join(' ')})`;
  }

  /** Fills a path as a cylinder lying along x or y. */
  cylinder(path: Path2D, axis: 'x' | 'y', centre: number, radius: number, surface: Surface): void {
    const from = centre - radius;
    const to = centre + radius;
    const gradient =
      axis === 'x'
        ? this.pen.createLinearGradient(0, from, 0, to)
        : this.pen.createLinearGradient(from, 0, to, 0);
    const steps = 24;
    for (let step = 0; step <= steps; step += 1) {
      const across = Math.max(-0.995, Math.min(0.995, (2 * step) / steps - 1));
      const up = Math.sqrt(1 - across * across);
      gradient.addColorStop(
        step / steps,
        axis === 'x' ? this.#shade(surface, 0, across, up) : this.#shade(surface, across, 0, up),
      );
    }
    this.pen.fillStyle = gradient;
    this.pen.fill(path);
  }

  /** A ball, or with `height` below 1 a flatter dome. */
  dome(at: Point, radius: number, surface: Surface, height = 1): void {
    const { x: lx, y: ly } = this.#lamp;
    const flat = Math.hypot(lx, ly);
    // The brightest spot lies where the surface faces the lamp.
    const spot = { x: at.x + lx * radius * 0.62, y: at.y + ly * radius * 0.62 };
    const gradient = this.pen.createRadialGradient(spot.x, spot.y, 0, at.x, at.y, radius * 1.02);
    const steps = 14;
    for (let step = 0; step <= steps; step += 1) {
      const t = step / steps;
      const lean = -flat * 0.62 + t * (1 + flat * 0.62);
      const across = Math.max(-0.98, Math.min(0.98, lean)) * height;
      const up = Math.sqrt(1 - across * across);
      gradient.addColorStop(
        t,
        this.#shade(surface, (-lx / flat) * across, (-ly / flat) * across, up),
      );
    }
    this.pen.fillStyle = gradient;
    this.pen.fill(circle(at, radius));
  }

  /** A flat top with a chamfer around it that catches the light. */
  slab(path: Path2D, box: Extent, surface: Surface, chamfer = 0.12): void {
    const { pen } = this;
    pen.fillStyle = this.across(box, tone(surface.color, 0.07), tone(surface.color, -0.14));
    pen.fill(path);
    pen.save();
    pen.clip(path);
    pen.lineWidth = chamfer * 2;
    const strength = 0.3 + 0.4 * (surface.gloss ?? 0.4);
    pen.strokeStyle = this.across(
      box,
      `rgb(255 255 255 / ${strength})`,
      'rgb(0 0 0 / 0.55)',
      'rgb(128 128 128 / 0)',
    );
    pen.stroke(path);
    pen.restore();
  }

  /** A hollow or hole: dark on the lamp's side, lit on the far one. */
  hollow(path: Path2D, box: Extent, color: string, depth = 0.1): void {
    const { pen } = this;
    pen.fillStyle = color;
    pen.fill(path);
    pen.save();
    pen.clip(path);
    pen.lineWidth = depth * 2;
    pen.strokeStyle = this.across(
      box,
      'rgb(0 0 0 / 0.75)',
      'rgb(255 255 255 / 0.22)',
      'rgb(0 0 0 / 0.1)',
    );
    pen.stroke(path);
    pen.restore();
  }

  /** A gradient over a box, from the side of the lamp to the far side. */
  across(box: Extent, near: string, far: string, middle?: string): CanvasGradient {
    const { x: lx, y: ly } = this.#lamp;
    const flat = Math.hypot(lx, ly);
    const reach = (Math.abs(lx) * box.width + Math.abs(ly) * box.height) / flat / 2;
    const cx = box.x + box.width / 2;
    const cy = box.y + box.height / 2;
    const dx = (lx / flat) * reach;
    const dy = (ly / flat) * reach;
    const gradient = this.pen.createLinearGradient(cx + dx, cy + dy, cx - dx, cy - dy);
    gradient.addColorStop(0, near);
    if (middle) gradient.addColorStop(0.5, middle);
    gradient.addColorStop(1, far);
    return gradient;
  }

  /** A point moved towards the lamp, for reflections. */
  towardsLamp(at: Point, distance: number): Point {
    const { x, y } = this.#lamp;
    const flat = Math.hypot(x, y);
    return { x: at.x + (x / flat) * distance, y: at.y + (y / flat) * distance };
  }

  line(path: Path2D, color: string | CanvasGradient, width: number): void {
    this.pen.strokeStyle = color;
    this.pen.lineWidth = width;
    this.pen.stroke(path);
  }

  fill(path: Path2D, color: string | CanvasGradient): void {
    this.pen.fillStyle = color;
    this.pen.fill(path);
  }

  within(path: Path2D, paint: () => void): void {
    this.pen.save();
    this.pen.clip(path);
    paint();
    this.pen.restore();
  }

  /** Printed on the part. It turns with the part, but is never upside down or mirrored. */
  print(text: string, at: Point, size: number, color: string, maxWidth?: number): void {
    printText(this.pen, text, at, size, color, this.#rotation, this.#mirrored, maxWidth);
  }
}

/** Writes on a part that lies turned, so that it can be read from below or from the right. */
export function printText(
  pen: Pen,
  text: string,
  at: Point,
  size: number,
  color: string,
  rotation: number,
  mirrored: boolean,
  maxWidth?: number,
): void {
  pen.save();
  pen.translate(at.x, at.y);
  if (mirrored) pen.scale(-1, 1);
  const turned = mirrored ? (360 - rotation) % 360 : rotation;
  if (turned === 180 || turned === 90) pen.rotate(Math.PI);
  // Fonts below one pixel are not reliable, so the text is laid out large and scaled down.
  pen.scale(size / 100, size / 100);
  pen.font = '600 100px "Inter Variable", "Segoe UI", system-ui, sans-serif';
  pen.textAlign = 'center';
  pen.textBaseline = 'middle';
  pen.fillStyle = color;
  pen.fillText(text, 0, 4, maxWidth === undefined ? undefined : (maxWidth * 100) / size);
  pen.restore();
}

export interface Extent {
  x: number;
  y: number;
  width: number;
  height: number;
}

export const box = (x: number, y: number, width: number, height: number): Extent => ({
  x,
  y,
  width,
  height,
});

export function rounded({ x, y, width, height }: Extent, radius: number | number[]): Path2D {
  const path = new Path2D();
  path.roundRect(x, y, width, height, radius);
  return path;
}

export function circle({ x, y }: Point, radius: number): Path2D {
  const path = new Path2D();
  path.arc(x, y, radius, 0, 2 * Math.PI);
  return path;
}

export const around = ({ x, y }: Point, radius: number): Extent =>
  box(x - radius, y - radius, 2 * radius, 2 * radius);
