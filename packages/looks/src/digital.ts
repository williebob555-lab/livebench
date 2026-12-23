import type { ParamValue } from '@livebench/catalog';
import { box, circle, type Extent, rounded } from './light.ts';
import type { Model, Stuff } from './model.ts';
import type { Look } from './parts.ts';

// Parts for digital circuits, on the real pins that they have on a breadboard. Pins of a part with
// two rows are where `dualInLine` in packages/catalog has them.

type Params = Record<string, ParamValue>;

const STEEL: Stuff = { color: '#c9cccd', metal: 1, rough: 0.34, grain: 0.12 };
const BLACK: Stuff = { color: '#1c1e21', rough: 0.5, grain: 0.35 };
/** Unlit segments under their milky lens. */
const LENS: Stuff = { color: '#b9b4ab', rough: 0.35 };
const PRINT = '#f1efe9';

const isOn = (value: ParamValue | undefined): boolean => value === true || Number(value) === 1;
const plate = (
  model: Model,
  area: Extent,
  radius: number,
  stuff: Stuff,
  top: number,
  edge = 0.05,
) => model.slab(rounded(area, radius), area, stuff, { top, edge });

/** Where the first column of pins is, and the body around `count` columns. */
function row(count: number): { first: number; body: Extent } {
  const first = -Math.floor((count - 1) / 2);
  return { first, body: box(first - 0.55, -1.42, count + 0.1, 3.84) };
}

/** Small levers in the shape of a chip. A lever towards the upper edge is on. */
export function dipSwitch(count: number, params: Params): Look {
  const { first, body } = row(count);
  return {
    extent: body,
    height: 1.2,
    hasLegs: true,
    build(model) {
      plate(model, body, 0.08, { color: '#a92a22', rough: 0.4, grain: 0.2 }, 1.05, 0.07);
      model.print('ON', { x: first - 0.02, y: -0.98 }, 0.42, PRINT);
      for (let index = 0; index < count; index += 1) {
        const x = first + index;
        const slot = box(x - 0.27, -0.55, 0.54, 1.9);
        plate(model, slot, 0.05, { color: '#4d0f0b', rough: 0.8 }, 0.7, 0.03);
        const lever = box(x - 0.23, isOn(params[`on${index + 1}`]) ? -0.5 : 0.52, 0.46, 0.78);
        plate(model, lever, 0.05, { color: '#efece4', rough: 0.35 }, 1.2, 0.07);
        model.print(String(index + 1), { x, y: 1.86 }, 0.46, PRINT);
      }
    },
  };
}

/** The lit area of every segment of a bar, from the left. */
export const barSegments = (count = 10): Extent[] => {
  const { first } = row(count);
  return Array.from({ length: count }, (_, index) => box(first + index - 0.3, -0.72, 0.6, 2.44));
};

export function ledBar(count = 10): Look {
  const { body } = row(count);
  return {
    extent: body,
    height: 1.5,
    hasLegs: true,
    build(model) {
      plate(model, body, 0.06, BLACK, 1.5, 0.05);
      // A cut corner marks the first segment.
      model.line(
        new Path2D(`M${body.x + 0.08} ${body.y + body.height - 0.42}l.34 .34`),
        '#8d9197',
        0.05,
      );
      for (const segment of barSegments(count)) plate(model, segment, 0.05, LENS, 1.53, 0.03);
    },
  };
}

export type Segment = 'a' | 'b' | 'c' | 'd' | 'e' | 'f' | 'g' | 'dp';

const LEAN = -0.13;
const WIDE = 1.12;
const TALL = 2.24;
const THICK = 0.25;

/** The lit area of every segment of a digit, as an SVG path. */
export const digitSegments: Record<Segment, string> = {
  a: across(-TALL),
  g: across(0),
  d: across(TALL),
  f: along(-WIDE, -TALL),
  b: along(WIDE, -TALL),
  e: along(-WIDE, 0),
  c: along(WIDE, 0),
  dp: (() => {
    const { x, y } = { x: 1.86, y: TALL };
    return `M${x - 0.27} ${y}a.27 .27 0 1 0 .54 0a.27 .27 0 1 0 -.54 0Z`;
  })(),
};

function shape(points: [number, number][]): string {
  const leaned = points.map(([x, y]) => `${(x + LEAN * y).toFixed(3)} ${y.toFixed(3)}`);
  return `M${leaned.join('L')}Z`;
}

/** Segments are pointed, with a gap between neighbours. */
function across(y: number): string {
  const end = WIDE - 0.05;
  const flat = end - THICK;
  return shape([
    [-end, y],
    [-flat, y - THICK],
    [flat, y - THICK],
    [end, y],
    [flat, y + THICK],
    [-flat, y + THICK],
  ]);
}

function along(x: number, top: number): string {
  const from = top + 0.05;
  const to = top + TALL - 0.05;
  return shape([
    [x, from],
    [x + THICK, from + THICK],
    [x + THICK, to - THICK],
    [x, to],
    [x - THICK, to - THICK],
    [x - THICK, from + THICK],
  ]);
}

/** A digit of 14 mm. Its two rows of pins lie under it, at the top and the bottom. */
export function sevenSegment(): Look {
  const body = box(-2.5, -3.75, 5, 7.5);
  return {
    extent: body,
    height: 2,
    hasLegs: true,
    build(model) {
      plate(model, body, 0.08, { color: '#c9c7c0', rough: 0.5 }, 1.9, 0.05);
      const face = box(-2.4, -3.65, 4.8, 7.3);
      plate(model, face, 0.05, { color: '#17181a', rough: 0.42, grain: 0.1 }, 2, 0.03);
      for (const path of Object.values(digitSegments))
        model.ink(new Path2D(path), LENS.color, LENS);
    },
  };
}

/** A push button with four legs, of which those on the same side are joined. */
export function tactileButton(isDown: boolean): Look {
  const body = box(-1.2, -1.2, 2.4, 2.4);
  return {
    extent: box(-1.7, -1.3, 3.4, 2.6),
    height: isDown ? 1.35 : 1.75,
    hasLegs: true,
    build(model) {
      for (const x of [-1, 1]) {
        for (const y of [-1, 1]) {
          const from = x < 0 ? -1.6 : 1.1;
          plate(model, box(from, y - 0.14, 0.5, 0.28), 0.03, STEEL, 0.35, 0.06);
        }
      }
      plate(model, body, 0.08, BLACK, 0.95, 0.06);
      plate(model, box(-1.12, -1.12, 2.24, 2.24), 0.06, STEEL, 1.05, 0.04);
      for (const x of [-0.88, 0.88]) {
        for (const y of [-0.88, 0.88]) model.dome({ x, y }, 0.13, BLACK, 1.05, 0.08);
      }
      model.ink(circle({ x: 0, y: 0 }, 0.72), '#16171a', { rough: 0.8 });
      model.disc({ x: 0, y: 0 }, 0.66, BLACK, { top: isDown ? 1.25 : 1.7, edge: 0.08 });
    },
  };
}
