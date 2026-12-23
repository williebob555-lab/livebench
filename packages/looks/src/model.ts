import type { Point } from '@livebench/catalog';
import { type Extent, type Pen, printText } from './light.ts';
import { edgeDistance, type Field, LAMP, shade, shadeGround } from './render.ts';

export interface Turn {
  rotation?: number;
  mirrored?: boolean;
}

/** What something is made of. */
export interface Stuff {
  /** As #rrggbb. */
  color: string;
  /** 0 is a mirror, 1 is chalk. */
  rough?: number;
  metal?: number;
  /** Fine unevenness of the surface, from 0 to 1. */
  grain?: number;
}

type Height = (x: number, y: number) => number;

/** A point of a wire: where it is, and how high its middle lies above the bench. */
export type Bend = readonly [x: number, y: number, z: number];

/** Pixels that a length takes up. What is a whole number but for rounding errors stays that. */
export const pixels = (length: number, unit: number): number =>
  Math.max(1, Math.ceil(length * unit - 1e-6));

/**
 * A part as a solid thing: a height, a surface and a material for every pixel, seen from straight
 * above. Everything is given in grid units, in the part's own directions. Heights are measured from
 * the bench. Light and shadow come from the shape alone, so they stay right when the part is turned.
 */
export class Model {
  /** Prints on what has been built so far. */
  readonly pen: Pen;
  readonly #matter: Pen;
  readonly #mask: Pen;
  readonly #field: Field;
  readonly #turn: { cos: number; sin: number; side: number };
  readonly #rotation: number;

  /** `extent` is the turned one, which the pictures cover. */
  constructor(extent: Extent, turn: Turn, unit: number) {
    const width = Math.max(2, pixels(extent.width, unit));
    const height = Math.max(2, pixels(extent.height, unit));
    const size = width * height;
    this.#field = {
      width,
      height,
      unit,
      left: extent.x,
      top: extent.y,
      z: new Float32Array(size),
      nx: new Float32Array(size),
      ny: new Float32Array(size),
    };
    this.#rotation = turn.rotation ?? 0;
    const angle = (this.#rotation * Math.PI) / 180;
    this.#turn = { cos: Math.cos(angle), sin: Math.sin(angle), side: turn.mirrored ? -1 : 1 };
    const make = (): Pen => {
      const pen = new OffscreenCanvas(width, height).getContext('2d', { willReadFrequently: true });
      if (!pen) throw new Error('2D canvas is not available');
      pen.setTransform(unit, 0, 0, unit, -extent.x * unit, -extent.y * unit);
      pen.rotate(angle);
      if (turn.mirrored) pen.scale(-1, 1);
      pen.lineCap = 'round';
      pen.lineJoin = 'round';
      return pen;
    };
    this.pen = make();
    this.#matter = make();
    this.#mask = make();
  }

  /** Any shape: `height` says how high it is at each place inside the path. */
  solid(path: Path2D, area: Extent, stuff: Stuff, height: Height, stroke = 0): void {
    const region = this.#cover(path, area, stuff, stroke);
    if (!region) return;
    const { field, mask, x0, y0, columns, rows } = region;
    const { cos, sin, side } = this.#turn;
    const step = 0.6 / field.unit;
    for (let row = 0; row < rows; row += 1) {
      for (let column = 0; column < columns; column += 1) {
        const cover = mask[row * columns + column] as number;
        if (cover === 0) continue;
        const benchX = field.left + (x0 + column + 0.5) / field.unit;
        const benchY = field.top + (y0 + row + 0.5) / field.unit;
        const x = side * (benchX * cos + benchY * sin);
        const y = -benchX * sin + benchY * cos;
        const z = height(x, y);
        const gx = (height(x + step, y) - height(x - step, y)) / (2 * step);
        const gy = (height(x, y + step) - height(x, y - step)) / (2 * step);
        const size = 1 / Math.sqrt(1 + gx * gx + gy * gy);
        const nx = -gx * size * side;
        const ny = -gy * size;
        put(
          field,
          (y0 + row) * field.width + x0 + column,
          cover,
          z,
          nx * cos - ny * sin,
          nx * sin + ny * cos,
        );
      }
    }
  }

  /**
   * A body with a flat or slightly arched top and rounded edges, as it comes out of a mould.
   * `top` is its height, `edge` the radius of its edges and `crown` how much the middle rises.
   */
  slab(
    path: Path2D,
    area: Extent,
    stuff: Stuff,
    { top, edge = 0.08, crown = 0 }: { top: number; edge?: number; crown?: number },
  ): void {
    const region = this.#cover(path, area, stuff, 0);
    if (!region) return;
    const { field, mask, x0, y0, columns, rows } = region;
    const { cos, sin, side } = this.#turn;
    const distance = edgeDistance(mask, columns, rows);
    const cx = area.x + area.width / 2;
    const cy = area.y + area.height / 2;
    const heights = new Float32Array(columns * rows);
    for (let row = 0; row < rows; row += 1) {
      for (let column = 0; column < columns; column += 1) {
        const at = row * columns + column;
        const inside = Math.min(edge, (distance[at] as number) / field.unit);
        const rest = edge - inside;
        let z = top - edge + Math.sqrt(Math.max(0, edge * edge - rest * rest));
        if (crown > 0) {
          const benchX = field.left + (x0 + column + 0.5) / field.unit;
          const benchY = field.top + (y0 + row + 0.5) / field.unit;
          const u = (2 * (side * (benchX * cos + benchY * sin) - cx)) / area.width;
          const v = (2 * (-benchX * sin + benchY * cos - cy)) / area.height;
          z -= crown * (1 - (1 - Math.min(1, u * u)) * (1 - Math.min(1, v * v)));
        }
        heights[at] = z;
      }
    }
    for (let row = 0; row < rows; row += 1) {
      for (let column = 0; column < columns; column += 1) {
        const at = row * columns + column;
        const cover = mask[at] as number;
        if (cover === 0) continue;
        const slope = (before: number, after: number, span: number) =>
          span === 0
            ? 0
            : (((heights[after] as number) - (heights[before] as number)) * field.unit) / span;
        const left = column > 0 ? 1 : 0;
        const right = column < columns - 1 ? 1 : 0;
        const up = row > 0 ? 1 : 0;
        const down = row < rows - 1 ? 1 : 0;
        const gx = slope(at - left, at + right, left + right);
        const gy = slope(at - up * columns, at + down * columns, up + down);
        const size = 1 / Math.sqrt(1 + gx * gx + gy * gy);
        put(
          field,
          (y0 + row) * field.width + x0 + column,
          cover,
          heights[at] as number,
          -gx * size,
          -gy * size,
        );
      }
    }
  }

  /** A round body lying along x. `radius` gives its size at each x, `axis` the height of its middle. */
  turned(
    from: number,
    to: number,
    y: number,
    axis: number,
    stuff: Stuff,
    radius: (x: number) => number,
  ): void {
    const path = new Path2D();
    let widest = 0;
    const steps = 160;
    for (let step = 0; step <= steps; step += 1) {
      const x = from + ((to - from) * step) / steps;
      const r = radius(x);
      widest = Math.max(widest, r);
      if (step === 0) path.moveTo(x, y - r);
      else path.lineTo(x, y - r);
    }
    for (let step = steps; step >= 0; step -= 1) {
      const x = from + ((to - from) * step) / steps;
      path.lineTo(x, y + radius(x));
    }
    path.closePath();
    const area = { x: from, y: y - widest, width: to - from, height: 2 * widest };
    this.solid(path, area, stuff, (px, py) => {
      const r = radius(Math.min(to, Math.max(from, px)));
      return axis + Math.sqrt(Math.max(0, r * r - (py - y) ** 2));
    });
  }

  /** A round cap: `rise` is how far its middle stands above its rim, which is at height `z`. */
  dome({ x, y }: Point, radius: number, stuff: Stuff, z: number, rise = radius): void {
    const path = new Path2D();
    path.arc(x, y, radius, 0, 2 * Math.PI);
    const area = { x: x - radius, y: y - radius, width: 2 * radius, height: 2 * radius };
    this.solid(path, area, stuff, (px, py) => {
      const share = ((px - x) ** 2 + (py - y) ** 2) / (radius * radius);
      return z + rise * Math.sqrt(Math.max(0, 1 - share));
    });
  }

  /** A round disc, plate or button. */
  disc(
    at: Point,
    radius: number,
    stuff: Stuff,
    shape: { top: number; edge?: number; crown?: number },
  ): void {
    const path = new Path2D();
    path.arc(at.x, at.y, radius, 0, 2 * Math.PI);
    const area = { x: at.x - radius, y: at.y - radius, width: 2 * radius, height: 2 * radius };
    this.slab(path, area, stuff, shape);
  }

  /** A bent piece of wire. */
  wire(bends: readonly Bend[], radius: number, stuff: Stuff): void {
    const path = new Path2D();
    let [left, top] = bends[0] ?? [0, 0];
    let right = left;
    let bottom = top;
    bends.forEach(([x, y], index) => {
      if (index === 0) path.moveTo(x, y);
      else path.lineTo(x, y);
      left = Math.min(left, x);
      right = Math.max(right, x);
      top = Math.min(top, y);
      bottom = Math.max(bottom, y);
    });
    const area = {
      x: left - radius,
      y: top - radius,
      width: right - left + 2 * radius,
      height: bottom - top + 2 * radius,
    };
    const height = (x: number, y: number) => {
      let nearest = Number.POSITIVE_INFINITY;
      let axis = 0;
      for (let index = 1; index < bends.length; index += 1) {
        const [ax, ay, az] = bends[index - 1] as Bend;
        const [bx, by, bz] = bends[index] as Bend;
        const dx = bx - ax;
        const dy = by - ay;
        const t = Math.min(
          1,
          Math.max(0, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1)),
        );
        const distance = (x - ax - dx * t) ** 2 + (y - ay - dy * t) ** 2;
        if (distance >= nearest) continue;
        nearest = distance;
        axis = az + (bz - az) * t;
      }
      return axis + Math.sqrt(Math.max(0, radius * radius - nearest));
    };
    this.solid(path, area, stuff, height, 2 * radius);
  }

  /** Changes only the colour of what is there, and its material if one is given. */
  ink(path: Path2D, color: string | CanvasGradient, stuff?: Omit<Stuff, 'color'>): void {
    this.#onTop(this.pen, () => {
      this.pen.fillStyle = color;
      this.pen.fill(path);
    });
    if (!stuff) return;
    this.#onTop(this.#matter, () => {
      this.#matter.fillStyle = matterOf(stuff);
      this.#matter.fill(path);
    });
  }

  line(path: Path2D, color: string | CanvasGradient, width: number): void {
    this.#onTop(this.pen, () => {
      this.pen.strokeStyle = color;
      this.pen.lineWidth = width;
      this.pen.stroke(path);
    });
  }

  print(text: string, at: Point, size: number, color: string, maxWidth?: number): void {
    this.#onTop(this.pen, () =>
      printText(this.pen, text, at, size, color, this.#rotation, this.#turn.side < 0, maxWidth),
    );
  }

  /** A point that is moved towards the lamp, in the part's own directions. */
  towardsLamp({ x, y }: Point, by: number): Point {
    const { cos, sin, side } = this.#turn;
    const size = Math.hypot(LAMP.x, LAMP.y);
    const dx = LAMP.x / size;
    const dy = LAMP.y / size;
    return { x: x + by * side * (dx * cos + dy * sin), y: y + by * (-dx * sin + dy * cos) };
  }

  /** Ink never spreads beyond the part. */
  #onTop(pen: Pen, draw: () => void): void {
    pen.globalCompositeOperation = 'source-atop';
    draw();
    pen.globalCompositeOperation = 'source-over';
  }

  /** Puts everything into the light. */
  render(): OffscreenCanvas {
    const field = this.#field;
    const { canvas, pen } = blank(field.width, field.height);
    const read = (from: Pen) => from.getImageData(0, 0, field.width, field.height).data;
    const picture = pen.createImageData(field.width, field.height);
    shade(field, read(this.pen), read(this.#matter), picture.data);
    pen.putImageData(picture, 0, 0);
    return canvas;
  }

  /** The shadow on the bench. The picture is coarser than the part, because shadows are soft. */
  renderShadow(extent: Extent, coarse: number): OffscreenCanvas {
    const field = this.#field;
    const scale = field.unit / coarse;
    const { canvas, pen } = blank(pixels(extent.width, scale), pixels(extent.height, scale));
    const picture = pen.createImageData(canvas.width, canvas.height);
    shadeGround(field, extent, scale, picture.data, canvas.width, canvas.height);
    pen.putImageData(picture, 0, 0);
    return canvas;
  }

  #cover(path: Path2D, area: Extent, stuff: Stuff, stroke: number) {
    const field = this.#field;
    const { cos, sin, side } = this.#turn;
    let left = Number.POSITIVE_INFINITY;
    let top = Number.POSITIVE_INFINITY;
    let right = Number.NEGATIVE_INFINITY;
    let bottom = Number.NEGATIVE_INFINITY;
    for (const x of [area.x, area.x + area.width]) {
      for (const y of [area.y, area.y + area.height]) {
        const benchX = side * x * cos - y * sin;
        const benchY = side * x * sin + y * cos;
        left = Math.min(left, benchX);
        right = Math.max(right, benchX);
        top = Math.min(top, benchY);
        bottom = Math.max(bottom, benchY);
      }
    }
    const x0 = Math.max(0, Math.floor((left - field.left) * field.unit) - 2);
    const y0 = Math.max(0, Math.floor((top - field.top) * field.unit) - 2);
    const x1 = Math.min(field.width, Math.ceil((right - field.left) * field.unit) + 2);
    const y1 = Math.min(field.height, Math.ceil((bottom - field.top) * field.unit) + 2);
    const columns = x1 - x0;
    const rows = y1 - y0;
    if (columns <= 0 || rows <= 0) return null;
    const pen = this.#mask;
    pen.save();
    pen.resetTransform();
    pen.clearRect(x0, y0, columns, rows);
    pen.restore();
    for (const [target, style] of [
      [this.pen, stuff.color],
      [this.#matter, matterOf(stuff)],
      [pen, '#fff'],
    ] as const) {
      if (stroke > 0) {
        target.strokeStyle = style;
        target.lineWidth = stroke;
        target.stroke(path);
      } else {
        target.fillStyle = style;
        target.fill(path);
      }
    }
    const pixels = pen.getImageData(x0, y0, columns, rows).data;
    const mask = new Float32Array(columns * rows);
    for (let at = 0; at < mask.length; at += 1) mask[at] = (pixels[4 * at + 3] as number) / 255;
    return { field, mask, x0, y0, columns, rows };
  }
}

function put(field: Field, at: number, cover: number, z: number, nx: number, ny: number): void {
  const rest = 1 - cover;
  field.z[at] = z * cover + (field.z[at] as number) * rest;
  field.nx[at] = nx * cover + (field.nx[at] as number) * rest;
  field.ny[at] = ny * cover + (field.ny[at] as number) * rest;
}

const matterOf = ({ rough = 0.5, metal = 0, grain = 0 }: Omit<Stuff, 'color'>): string =>
  `rgb(${Math.round(255 * rough)} ${Math.round(255 * metal)} ${Math.round(255 * grain)})`;

function blank(width: number, height: number) {
  const canvas = new OffscreenCanvas(width, height);
  const pen = canvas.getContext('2d');
  if (!pen) throw new Error('2D canvas is not available');
  return { canvas, pen };
}
