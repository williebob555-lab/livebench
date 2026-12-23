import type { PackageDefinition, ParamValue } from '@livebench/catalog';
import { box, circle, type Extent, rounded } from './light.ts';
import type { Model, Stuff } from './model.ts';
import type { Look } from './parts.ts';

// Switches for digital circuits, on the real pins that they have on a breadboard.

const STEEL: Stuff = { color: '#c9cccd', metal: 1, rough: 0.34, grain: 0.12 };
const BLACK: Stuff = { color: '#1c1e21', rough: 0.5, grain: 0.35 };
const PRINT = '#f1efe9';

const plate = (
  model: Model,
  area: Extent,
  radius: number,
  stuff: Stuff,
  top: number,
  edge = 0.05,
) => model.slab(rounded(area, radius), area, stuff, { top, edge });

/** Small levers in the shape of a chip. A lever towards the upper edge is on. */
export function dipSwitchPackage(
  { legs = [], terminals, symbol }: PackageDefinition,
  params: Record<string, ParamValue>,
): Look {
  const { x: left, width } = symbol.bounds;
  // The case covers its legs.
  const body = box(left - 0.05, -1.42, width + 0.1, 3.84);
  return {
    extent: body,
    height: 1.2,
    hasLegs: true,
    build(model) {
      plate(model, body, 0.08, { color: '#a92a22', rough: 0.4, grain: 0.2 }, 1.05, 0.07);
      model.print('ON', { x: left + 0.5, y: -0.5 }, 0.32, PRINT);
      // Print and levers keep clear of the terminals, which are marked above and below.
      for (let index = 1; index <= legs.length / 2; index += 1) {
        const x = terminals[`a${index}`]?.x ?? 0;
        const slot = box(x - 0.27, -0.28, 0.54, 1.42);
        plate(model, slot, 0.05, { color: '#4d0f0b', rough: 0.8 }, 0.7, 0.03);
        const lever = box(x - 0.23, params[`on${index}`] === true ? -0.24 : 0.5, 0.46, 0.6);
        plate(model, lever, 0.05, { color: '#efece4', rough: 0.35 }, 1.2, 0.07);
        model.print(String(index), { x, y: 1.42 }, 0.42, PRINT);
      }
    },
  };
}

/** A small push button astride the channel, with two legs above and two below. */
export function tactilePackage(isDown: boolean): Look {
  const middle = { x: 0, y: 0.5 };
  return {
    extent: box(-1.3, -1.35, 2.6, 3.7),
    height: isDown ? 1.35 : 1.75,
    hasLegs: true,
    build(model) {
      for (const x of [-1, 1]) {
        plate(model, box(x - 0.14, -1.2, 0.28, 0.6), 0.03, STEEL, 0.35, 0.06);
        plate(model, box(x - 0.14, 1.6, 0.28, 0.6), 0.03, STEEL, 0.35, 0.06);
      }
      plate(model, box(-1.2, -0.7, 2.4, 2.4), 0.08, BLACK, 0.95, 0.06);
      plate(model, box(-1.12, -0.62, 2.24, 2.24), 0.06, STEEL, 1.05, 0.04);
      for (const x of [-0.88, 0.88]) {
        for (const y of [-0.38, 1.38]) model.dome({ x, y }, 0.13, BLACK, 1.05, 0.08);
      }
      model.ink(circle(middle, 0.72), '#16171a', { rough: 0.8 });
      model.disc(middle, 0.66, BLACK, { top: isDown ? 1.25 : 1.7, edge: 0.08 });
    },
  };
}
