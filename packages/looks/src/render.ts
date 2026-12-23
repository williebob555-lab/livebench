import type { Extent } from './light.ts';

/** The shape of a part, seen from straight above: for each pixel its height and which way it faces. */
export interface Field {
  width: number;
  height: number;
  /** Pixels per grid unit. */
  unit: number;
  /** Where the first pixel lies, in grid units. */
  left: number;
  top: number;
  /** Heights above the bench in grid units. */
  z: Float32Array;
  nx: Float32Array;
  ny: Float32Array;
}

/**
 * The lamp stands at the upper left. It is a wide one, as over a workbench, so shadows are sharp
 * where a thing touches the bench and get softer with distance.
 */
export const LAMP = { x: -0.37, y: -0.51, z: 0.776 };
/** How fast shadows get softer with height. */
const SOFTNESS = 0.4;
const KEY = 2.1;
const SKY = 0.62;

const toLinear = new Float32Array(256);
for (let value = 0; value < 256; value += 1) toLinear[value] = (value / 255) ** 2.2;
const ENCODE = 4096;
const toScreen = new Uint8ClampedArray(ENCODE + 1);
for (let step = 0; step <= ENCODE; step += 1) {
  // Bright light rolls off instead of being cut, as on film.
  const light = (step / ENCODE) * 4;
  const shown = light < 0.6 ? light : 0.6 + 0.4 * (1 - Math.exp(-(light - 0.6) / 0.4));
  toScreen[step] = Math.round(255 * shown ** (1 / 2.2));
}
const screen = (light: number): number =>
  toScreen[Math.min(ENCODE, Math.max(0, Math.round((light / 4) * ENCODE)))] as number;

const smooth = (from: number, to: number, value: number): number => {
  const t = Math.min(1, Math.max(0, (value - from) / (to - from)));
  return t * t * (3 - 2 * t);
};

/** What a mirror sees in this direction: a long lamp, a pale ceiling and the dark bench. */
function surroundings(x: number, y: number, z: number, rough: number): number {
  const px = x / (1 + Math.max(-0.9, z));
  const py = y / (1 + Math.max(-0.9, z));
  const blur = 0.025 + 0.42 * rough;
  const wide = 0.2;
  const deep = 0.085;
  // The lamp is turned a little, so that its reflection is not in line with everything else.
  const lx = (px + 0.2) * 0.96 + (py + 0.28) * -0.28;
  const ly = (px + 0.2) * 0.28 + (py + 0.28) * 0.96;
  const lamp =
    smooth(wide + blur, wide - blur, Math.abs(lx)) * smooth(deep + blur, deep - blur, Math.abs(ly));
  // The wider the reflection is spread, the weaker it is.
  const spread = (wide * deep) / ((wide + 0.6 * blur) * (deep + 0.6 * blur));
  const window = smooth(0.16 + blur, 0.02, Math.hypot(px - 0.5, py - 0.38));
  const distance = Math.hypot(px, py);
  const ceiling = 0.62 - 0.34 * py - 0.2 * px;
  const horizon = smooth(0.62 - blur, 0.92 + blur, distance);
  return 7 * lamp * spread + 0.45 * window + ceiling * (1 - horizon) + 0.07 * horizon;
}

const noise = (x: number, y: number): number => {
  const value = Math.sin(x * 127.1 + y * 311.7) * 43758.5453;
  return value - Math.floor(value) - 0.5;
};

/** How much of the lamp is seen from a point at height `z`, from 0 to 1. */
function lampSeen(field: Field, x: number, y: number, z: number, highest: number): number {
  const { width, height, unit } = field;
  if (highest - z <= 0.01) return 1;
  // Soft edges reach further than the shadow itself.
  const reach = 1.6 * (highest - z);
  const slopeX = (LAMP.x / LAMP.z) * unit;
  const slopeY = (LAMP.y / LAMP.z) * unit;
  const count = Math.min(28, Math.max(8, Math.ceil(reach * unit * 0.4)));
  let seen = 1;
  for (let step = 1; step <= count; step += 1) {
    // Closer together near the start, where contact shadows begin.
    const share = step / count;
    const up = reach * share * (0.35 + 0.65 * share);
    const px = Math.round(x + slopeX * up);
    const py = Math.round(y + slopeY * up);
    if (px < 0 || py < 0 || px >= width || py >= height) {
      if (slopeX < 0 && px < 0) break;
      if (slopeY < 0 && py < 0) break;
      continue;
    }
    const there = field.z[py * width + px] as number;
    // A flat place does not shade itself.
    if (there <= z + 0.02) continue;
    const over = there - (z + up);
    if (over <= -SOFTNESS * up - 0.012) continue;
    seen = Math.min(seen, 0.5 - over / (2 * (SOFTNESS * up + 0.012)));
    if (seen <= 0) return 0;
  }
  return seen * seen * (3 - 2 * seen);
}

const highestOf = (z: Float32Array): number => {
  let highest = 0;
  for (const value of z) if (value > highest) highest = value;
  return highest;
};

/** Turns shape and material into what is seen. */
export function shade(
  field: Field,
  colors: Uint8ClampedArray,
  matter: Uint8ClampedArray,
  into: Uint8ClampedArray,
): void {
  const { width, height, unit, z, nx, ny } = field;
  const highest = highestOf(z);
  // Places lower than what is around them get less light from the ceiling.
  const near = blurred(z, width, height, Math.max(1, 0.12 * unit));
  const far = blurred(z, width, height, Math.max(1, 0.42 * unit));
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const at = y * width + x;
      const alpha = colors[4 * at + 3] as number;
      if (alpha === 0) continue;
      const level = z[at] as number;
      const rough = (matter[4 * at] as number) / 255;
      const metal = (matter[4 * at + 1] as number) / 255;
      const grain = (matter[4 * at + 2] as number) / 255;
      let facingX = nx[at] as number;
      let facingY = ny[at] as number;
      if (grain > 0) {
        facingX += 0.16 * grain * noise(x, y);
        facingY += 0.16 * grain * noise(y + 17, x + 5);
      }
      const facingZ = Math.sqrt(Math.max(0.0025, 1 - facingX * facingX - facingY * facingY));
      const seen = lampSeen(field, x, y, level + 0.015, highest);
      const pit =
        1.5 * Math.max(0, (near[at] as number) - level) +
        0.7 * Math.max(0, (far[at] as number) - level);
      const open = 1 / (1 + 2.2 * pit);
      const lit = Math.max(0, facingX * LAMP.x + facingY * LAMP.y + facingZ * LAMP.z);
      const sky = SKY * open * (0.45 + 0.55 * facingZ - 0.12 * facingY);
      const light = KEY * lit * seen + sky;

      // The viewer looks straight down, so the reflected direction is simple.
      const mirror = surroundings(
        2 * facingZ * facingX,
        2 * facingZ * facingY,
        2 * facingZ * facingZ - 1,
        rough,
      );
      const reflected = mirror * (0.35 + 0.65 * seen) * open;
      const edge = (1 - facingZ) ** 5 * (1 - 0.7 * rough);
      for (let channel = 0; channel < 3; channel += 1) {
        const color = toLinear[colors[4 * at + channel] as number] as number;
        const tint = 0.045 * (1 - metal) + color * metal;
        const strength = tint + (1 - tint) * edge * 0.6;
        const warm = channel === 0 ? 1.03 : channel === 2 ? 0.95 : 1;
        into[4 * at + channel] = screen(
          (color * (1 - metal) * light * 0.46 + reflected * strength) * warm,
        );
      }
      into[4 * at + 3] = alpha;
    }
  }
}

/** The shadow that falls on the bench, as black with varying strength. */
export function shadeGround(
  field: Field,
  extent: Extent,
  scale: number,
  into: Uint8ClampedArray,
  columns: number,
  rows: number,
): void {
  const highest = highestOf(field.z);
  const { width, height, unit } = field;
  const near = blurred(field.z, width, height, Math.max(1, 0.1 * unit), columnsPad(unit));
  const far = blurred(field.z, width, height, Math.max(1, 0.45 * unit), columnsPad(unit));
  const pad = columnsPad(unit);
  const padded = width + 2 * pad;
  const paddedRows = height + 2 * pad;
  for (let row = 0; row < rows; row += 1) {
    for (let column = 0; column < columns; column += 1) {
      const x = (extent.x + (column + 0.5) / scale - field.left) * unit - 0.5;
      const y = (extent.y + (row + 0.5) / scale - field.top) * unit - 0.5;
      const seen = lampSeen(field, x, y, 0, highest);
      const px = Math.round(x) + pad;
      const py = Math.round(y) + pad;
      let open = 1;
      if (px >= 0 && py >= 0 && px < padded && py < paddedRows) {
        const at = py * padded + px;
        open = 1 / (1 + 5 * (near[at] as number) + 1.6 * (far[at] as number));
      }
      // Most light comes from the lamp. The rest comes from everywhere, except where parts block it.
      const light = 0.7 * seen + 0.3 * open;
      into[4 * (row * columns + column) + 3] = Math.round(
        255 * 0.96 * (1 - light * (0.55 + 0.45 * open)),
      );
    }
  }
}

const columnsPad = (unit: number): number => Math.ceil(1.4 * unit);

/** A soft average over a neighbourhood of `radius` pixels, optionally with room around the field. */
export function blurred(
  source: Float32Array,
  width: number,
  height: number,
  radius: number,
  pad = 0,
): Float32Array {
  const columns = width + 2 * pad;
  const rows = height + 2 * pad;
  let from = new Float32Array(columns * rows);
  for (let y = 0; y < height; y += 1) {
    from.set(source.subarray(y * width, (y + 1) * width), (y + pad) * columns + pad);
  }
  let to = new Float32Array(columns * rows);
  const reach = Math.max(1, Math.round(radius));
  const share = 1 / (2 * reach + 1);
  const pass = (count: number, length: number, stride: number, jump: number) => {
    for (let line = 0; line < count; line += 1) {
      const start = line * jump;
      let sum = 0;
      for (let index = 0; index < Math.min(reach, length); index += 1) {
        sum += from[start + index * stride] as number;
      }
      for (let index = 0; index < length; index += 1) {
        if (index + reach < length) sum += from[start + (index + reach) * stride] as number;
        if (index - reach - 1 >= 0) sum -= from[start + (index - reach - 1) * stride] as number;
        to[start + index * stride] = sum * share;
      }
    }
    [from, to] = [to, from];
  };
  for (let round = 0; round < 2; round += 1) {
    pass(rows, columns, 1, columns);
    pass(columns, rows, columns, 1);
  }
  return from;
}

/** For each pixel of a mask, how many pixels it is away from the edge. */
export function edgeDistance(mask: Float32Array, width: number, height: number): Float32Array {
  // Exact distances after Felzenszwalb and Huttenlocher, on a frame that is surely outside.
  const columns = width + 2;
  const rows = height + 2;
  const far = 1e10;
  const squares = new Float64Array(columns * rows);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const cover = mask[y * width + x] as number;
      squares[(y + 1) * columns + x + 1] = cover >= 0.5 ? far : 0;
    }
  }
  const longest = Math.max(columns, rows);
  const line = new Float64Array(longest);
  const places = new Int32Array(longest);
  const borders = new Float64Array(longest + 1);
  const transform = (start: number, stride: number, length: number) => {
    for (let index = 0; index < length; index += 1) {
      line[index] = squares[start + index * stride] as number;
    }
    let last = 0;
    places[0] = 0;
    borders[0] = Number.NEGATIVE_INFINITY;
    borders[1] = Number.POSITIVE_INFINITY;
    const meet = (a: number, b: number) =>
      ((line[a] as number) + a * a - (line[b] as number) - b * b) / (2 * (a - b));
    for (let index = 1; index < length; index += 1) {
      let border = meet(index, places[last] as number);
      while (last > 0 && border <= (borders[last] as number)) {
        last -= 1;
        border = meet(index, places[last] as number);
      }
      last += 1;
      places[last] = index;
      borders[last] = border;
      borders[last + 1] = Number.POSITIVE_INFINITY;
    }
    last = 0;
    for (let index = 0; index < length; index += 1) {
      while ((borders[last + 1] as number) < index) last += 1;
      const place = places[last] as number;
      squares[start + index * stride] = (index - place) ** 2 + (line[place] as number);
    }
  };
  for (let x = 0; x < columns; x += 1) transform(x, columns, rows);
  for (let y = 0; y < rows; y += 1) transform(y * columns, 1, columns);
  const result = new Float32Array(width * height);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const at = y * width + x;
      const cover = mask[at] as number;
      const distance = Math.sqrt(squares[(y + 1) * columns + x + 1] as number);
      result[at] = Math.max(0, distance - 0.5 + (cover < 1 && cover >= 0.5 ? cover - 0.5 : 0));
    }
  }
  // Pixels are square, edges are not.
  return blurred(result, width, height, 1);
}
