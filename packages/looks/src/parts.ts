import {
  KNOB,
  type Light,
  legName,
  type PackageDefinition,
  type ParamValue,
  type PartDefinition,
} from '@livebench/catalog';
import { formatQuantity } from '@livebench/ui/quantity';
import { bandsOf } from './bands.ts';
import { breadboardLook, perfboardLook } from './breadboard.ts';
import { deviceLook } from './devices.ts';
import { dipSwitchPackage, tactilePackage } from './digital.ts';
import { around, type Brush, box, circle, type Extent, rounded } from './light.ts';
import type { Bend, Model, Stuff } from './model.ts';
import { testerLook } from './tester.ts';

type Params = Record<string, ParamValue>;

/** How a part looks as a real object, in grid units around its origin. */
export interface Look {
  /** Everything it paints lies in here. */
  extent: Extent;
  /** How far it stands above the bench, which decides its shadow. */
  height: number;
  /** Either as a solid thing, or as a flat drawing with painted light. */
  build?(model: Model): void;
  paint?(brush: Brush): void;
  /** Pixels per grid unit of the first, rough picture and of the finest, for things of unusual size. */
  quick?: number;
  finest?: number;
  /** Its metal legs reach the terminals, so no conductor is drawn there. */
  hasLegs?: boolean;
  /** A piece that moves with a reading, painted around the origin and drawn on top. */
  moving?: {
    reading: string;
    extent: Extent;
    /** Where its origin goes. In the middle of the part if this is left out. */
    at?: { x: number; y: number }[];
    build(model: Model): void;
  };
  /** Where it glows on its own while it runs, such as a tube's heater. */
  glow?: { x: number; y: number; radius: number; color: string };
}

const PRINT = '#dfe4ea';
const DARK = '#0b0d10';

const text = (value: number, unit: string): string =>
  formatQuantity(value, unit).replace(/[\s\u202f\u00a0]/g, '');
const num = (params: Params, id: string): number => Number(params[id] ?? 0);

const TINNED: Stuff = { color: '#d4d6d6', metal: 1, rough: 0.3 };
const STEEL_STUFF: Stuff = { color: '#d9dadb', metal: 1, rough: 0.22 };
const BRASS: Stuff = { color: '#d9b45c', metal: 1, rough: 0.3 };
const MOULDED: Stuff = { color: '#2a2c30', rough: 0.55, grain: 0.5 };
/** Legs are this thick. */
const LEG = 0.075;

const smooth = (from: number, to: number, value: number): number => {
  const t = Math.min(1, Math.max(0, (value - from) / (to - from)));
  return t * t * (3 - 2 * t);
};

/** A quarter of a circle, for the rounded end of a body: 0 at the end, 1 after `length`. */
const roundEnd = (distance: number, length: number): number => {
  const t = Math.min(1, Math.max(0, distance / length));
  return Math.sqrt(1 - (1 - t) ** 2);
};

/** A leg that leaves a lying body at `from`, in the height of its middle, and comes down to the bench. */
function axialLegs(model: Model, from: number, axis: number): void {
  for (const side of [-1, 1]) {
    const run = 2 - from;
    const bends: Bend[] = [[side * (from - 0.1), 0, axis]];
    for (let step = 0; step <= 8; step += 1) {
      const t = step / 8;
      bends.push([
        side * (from + run * (0.2 + 0.62 * t)),
        0,
        LEG + (axis - LEG) * (1 - smooth(0, 1, t)),
      ]);
    }
    bends.push([side * 2, 0, LEG]);
    model.wire(bends, LEG, TINNED);
  }
}

/** A leg from under a body, or out of its side, to a terminal. */
function leg(model: Model, from: Bend, to: { x: number; y: number }): void {
  const [x, y, z] = from;
  const bends: Bend[] = [];
  for (let step = 0; step <= 8; step += 1) {
    const t = step / 8;
    bends.push([
      x + (to.x - x) * t,
      y + (to.y - y) * t,
      LEG + (z - LEG) * (1 - smooth(0.1, 0.8, t)),
    ]);
  }
  model.wire(bends, LEG, TINNED);
}

function resistor(params: Params): Look {
  const ohms = num(params, 'resistance');
  const watts = num(params, 'power_rating');
  if (watts >= 3) return powerResistor(ohms, watts);
  const { colors, digits } = bandsOf(ohms);
  const size = watts >= 1 ? 1.25 : 1;
  const half = 1.14 * size;
  const bulge = 0.43 * size;
  const waist = 0.335 * size;
  const radius = (x: number) => {
    const fromEnd = half - Math.abs(x);
    const body = waist + (bulge - waist) * (1 - smooth(0.42 * size, 0.68 * size, fromEnd));
    return 0.1 + (body - 0.1) * roundEnd(fromEnd, 0.24 * size);
  };
  return {
    extent: box(-2.1, -bulge - 0.05, 4.2, 2 * bulge + 0.1),
    height: 2 * bulge,
    hasLegs: true,
    build(model) {
      axialLegs(model, half, bulge);
      model.turned(
        -half,
        half,
        0,
        bulge,
        { color: digits === 2 ? '#d8b27c' : '#5f9fc4', rough: 0.34, grain: 0.12 },
        radius,
      );
      const count = colors.length;
      colors.forEach((color, index) => {
        const isLast = index === count - 1;
        const step = digits === 2 ? 0.42 : 0.35;
        const x = isLast
          ? half - 0.32 * size
          : -half + 0.32 * size + index * step * size + (index > 0 ? 0.06 : 0);
        const isMetal = color === '#c8a04a' || color === '#c3c8cd';
        model.ink(
          rounded(box(x - 0.085 * size, -1, 0.17 * size, 2), 0),
          color,
          isMetal ? { rough: 0.35, metal: 0.8 } : { rough: 0.3 },
        );
      });
    },
  };
}

function capacitor(params: Params): Look {
  const farads = num(params, 'capacitance');
  const volts = num(params, 'max_voltage');
  if (farads < 2.2e-9) {
    const picofarads = farads * 1e12;
    const power = Math.max(0, Math.floor(Math.log10(picofarads)) - 1);
    const code =
      picofarads < 10 ? `${picofarads}` : `${Math.round(picofarads / 10 ** power)}${power}`;
    return {
      extent: box(-2.1, -0.95, 4.2, 1.9),
      height: 0.5,
      hasLegs: true,
      build(model) {
        for (const side of [-1, 1]) leg(model, [side * 0.7, 0, 0.2], { x: side * 2, y: 0 });
        // Dipped in lacquer, which runs down the legs a little.
        for (const side of [-1, 1])
          model.dome({ x: side * 0.86, y: 0 }, 0.22, { color: '#c97327', rough: 0.3 }, 0.04, 0.26);
        model.dome({ x: 0, y: 0 }, 0.92, { color: '#cf7a2b', rough: 0.3, grain: 0.15 }, 0.06, 0.42);
        model.print(code, { x: 0, y: 0 }, 0.62, '#2c1405');
      },
    };
  }
  // Film capacitors: small ones red, larger ones yellow, as many makers do it.
  const isSmall = farads <= 1.2e-7;
  const ink = isSmall ? '#f7e6de' : '#33270a';
  const area = box(-1.32, -0.84, 2.64, 1.68);
  return {
    extent: box(-2.1, -0.9, 4.2, 1.8),
    height: 0.95,
    hasLegs: true,
    build(model) {
      for (const side of [-1, 1]) leg(model, [side * 1.2, 0, 0.3], { x: side * 2, y: 0 });
      model.slab(
        rounded(area, 0.1),
        area,
        { color: isSmall ? '#b3231f' : '#d9a514', rough: 0.38, grain: 0.3 },
        { top: 0.95, edge: 0.1, crown: 0.025 },
      );
      model.print(
        text(farads, 'F').replace('µF', 'µ').replace('nF', 'n'),
        { x: 0, y: -0.2 },
        0.72,
        ink,
      );
      model.print(`${text(volts, 'V')}  MKT`, { x: 0, y: 0.42 }, 0.32, ink);
    },
  };
}

function electrolytic(params: Params): Look {
  const half = 1.42;
  const can = 0.84;
  const radius = (x: number) => {
    // The sleeve is crimped into a groove near the plus end, and rounded at both ends.
    const groove = 0.09 * Math.exp(-(((x + 1.08) / 0.075) ** 2));
    return can * (0.86 + 0.14 * roundEnd(half - Math.abs(x), 0.16)) - groove;
  };
  return {
    extent: box(-2.1, -can - 0.05, 4.2, 2 * can + 0.1),
    height: 1.7,
    hasLegs: true,
    build(model) {
      axialLegs(model, half, can * 0.55);
      model.turned(-half, half, 0, can, { color: '#23498f', rough: 0.24 }, radius);
      // The pale stripe with minus signs marks the negative side.
      model.ink(rounded(box(0.66, -1, 0.44, 2), 0), '#c6cfdd', { rough: 0.28 });
      for (const y of [-0.52, 0, 0.52])
        model.line(new Path2D(`M.88 ${y - 0.12}V${y + 0.12}`), '#1d2f5a', 0.1);
      // Bare aluminium shows at both ends of the sleeve.
      for (const x of [-half, half - 0.13]) {
        model.ink(rounded(box(x, -1, 0.13, 2), 0), '#d5d8da', { metal: 1, rough: 0.3 });
      }
      const ink = '#e6ecf7';
      model.print(text(num(params, 'capacitance'), 'F'), { x: -0.18, y: -0.17 }, 0.48, ink, 1.4);
      model.print(text(num(params, 'max_voltage'), 'V'), { x: -0.18, y: 0.33 }, 0.35, ink, 1.4);
      model.line(new Path2D('M-1.29 -.5H-1.13M-1.21 -.58V-.42'), ink, 0.045);
    },
  };
}

function led(color: string, size: number): Look {
  /** Against the 5 mm one that the drawing is made for. */
  const scale = size === 3 ? 0.68 : 1;
  const middle = { x: 0, y: 0 };
  return {
    extent: box(-2.1, -1, 4.2, 2),
    height: 1.5 * scale,
    hasLegs: true,
    build(model) {
      // The flat side is the cathode.
      const flange = new Path2D();
      flange.arc(0, 0, 0.98 * scale, 0.5, 2 * Math.PI - 0.5);
      flange.closePath();
      for (const side of [-1, 1]) leg(model, [side * 0.6 * scale, 0, 0.2], { x: side * 2, y: 0 });
      model.slab(
        flange,
        around(middle, 0.98 * scale),
        { color: dim(color, 0.62), rough: 0.18 },
        { top: 0.42 * scale, edge: 0.07 },
      );
      model.dome(
        middle,
        0.8 * scale,
        { color: dim(color, 0.8), rough: 0.05 },
        0.42 * scale,
        0.95 * scale,
      );
      const { pen } = model;
      // The cup and the wire inside, seen through the lens, and the light that the lens gathers.
      const inside = pen.createRadialGradient(0, 0, 0.05 * scale, 0, 0, 0.5 * scale);
      inside.addColorStop(0, dim(color, 0.95));
      inside.addColorStop(0.45, dim(color, 0.5));
      inside.addColorStop(0.6, dim(color, 0.36));
      inside.addColorStop(1, `${dim(color, 0.6)}00`);
      model.ink(circle(middle, 0.5 * scale), inside);
      model.line(new Path2D(`M${0.3 * scale} .02L.02 0`), dim(color, 0.25), 0.05 * scale);
      const gathered = model.towardsLamp(middle, -0.42 * scale);
      const glow = pen.createRadialGradient(
        gathered.x,
        gathered.y,
        0,
        gathered.x,
        gathered.y,
        0.46 * scale,
      );
      glow.addColorStop(0, 'rgb(255 220 200 / 0.6)');
      glow.addColorStop(1, 'rgb(255 220 200 / 0)');
      model.ink(circle(middle, 0.8 * scale), glow);
    },
  };
}

function toggle(position: number, vertical = false): Look {
  const area = vertical ? box(-1.3, -1.6, 2.6, 3.2) : box(-1.3, -0.88, 2.6, 1.76);
  const middle = { x: 0, y: 0 };
  return {
    extent: vertical ? box(-2.1, -1.7, 4.2, 3.4) : box(-2.1, -1, 4.2, 2),
    height: 2,
    hasLegs: true,
    build(model) {
      leg(model, [-1.2, 0, 0.35], { x: -2, y: 0 });
      if (vertical) for (const y of [-1, 1]) leg(model, [1.2, y, 0.35], { x: 2, y });
      else leg(model, [1.2, 0, 0.35], { x: 2, y: 0 });
      // A plastic body, a steel cover folded over it, and the threaded neck with its nut.
      model.slab(
        rounded(area, 0.12),
        area,
        { color: '#1f6b5b', rough: 0.45, grain: 0.35 },
        { top: 0.8, edge: 0.07 },
      );
      const cover = vertical ? box(-1.08, -1.38, 2.16, 2.76) : box(-1.08, -0.72, 2.16, 1.44);
      model.slab(
        rounded(cover, 0.06),
        cover,
        { color: '#b9bdbf', metal: 1, rough: 0.42, grain: 0.15 },
        { top: 0.88, edge: 0.05 },
      );
      model.slab(hexagon(0.66), around(middle, 0.66), STEEL_STUFF, { top: 1.08, edge: 0.05 });
      model.disc(
        middle,
        0.46,
        { color: '#c8cbcc', metal: 1, rough: 0.35 },
        { top: 1.24, edge: 0.05 },
      );
      model.disc(middle, 0.33, { color: '#17181a', rough: 0.7 }, { top: 1.12, edge: 0.03 });
      // The bat leans over to the side that it connects.
      const end = vertical ? { x: 0, y: 0.86 * position } : { x: 0.86 * position, y: 0 };
      const length = 0.86;
      const along = (x: number, y: number) =>
        Math.min(1.12, Math.max(0, (x * end.x + y * end.y) / length / length));
      const body = new Path2D(`M0 0L${end.x} ${end.y}`);
      const thick = (t: number) => 0.13 + 0.13 * smooth(0.1, 1, t);
      model.solid(
        body,
        box(
          Math.min(0, end.x) - 0.28,
          Math.min(0, end.y) - 0.28,
          Math.abs(end.x) + 0.56,
          Math.abs(end.y) + 0.56,
        ),
        STEEL_STUFF,
        (x, y) => {
          const t = along(x, y);
          const off = Math.hypot(x - end.x * Math.min(1, t), y - end.y * Math.min(1, t));
          const r = thick(t);
          return 1.24 + 0.55 * t + Math.sqrt(Math.max(0, r * r - off * off));
        },
        0.5,
      );
    },
  };
}

/**
 * The stripped end of a wire that comes from the left and goes into the hole at the origin. The
 * insulation lies over the first part of it.
 */
export const wireEndLook: Look = {
  extent: box(-0.72, -0.2, 0.9, 0.4),
  height: 0.3,
  build(model) {
    // The shade in the hole, around the wire.
    model.disc({ x: 0.02, y: 0 }, 0.15, { color: '#060708', rough: 0.9 }, { top: 0.02 });
    model.wire(
      [
        [-0.7, 0, 0.24],
        [-0.2, 0, 0.24],
        [-0.07, 0, 0.17],
        [0.03, 0, -0.05],
      ],
      0.075,
      { color: '#e0e3e6', metal: 0.95, rough: 0.24 },
    );
    const depth = new Path2D('M-.02 -.1H.12V.1H-.02Z');
    model.ink(depth, 'rgb(0 0 0 / 0.55)');
  },
};

/** A drop of solder where wires meet, 1 unit wide so that it can be scaled. */
export const solderLook = (seed: number): Look => ({
  extent: around({ x: 0, y: 0 }, 0.56),
  height: 0.3,
  build(model) {
    // Never quite round, because it froze around the wires.
    const reach = (angle: number) =>
      0.46 *
      (1 + 0.09 * Math.sin(2 * angle + seed * 1.7) + 0.06 * Math.sin(3 * angle + seed * 2.9));
    const path = new Path2D();
    for (let step = 0; step < 72; step += 1) {
      const angle = (step * Math.PI) / 36;
      path.lineTo(reach(angle) * Math.cos(angle), reach(angle) * Math.sin(angle));
    }
    path.closePath();
    const top = { x: 0.07 * Math.sin(seed * 3.1), y: 0.07 * Math.cos(seed * 2.3) };
    model.solid(
      path,
      around({ x: 0, y: 0 }, 0.54),
      { color: '#c9cbcb', metal: 0.9, rough: 0.34, grain: 0.1 },
      (x, y) => {
        const share = Math.min(1, Math.hypot(x, y) / reach(Math.atan2(y, x)));
        const tilt = 0.12 * (x * top.x + y * top.y);
        return 0.05 + 0.3 * (1 - share ** 2.2) ** 0.8 + tilt;
      },
    );
  },
});

const hexagon = (radius: number): Path2D => {
  const path = new Path2D();
  for (let index = 0; index < 6; index += 1) {
    const angle = ((index + 0.3) * Math.PI) / 3;
    path.lineTo(radius * Math.cos(angle), radius * Math.sin(angle));
  }
  path.closePath();
  return path;
};

/** A small plastic case lying on its round side, with the flat, printed one up. */
function smallCase(model: Model, x: number, preset: string): void {
  const area = box(x - 1.05, -1.05, 2.1, 2.1);
  const outline = rounded(area, [0.12, 0.2, 0.2, 0.12]);
  model.solid(outline, area, MOULDED, (_, y) => {
    // The round back slopes away at the sides, and the flat face is a little sunk.
    const rest = Math.max(0, Math.abs(y) - 0.74) / 0.31;
    return 0.86 - 0.62 * (1 - Math.sqrt(Math.max(0, 1 - Math.min(1, rest) ** 2)));
  });
  const face = box(x - 0.93, -0.74, 1.86, 1.48);
  model.slab(
    rounded(face, 0.05),
    face,
    { color: '#2e3034', rough: 0.62, grain: 0.6 },
    { top: 0.88, edge: 0.03 },
  );
  const [, letters = preset, digits = ''] = /^(\w*?[A-Z]+)(\d.*)$/.exec(preset) ?? [];
  model.print(letters, { x, y: digits ? -0.27 : 0 }, 0.5, '#c9ccd0', 1.6);
  model.print(digits, { x, y: 0.29 }, 0.5, '#c9ccd0', 1.6);
}

/** The TL431 looks like a transistor, with its three legs bent apart. */
const shuntReference = (preset = ''): Look => ({
  extent: box(-2.1, -2.1, 4.2, 4.2),
  height: 0.9,
  hasLegs: true,
  build(model) {
    leg(model, [-0.9, 0, 0.45], { x: -2, y: 0 });
    for (const side of [-1, 1]) leg(model, [0, side * 0.9, 0.45], { x: 0, y: side * 2 });
    smallCase(model, 0, preset);
  },
});

const smallRegulator = (preset: string): Look => ({
  extent: box(-3.1, -2.05, 6.2, 4.15),
  height: 0.9,
  hasLegs: true,
  build(model) {
    for (const side of [-1, 1]) leg(model, [side * 0.9, 0, 0.45], { x: side * 3, y: 0 });
    leg(model, [0, 0.9, 0.45], { x: 0, y: 2 });
    smallCase(model, 0, preset);
  },
});

/** Only the numbers of its legs, which a real one would not have either. */
function unmarkedTransistor(): Look {
  const { build, ...look } = transistor();
  return {
    ...look,
    build(model) {
      build?.(model);
      const at = [
        { x: 0.95, y: -0.48 },
        { x: -0.35, y: 0 },
        { x: 0.95, y: 0.48 },
      ];
      at.forEach((place, index) => {
        model.print(String(index + 1), place, 0.5, '#b9bdc2');
      });
    },
  };
}

/** Like other film capacitors, with a few traces of what was printed on it. */
function wornCapacitor(): Look {
  return {
    ...capacitor({ capacitance: 1e-7, max_voltage: 100 }),
    build(model) {
      const area = box(-1.32, -0.84, 2.64, 1.68);
      for (const side of [-1, 1]) leg(model, [side * 1.2, 0, 0.3], { x: side * 2, y: 0 });
      model.slab(
        rounded(area, 0.1),
        area,
        { color: '#a13a30', rough: 0.55, grain: 0.6 },
        { top: 0.95, edge: 0.1, crown: 0.025 },
      );
      model.line(
        new Path2D('M-.62 -.3L-.5 -.12M-.1 -.34H.06M.42 -.08L.5 -.3M-.3 .36H-.22M.3 .4H.44'),
        '#c58d84',
        0.05,
      );
    },
  };
}

function transistor(preset = ''): Look {
  if (METAL_CASE.test(preset)) return metalPowerTransistor(preset);
  if (POWER_CASE.test(preset)) return powerTransistor(preset);
  if (CAN_CASE.test(preset)) return canTransistor(preset);
  return {
    extent: box(-2.1, -2.1, 3.7, 4.2),
    height: 0.9,
    hasLegs: true,
    build(model) {
      leg(model, [-0.6, 0, 0.45], { x: -2, y: 0 });
      for (const side of [-1, 1]) {
        model.wire(
          [
            [0.55, side * 0.9, 0.45],
            [0.7, side * 1.2, 0.4],
            [0.92, side * 1.48, 0.2],
            [1, side * 1.7, LEG],
            [1, side * 2, LEG],
          ],
          LEG,
          TINNED,
        );
      }
      smallCase(model, 0.33, preset);
    },
  };
}

function battery(params: Params, preset = ''): Look {
  const volts = text(num(params, 'voltage'), 'V');
  if (/coin/.test(preset)) {
    const middle = { x: 0, y: 0 };
    return {
      extent: box(-2.1, -1, 4.2, 2),
      height: 0.35,
      hasLegs: true,
      build(model) {
        for (const side of [-1, 1]) {
          const tab = box(side < 0 ? -1.75 : 0.6, -0.16, 1.15, 0.32);
          model.slab(rounded(tab, 0.05), tab, TINNED, { top: 0.12, edge: 0.03 });
          leg(model, [side * 1.6, 0, 0.12], { x: side * 2, y: 0 });
        }
        model.disc(middle, 0.97, STEEL_STUFF, { top: 0.36, edge: 0.09 });
        model.disc(
          middle,
          0.76,
          { color: '#cfd2d3', metal: 1, rough: 0.4, grain: 0.2 },
          { top: 0.4, edge: 0.03 },
        );
        model.print('+', { x: 0, y: -0.34 }, 0.6, '#3c4148');
        model.print(volts, { x: 0, y: 0.24 }, 0.42, '#3c4148');
      },
    };
  }
  if (/^AA|18650/.test(preset)) {
    const isLithium = preset.includes('18650');
    const can = 0.66;
    return {
      extent: box(-2.1, -0.7, 4.2, 1.4),
      height: 1.32,
      hasLegs: true,
      build(model) {
        axialLegs(model, 1.55, can);
        model.turned(-1.6, -1.3, 0, can, STEEL_STUFF, (x) => 0.24 * roundEnd(x + 1.6, 0.08));
        const stuff: Stuff = { color: isLithium ? '#1f7d52' : '#23262b', rough: 0.2 };
        model.turned(
          -1.4,
          1.55,
          0,
          can,
          stuff,
          (x) => can * (0.8 + 0.2 * roundEnd(Math.min(x + 1.4, 1.55 - x), 0.1)),
        );
        if (!isLithium)
          model.ink(rounded(box(-1.36, -1, 0.95, 2), 0), '#c97d28', { rough: 0.3, metal: 0.75 });
        model.ink(rounded(box(1.44, -1, 0.2, 2), 0), STEEL_STUFF.color, STEEL_STUFF);
        model.print(volts, { x: 0.5, y: 0 }, 0.52, PRINT);
        model.print('+', { x: -0.92, y: 0 }, 0.62, isLithium ? PRINT : '#241503');
      },
    };
  }
  // A 9 V block, or for higher voltages a bigger one of the same kind.
  const area = box(-1.16, -0.95, 2.66, 1.9);
  return {
    extent: box(-2.1, -1, 4.2, 2),
    height: 1.25,
    hasLegs: true,
    build(model) {
      for (const [y, half] of [
        [-0.45, 0.19],
        [0.45, 0.27],
      ] as const) {
        model.turned(-1.62, -1.1, y, 0.62, STEEL_STUFF, (x) => half * (x < -1.42 ? 1 : 0.72));
      }
      // The snaps are joined by a clip, with one lead on each side.
      leg(model, [-1.55, 0, 0.5], { x: -2, y: 0 });
      leg(model, [1.3, 0, 0.5], { x: 2, y: 0 });
      const plate = box(-1.42, -0.8, 0.14, 1.6);
      model.slab(
        rounded(plate, 0.05),
        plate,
        { color: '#17181b', rough: 0.6 },
        { top: 0.95, edge: 0.05 },
      );
      model.slab(
        rounded(area, 0.1),
        area,
        { color: '#23262b', rough: 0.26, metal: 0.1 },
        { top: 1.25, edge: 0.2, crown: 0.03 },
      );
      model.ink(rounded(box(-0.42, -1, 2, 2), 0), '#cf7c1f', { rough: 0.28, metal: 0.45 });
      model.line(new Path2D('M-.42 -.95V.95M1.28 -.95V.95'), '#f3d9ab', 0.05);
      model.print(volts, { x: 0.46, y: 0 }, 0.82, '#1e1102', 1.5);
      model.print('+', { x: -0.78, y: -0.45 }, 0.55, PRINT);
      model.print('−', { x: -0.78, y: 0.45 }, 0.55, PRINT);
    },
  };
}

function loudspeaker(): Look {
  const middle = { x: 0, y: 0 };
  const ring = (radius: number) => circle(middle, radius);
  return {
    extent: box(-2.15, -2, 4.15, 4),
    height: 1.1,
    hasLegs: true,
    build(model) {
      for (const y of [-1, 1]) leg(model, [-1.6, y, 0.5], { x: -2, y });
      model.disc(
        middle,
        1.95,
        { color: '#2c2f33', metal: 0.7, rough: 0.5, grain: 0.35 },
        { top: 0.9, edge: 0.08 },
      );
      for (let index = 0; index < 4; index += 1) {
        const angle = ((index + 0.5) * Math.PI) / 2;
        const at = { x: 1.76 * Math.cos(angle), y: 1.76 * Math.sin(angle) };
        model.disc(at, 0.13, { color: '#0b0c0d', rough: 0.9 }, { top: 0.6, edge: 0.02 });
        model.dome(at, 0.1, STEEL_STUFF, 0.74, 0.06);
      }
      // A rubber roll holds the cone.
      model.solid(ring(1.6), around(middle, 1.6), { color: '#1b1c1e', rough: 0.42 }, (x, y) => {
        const off = (Math.hypot(x, y) - 1.42) / 0.17;
        return 0.82 + 0.2 * Math.sqrt(Math.max(0, 1 - off * off));
      });
      model.solid(
        ring(1.27),
        around(middle, 1.27),
        { color: '#0d0e0f', rough: 0.8 },
        (x, y) => 0.25 + 0.4 * Math.hypot(x, y),
      );
    },
    moving: {
      reading: 'displacement',
      extent: around(middle, 1.32),
      build(model) {
        // Paper, pressed into a cone with a few rings that keep it stiff.
        model.solid(
          ring(1.29),
          around(middle, 1.29),
          { color: '#4a4540', rough: 0.85, grain: 0.7 },
          (x, y) => {
            const r = Math.hypot(x, y);
            return 0.18 + 0.5 * r + 0.014 * Math.cos(r * 34) * smooth(0.5, 0.7, r);
          },
        );
        model.dome(middle, 0.5, { color: '#2a2826', rough: 0.5, grain: 0.3 }, 0.38, 0.26);
      },
    },
  };
}

/** A flat plate with a small dome of silk in a short horn. */
function tweeter(): Look {
  const middle = { x: 0, y: 0 };
  return {
    extent: box(-2.15, -1.7, 3.85, 3.4),
    height: 0.8,
    hasLegs: true,
    build(model) {
      for (const y of [-1, 1]) leg(model, [-1.2, y, 0.4], { x: -2, y });
      model.disc(
        middle,
        1.6,
        { color: '#26282b', rough: 0.55, grain: 0.3 },
        { top: 0.6, edge: 0.06 },
      );
      for (let index = 0; index < 4; index += 1) {
        const angle = ((index + 0.5) * Math.PI) / 2;
        const at = { x: 1.32 * Math.cos(angle), y: 1.32 * Math.sin(angle) };
        model.disc(at, 0.13, { color: '#0b0c0d', rough: 0.9 }, { top: 0.6, edge: 0.02 });
        model.dome(at, 0.1, STEEL_STUFF, 0.6, 0.06);
      }
      model.solid(
        circle(middle, 1),
        around(middle, 1),
        { color: '#34373b', rough: 0.4 },
        (x, y) => 0.28 + 0.34 * Math.hypot(x, y) ** 2,
      );
    },
    moving: {
      reading: 'displacement',
      extent: around(middle, 0.62),
      build(model) {
        model.dome(middle, 0.58, { color: '#5b4a3c', rough: 0.7, grain: 0.35 }, 0.3, 0.36);
      },
    },
  };
}

/** The ideal sources do not exist as such, so they are small modules that do the same job. */
function sourceModule(kind: 'voltage' | 'current' | 'signal', legend: string): Look {
  const area = box(-1.6, -1.12, 3.2, 2.24);
  const color = { voltage: '#8f231e', current: '#1d4a93', signal: '#145f43' }[kind];
  return {
    extent: box(-2.1, -1.2, 4.2, 2.4),
    height: 0.9,
    hasLegs: true,
    build(model) {
      for (const side of [-1, 1]) leg(model, [side * 1.45, 0, 0.28], { x: side * 2, y: 0 });
      model.slab(
        rounded(area, 0.12),
        area,
        { color, rough: 0.3, grain: 0.12 },
        { top: 0.22, edge: 0.03 },
      );
      // Copper tracks show through the lacquer.
      model.line(
        new Path2D('M-1.38 0H-.9M1.38 0H.9M-1.38 0V.55H-.7M1.38 0V.55H.7'),
        'rgb(255 255 255 / 0.12)',
        0.14,
      );
      for (const x of [-1.38, 1.38]) {
        for (const y of [-0.9, 0.9]) {
          model.ink(circle({ x, y }, 0.14), BRASS.color, BRASS);
          model.ink(circle({ x, y }, 0.08), DARK, { rough: 1 });
        }
        // Solder rises along the leg.
        model.solid(
          circle({ x, y: 0 }, 0.24),
          around({ x, y: 0 }, 0.24),
          { ...TINNED, rough: 0.16 },
          (px, py) => {
            const r = Math.hypot(px - x, py) / 0.24;
            return 0.22 + 0.24 * (1 - Math.min(1, r)) ** 1.6;
          },
        );
      }
      if (kind === 'signal') {
        // A crystal in its metal can sets the pitch.
        const flange = box(-0.98, -0.8, 1.96, 1);
        model.slab(rounded(flange, 0.5), flange, STEEL_STUFF, { top: 0.3, edge: 0.03 });
        const can = box(-0.88, -0.7, 1.76, 0.8);
        model.slab(
          rounded(can, 0.4),
          can,
          { ...STEEL_STUFF, rough: 0.3, grain: 0.1 },
          { top: 0.85, edge: 0.12 },
        );
        model.line(
          new Path2D('M-.5 -.3C-.33 -.66 -.17 -.66 0 -.3S.33 .06 .5 -.3'),
          '#3c4148',
          0.055,
        );
      } else if (kind === 'voltage') {
        // Binding posts, red for plus.
        for (const [x, post] of [
          [-0.52, '#c22b22'],
          [0.52, '#25282d'],
        ] as const) {
          const at = { x, y: -0.26 };
          model.disc(at, 0.46, { color: post, rough: 0.3 }, { top: 0.6, edge: 0.06 });
          model.disc(at, 0.36, { color: post, rough: 0.3 }, { top: 0.95, edge: 0.08 });
          model.disc(at, 0.2, BRASS, { top: 1.02, edge: 0.03 });
          model.disc(at, 0.12, { color: '#120d05', rough: 0.9 }, { top: 0.6, edge: 0.02 });
          model.print(x < 0 ? '+' : '−', { x, y: 0.4 }, 0.36, PRINT);
        }
      } else {
        // A heat sink, because all the excess has to go somewhere.
        const base = box(-0.95, -0.82, 1.9, 1);
        model.slab(
          rounded(base, 0.03),
          base,
          { color: '#34383d', metal: 0.6, rough: 0.5 },
          { top: 0.4, edge: 0.02 },
        );
        for (let index = 0; index < 7; index += 1) {
          const fin = box(-0.95 + index * 0.297, -0.82, 0.12, 1);
          model.slab(
            rounded(fin, 0.02),
            fin,
            { color: '#4a4f55', metal: 0.7, rough: 0.42 },
            { top: 1, edge: 0.02 },
          );
        }
        model.line(new Path2D('M-.45 .42H.4M.2 .3L.42 .42L.2 .54'), PRINT, 0.06);
      }
      model.print(legend, { x: 0, y: 0.8 }, 0.42, PRINT, 2.1);
    },
  };
}

/** A darker version that stays a plain #rrggbb, for shading. */
function dim(color: string, share: number): string {
  const value = Number.parseInt(color.slice(1), 16);
  const part = (shift: number) => Math.round(((value >> shift) & 255) * share) << shift;
  return `#${(part(16) | part(8) | part(0)).toString(16).padStart(6, '0')}`;
}

/** From a few watts on, they come as a white block of cement. */
function powerResistor(ohms: number, watts: number): Look {
  const area = box(-1.55, -0.72, 3.1, 1.44);
  return {
    extent: box(-2.1, -0.8, 4.2, 1.6),
    height: 1.3,
    hasLegs: true,
    build(model) {
      for (const side of [-1, 1]) leg(model, [side * 1.4, 0, 0.6], { x: side * 2, y: 0 });
      model.slab(
        rounded(area, 0.07),
        area,
        { color: '#dcd9cf', rough: 0.85, grain: 0.7 },
        { top: 1.3, edge: 0.07 },
      );
      model.print(
        `${text(watts, 'W')}  ${text(ohms, 'Ω')}`,
        { x: 0, y: -0.16 },
        0.5,
        '#33363b',
        2.6,
      );
      model.print('CEMENT', { x: 0, y: 0.34 }, 0.26, '#6a6d72');
    },
  };
}

function inductor(): Look {
  const turns = 12;
  const coil = 1.02;
  const wire = coil / turns;
  return {
    extent: box(-2.1, -0.75, 4.2, 1.5),
    height: 1.3,
    hasLegs: true,
    build(model) {
      axialLegs(model, 1.3, 0.62);
      model.turned(
        -1.34,
        1.34,
        0,
        0.62,
        { color: '#33353a', rough: 0.6, grain: 0.4 },
        (x) => 0.44 * (0.8 + 0.2 * roundEnd(1.34 - Math.abs(x), 0.1)),
      );
      // Every turn is a round wire of its own.
      model.turned(-coil, coil, 0, 0.62, { color: '#c4703a', metal: 1, rough: 0.26 }, (x) => {
        const off = ((((x + coil) / (2 * wire)) % 1) - 0.5) * 2;
        return 0.52 + 0.1 * Math.sqrt(Math.max(0, 1 - off * off));
      });
    },
  };
}

function crystal(params: Params): Look {
  const hertz = num(params, 'frequency');
  const [value, digits] = hertz < 1e6 ? [hertz / 1e3, 3] : [hertz / 1e6, 4];
  // As makers print it: 16.000 or 11.0592.
  const marking = value.toFixed(digits).replace(/(\.\d{3})0$/, '$1');
  const can: Stuff = { ...STEEL_STUFF, rough: 0.28 };
  if (hertz < 1e6) {
    // A watch crystal: a small tube that lies on the bench, with both legs at one end.
    const radius = 0.4;
    const [top, bottom] = [-1, 0.62];
    const area = box(-radius, top, 2 * radius, bottom - top);
    return {
      extent: box(-2.1, -1.05, 4.2, 2.1),
      height: 2 * radius,
      hasLegs: true,
      build(model) {
        for (const side of [-1, 1]) {
          const bends: Bend[] = [[side * 0.13, bottom - 0.1, radius]];
          for (let step = 0; step <= 12; step += 1) {
            const t = step / 12;
            const angle = (t * Math.PI) / 2;
            bends.push([
              side * (0.13 + 1.87 * (1 - Math.cos(angle))),
              bottom + 0.22 * Math.sin(2 * angle) - bottom * smooth(0.25, 1, t),
              LEG + (radius - LEG) * (1 - smooth(0, 0.7, t)),
            ]);
          }
          model.wire(bends, 0.05, TINNED);
        }
        model.solid(rounded(area, 0.12), area, can, (x, y) => {
          const end = roundEnd(Math.min(y - top, bottom - y), 0.14);
          const across = Math.min(1, Math.abs(x) / radius);
          return radius + radius * Math.sqrt(1 - across * across) * (0.8 + 0.2 * end);
        });
        // Glass closes the end that the legs come out of.
        model.ink(rounded(box(-radius, bottom - 0.13, 2 * radius, 0.13), 0), '#5a5f63', {
          rough: 0.3,
        });
      },
    };
  }
  // The low can that most crystals come in, standing on its flange.
  const flange = box(-1.42, -0.66, 2.84, 1.32);
  const body = box(-1.27, -0.51, 2.54, 1.02);
  return {
    extent: box(-2.1, -0.75, 4.2, 1.5),
    height: 1.1,
    hasLegs: true,
    build(model) {
      for (const side of [-1, 1]) leg(model, [side * 1.2, 0, 0.12], { x: side * 2, y: 0 });
      model.slab(rounded(flange, 0.66), flange, STEEL_STUFF, { top: 0.22, edge: 0.05 });
      model.slab(rounded(body, 0.51), body, can, { top: 1.1, edge: 0.13 });
      model.print(marking, { x: 0, y: 0.01 }, 0.5, '#2c3136', 1.95);
    },
  };
}

function photoresistor(): Look {
  const middle = { x: 0, y: 0 };
  return {
    extent: box(-2.1, -1, 4.2, 2),
    height: 0.5,
    hasLegs: true,
    build(model) {
      for (const side of [-1, 1]) leg(model, [side * 0.7, 0, 0.2], { x: side * 2, y: 0 });
      model.disc(
        middle,
        0.94,
        { color: '#ddd2ba', rough: 0.4, grain: 0.15 },
        { top: 0.44, edge: 0.08 },
      );
      // The sensitive track winds between two electrodes, under clear lacquer.
      model.ink(circle(middle, 0.78), '#b9b2a2', { rough: 0.12 });
      model.line(
        new Path2D(
          'M-.52 -.46H.38Q.54 -.46 .54 -.31T.38 -.155H-.38Q-.54 -.155 -.54 0T-.38 .155H.38Q.54 .155 .54 .31T.38 .46H-.52',
        ),
        '#b8431f',
        0.13,
      );
      for (const side of [-1, 1])
        model.dome({ x: side * 0.72, y: 0 }, 0.09, { color: '#caccce', metal: 1 }, 0.42, 0.05);
    },
  };
}

function diode(preset = ''): Look {
  const isGlass = /1N4148|1N34A|BAT85|BZX/.test(preset);
  // DO-201, DO-15 and DO-41.
  const isBig = /1N54|1N582[0-2]/.test(preset);
  const isMiddle = /1N539|FR20/.test(preset);
  const half = isGlass ? 0.85 : isBig ? 1.25 : isMiddle ? 1.1 : 1;
  const radius = isGlass ? 0.38 : isBig ? 0.64 : isMiddle ? 0.55 : 0.48;
  return {
    extent: box(-2.1, -radius - 0.08, 4.2, 2 * radius + 0.16),
    height: 2 * radius,
    hasLegs: true,
    build(model) {
      axialLegs(model, half, radius);
      const stuff: Stuff = isGlass ? { color: '#a8481d', rough: 0.05 } : MOULDED;
      model.turned(
        -half,
        half,
        0,
        radius,
        stuff,
        (x) => 0.08 + (radius - 0.08) * roundEnd(half - Math.abs(x), isGlass ? 0.3 : 0.1),
      );
      if (isGlass) {
        // The two slugs that hold the chip show through the glass.
        const slug = { color: '#6d2b10', rough: 0.05 };
        model.ink(rounded(box(-0.62, -0.2, 0.55, 0.4), 0.05), slug.color);
        model.ink(rounded(box(-0.02, -0.2, 0.5, 0.4), 0.05), slug.color);
        model.ink(rounded(box(half - 0.42, -1, 0.22, 2), 0), '#141416', { rough: 0.2 });
      } else {
        model.ink(rounded(box(half - 0.42, -1, 0.24, 2), 0), '#c9ccce', { rough: 0.5 });
        if (preset) model.print(preset, { x: -0.18, y: 0 }, 0.31, '#c9ccd0', 1.25);
      }
    },
  };
}

const POWER_CASE = /BD139|BD140|D882|B772|TIP|IRF|IRL/;
/** Plastic all over at the front, with a hole through the middle. */
const SLIM_CASE = /BD139|BD140|D882|B772/;
const METAL_CASE = /2N3055|MJ2955/;
const CAN_CASE = /AC128|2N2222|2N2907/;

/** The legs of a transistor in the places where its symbol has its terminals. */
function transistorLegs(model: Model, x: number, y: number, z: number): void {
  leg(model, [x, 0, z], { x: -2, y: 0 });
  for (const side of [-1, 1]) leg(model, [0.8, side * y, z], { x: 1, y: side * 2 });
}

function canTransistor(preset: string): Look {
  const middle = { x: 0.25, y: 0 };
  return {
    extent: box(-2.1, -2.1, 4.2, 4.2),
    height: 1.5,
    hasLegs: true,
    build(model) {
      transistorLegs(model, -0.8, 0.9, 0.2);
      const tab = new Path2D('M-.5 1L-.86 1.36L-.64 1.58L-.24 1.2Z');
      model.slab(tab, box(-0.9, 0.95, 0.7, 0.7), STEEL_STUFF, { top: 0.28, edge: 0.03 });
      model.disc(middle, 1.24, STEEL_STUFF, { top: 0.32, edge: 0.05 });
      model.disc(
        middle,
        1.02,
        { color: '#c6c9ca', metal: 1, rough: 0.33, grain: 0.12 },
        { top: 1.5, edge: 0.16, crown: 0.02 },
      );
      model.print(preset, middle, 0.38, '#33373c', 1.6);
    },
  };
}

function metalPowerTransistor(preset: string): Look {
  return {
    extent: box(-2.1, -2.1, 4.4, 4.2),
    height: 1.35,
    hasLegs: true,
    build(model) {
      transistorLegs(model, -1.5, 1.1, 0.15);
      const plate = new Path2D(
        'M-1.7 0Q-1.7 -.4 -1.3 -.7L-.2 -1.45Q.25 -1.62 .7 -1.45L1.8 -.7Q2.2 -.4 2.2 0Q2.2 .4 1.8 .7L.7 1.45Q.25 1.62 -.2 1.45L-1.3 .7Q-1.7 .4 -1.7 0Z',
      );
      model.slab(
        plate,
        box(-1.75, -1.6, 4, 3.2),
        { color: '#b9bcbd', metal: 1, rough: 0.4, grain: 0.2 },
        { top: 0.36, edge: 0.06 },
      );
      for (const x of [-1.24, 1.74])
        model.disc({ x, y: 0 }, 0.21, { color: '#101113', rough: 0.9 }, { top: 0.1, edge: 0.02 });
      const middle = { x: 0.25, y: 0 };
      model.disc(middle, 1.08, STEEL_STUFF, { top: 0.5, edge: 0.06 });
      model.disc(
        middle,
        0.98,
        { color: '#cbcdce', metal: 1, rough: 0.3, grain: 0.1 },
        { top: 1.35, edge: 0.22, crown: 0.03 },
      );
      model.print(preset, middle, 0.38, '#33373c', 1.5);
    },
  };
}

/** A plastic block moulded onto a metal tab, with a hole for the screw of a heat sink. */
function tabbed(model: Model, body: Extent, tab: Extent, hole: { x: number; y: number }): void {
  const tin: Stuff = { color: '#c9cccd', metal: 1, rough: 0.34, grain: 0.12 };
  model.slab(rounded(tab, 0.1), tab, tin, { top: 0.36, edge: 0.04 });
  model.disc(hole, 0.28, { color: '#0c0d0e', rough: 0.95 }, { top: 0.06, edge: 0.02 });
  model.slab(rounded(body, 0.06), body, MOULDED, { top: 0.95, edge: 0.09 });
}

/** It lies on its back, and its outer legs are bent around it. */
function powerTransistor(preset: string): Look {
  return {
    extent: box(-2.1, -2.1, 4.2, 4.2),
    height: 0.95,
    hasLegs: true,
    build(model) {
      model.wire(
        [
          [-0.8, 0, 0.35],
          [-1.4, 0, 0.3],
          [-1.7, 0, LEG],
          [-2, 0, LEG],
        ],
        LEG,
        TINNED,
      );
      for (const side of [-1, 1]) {
        model.wire(
          [
            [-0.8, side * 0.6, 0.35],
            [-1.14, side * 0.6, 0.3],
            [-1.3, side * 0.72, 0.2],
            [-1.34, side * 1.22, LEG],
            [-1.18, side * 1.42, LEG],
            [0.78, side * 1.42, LEG],
            [1, side * 1.62, LEG],
            [1, side * 2, LEG],
          ],
          LEG,
          TINNED,
        );
      }
      if (SLIM_CASE.test(preset)) {
        const body = box(-0.95, -0.9, 2.3, 1.8);
        model.slab(rounded(body, 0.06), body, MOULDED, { top: 0.7, edge: 0.08 });
        const hole = { x: 0.85, y: 0 };
        model.disc(hole, 0.32, { color: '#1a1b1e', rough: 0.7 }, { top: 0.6, edge: 0.03 });
        model.disc(hole, 0.22, { color: '#08090a', rough: 1 }, { top: 0.05, edge: 0.02 });
        model.print(preset, { x: -0.2, y: 0 }, 0.38, '#c9ccd0', 1.2);
        return;
      }
      tabbed(model, box(-0.95, -1.05, 1.9, 2.1), box(0.6, -1.05, 1.35, 2.1), { x: 1.5, y: 0 });
      model.print(preset, { x: 0, y: 0 }, 0.44, '#c9ccd0', 1.6);
    },
  };
}

const regulator = (preset = ''): Look => ({
  extent: box(-3.1, -2.05, 6.2, 4.15),
  height: 0.95,
  hasLegs: true,
  build(model) {
    model.wire(
      [
        [0, 0.8, 0.35],
        [0, 1.4, 0.3],
        [0, 1.7, LEG],
        [0, 2, LEG],
      ],
      LEG,
      TINNED,
    );
    for (const side of [-1, 1]) {
      model.wire(
        [
          [side * 0.8, 0.8, 0.35],
          [side * 0.8, 1.2, 0.3],
          [side * 0.95, 1.4, 0.2],
          [side * 1.6, 1.4, LEG],
          [side * 1.8, 1.2, LEG],
          [side * 1.8, 0.2, LEG],
          [side * 2, 0, LEG],
          [side * 3, 0, LEG],
        ],
        LEG,
        TINNED,
      );
    }
    tabbed(model, box(-1.3, -0.9, 2.6, 1.95), box(-1.3, -2, 2.6, 1.4), { x: 0, y: -1.5 });
    model.print(preset || 'REG', { x: 0, y: -0.12 }, 0.52, '#c9ccd0', 2.2);
    model.print('in', { x: -0.8, y: 0.62 }, 0.36, '#9a9da2');
    model.print('out', { x: 0.76, y: 0.62 }, 0.36, '#9a9da2');
  },
});

/** A chip in the usual case with two rows of legs. The rows run along x, pin 1 at the lower left. */
function dualInLineChip(
  model: Model,
  legs: readonly { x: number; y: number }[],
  scale: number,
  /** Turns it a quarter clockwise, so that pin 1 comes to the upper left. */
  upright: boolean,
  bottom: number,
): void {
  const at = (x: number, y: number) =>
    upright ? { x: -y * scale, y: x * scale } : { x: x * scale, y: y * scale };
  const area = (x: number, y: number, width: number, height: number): Extent => {
    const from = at(x, y);
    const to = at(x + width, y + height);
    return box(
      Math.min(from.x, to.x),
      Math.min(from.y, to.y),
      Math.abs(to.x - from.x),
      Math.abs(to.y - from.y),
    );
  };
  const tin: Stuff = { color: '#cfd1d2', metal: 1, rough: 0.3 };
  for (const { x, y } of legs) {
    const out = y > 0 ? 1 : -1;
    const foot = area(x - 0.13, Math.min(y, y + out * 0.12), 0.26, 0.12);
    model.slab(rounded(foot, 0.02), foot, tin, { top: bottom + 0.1, edge: 0.03 });
    const shoulder = area(x - 0.24, Math.min(y - out * 0.4, y), 0.48, 0.4);
    model.slab(rounded(shoulder, 0.03), shoulder, tin, { top: bottom + 0.55 * scale, edge: 0.08 });
  }
  const left = Math.min(...legs.map(({ x }) => x)) - 0.48;
  const right = Math.max(...legs.map(({ x }) => x)) + 0.48;
  const top = Math.min(...legs.map(({ y }) => y)) + 0.27;
  const low = Math.max(...legs.map(({ y }) => y)) - 0.27;
  const body = area(left, top, right - left, low - top);
  const height = bottom + 1.05 * scale;
  model.slab(rounded(body, 0.05), body, MOULDED, { top: height, edge: 0.1 * scale });
  // A notch at the end where pin 1 is, and a dimple beside it.
  const notch = at(left + 0.1, (top + low) / 2);
  model.disc(
    notch,
    0.28 * scale,
    { color: '#1a1b1e', rough: 0.7 },
    { top: height - 0.12, edge: 0.03 },
  );
  model.disc(
    at(left + 0.42, low - 0.42),
    0.15 * scale,
    { color: '#1d1e21', rough: 0.5 },
    { top: height - 0.05, edge: 0.03 },
  );
}

const EIGHT = [2, -1].flatMap((y) => [-1, 0, 1, 2].map((x) => ({ x, y })));

/**
 * A chip on a small board that brings its legs out to where the circuit needs them, as people do
 * who try out a chip without a breadboard.
 */
function chipBoard(
  definition: PartDefinition,
  { half, tall = half, color, label, names }: ChipBoard,
  params: Params,
  preset?: string,
): Look {
  const area = box(-half, -tall, 2 * half, 2 * tall);
  const real = definition.packageFor?.(params, preset);
  const scale = half > 3 ? 0.84 : 0.72;
  const legs = (real?.legs ?? EIGHT).map(({ x, y }) => ({ x: x - 0.5, y: y - 0.5 }));
  const { bounds } = definition.symbol;
  const top = 0.22;
  return {
    extent: box(bounds.x - 0.1, bounds.y - 0.1, bounds.width + 0.2, bounds.height + 0.2),
    height: 1.1,
    hasLegs: true,
    build(model) {
      const pads = definition.terminals.map(({ id, at, leaves }) => {
        const isSide = leaves === 'left' || leaves === 'right';
        const pad = isSide
          ? { x: Math.sign(at.x) * (half - 0.32), y: at.y }
          : { x: at.x, y: Math.sign(at.y) * (tall - 0.32) };
        leg(model, [pad.x, pad.y, 0.26], at);
        return { id, pad, isSide };
      });
      model.slab(
        rounded(area, 0.16),
        area,
        { color, rough: 0.32, grain: 0.12 },
        { top, edge: 0.03 },
      );
      for (const { id, pad, isSide } of pads) {
        const pin = real?.terminals[id];
        if (pin) {
          // A copper track under the lacquer, from the leg to the pad.
          const from = { x: -(pin.y - 0.5) * scale, y: (pin.x - 0.5) * scale };
          const track = new Path2D();
          track.moveTo(from.x, from.y);
          if (isSide) track.lineTo(pad.x - Math.sign(pad.x) * 0.45, from.y);
          else track.lineTo(from.x, pad.y - Math.sign(pad.y) * 0.45);
          track.lineTo(pad.x, pad.y);
          model.line(track, 'rgb(255 255 255 / 0.16)', 0.13);
        }
        model.ink(circle(pad, 0.27), BRASS.color, BRASS);
        model.solid(circle(pad, 0.22), around(pad, 0.22), { ...TINNED, rough: 0.2 }, (x, y) => {
          const r = Math.hypot(x - pad.x, y - pad.y) / 0.22;
          return top + 0.22 * (1 - Math.min(1, r)) ** 1.6;
        });
        const name = names[id];
        if (!name) continue;
        const isWord = /\w/.test(name);
        const size = isWord ? 0.36 : 0.56;
        // A slash in front means that the leg works while it is low, which print shows as a bar.
        const word = name.replace(/^\//, '');
        const reach = isWord ? 0.32 * size * word.length : 0;
        // Beside the pad, clear of its track, and never over the edge of the board.
        const place = isSide
          ? {
              x: Math.sign(pad.x) * Math.min(Math.abs(pad.x) - 0.06, half - 0.12 - reach),
              y: pad.y + (pad.y > 0 ? 0.5 : -0.5),
            }
          : { x: pad.x + (pad.x > 0 ? 0.62 : -0.62), y: pad.y };
        model.print(word, place, size, '#f1ece0');
        if (word !== name) {
          const bar = `M${place.x - reach} ${place.y - 0.22}H${place.x + reach}`;
          model.line(new Path2D(bar), '#f1ece0', 0.04);
        }
      }
      // A long board has no room for holes beside its pads.
      for (const x of tall === half ? [-1, 1] : []) {
        for (const y of [-1, 1]) {
          const at = { x: x * (half - 0.3), y: y * (tall - 0.3) };
          model.ink(circle(at, 0.15), '#0f1512', { rough: 1 });
        }
      }
      dualInLineChip(model, legs, scale, true, top);
      model.print(label, { x: 0, y: 0.1 }, 0.42, '#d3d6da', 1.9 * scale);
    },
  };
}

interface ChipBoard {
  /** From its middle to its edges. */
  half: number;
  tall?: number;
  color: string;
  label: string;
  names: Record<string, string>;
}

/** A board as long as its chip has legs, with every leg brought out straight to the side. */
function pinoutBoard(
  definition: PartDefinition,
  color: string,
  label: string,
  params: Params,
  preset?: string,
): Look {
  const names = Object.fromEntries(definition.terminals.map(({ id }) => [id, padName(id)]));
  const tall = definition.symbol.bounds.height / 2 - 0.15;
  return chipBoard(definition, { half: 3.1, tall, color, label, names }, params, preset);
}

/** What is printed beside a pad. Each amplifier of a chip has its letter at its output. */
function padName(id: string): string {
  const [, kind, letter = ''] = /^(in\+|in-|out)_(\w)$/.exec(id) ?? [];
  if (kind) return { 'in+': '+', 'in-': '−', out: letter.toUpperCase() }[kind] ?? id;
  return (id.startsWith('/') ? '/' : '') + legName(id);
}

const OPAMP_NAMES = { 'in+': '+', 'in-': '−', out: 'out', 'v+': 'V+', 'v-': 'V−' };
const LM386_NAMES = {
  'in+': '+',
  'in-': '−',
  out: 'out',
  vs: 'Vs',
  gnd: 'gnd',
  gain1: '1',
  gain8: '8',
  bypass: 'byp',
};
const TIMER_NAMES = {
  gnd: 'gnd',
  trigger: 'trg',
  out: 'out',
  reset: 'rst',
  control: 'ctl',
  threshold: 'thr',
  discharge: 'dis',
  vcc: 'V+',
};

/** A cap with a pointer that turns through 300 degrees, seen from above. */
function knob(
  model: Model,
  at: { x: number; y: number },
  radius: number,
  z: number,
  turn: number,
): void {
  const flutes = 20;
  const reach = (angle: number) => radius * (0.965 + 0.035 * Math.cos(angle * flutes));
  const skirt = new Path2D();
  for (let step = 0; step < 240; step += 1) {
    const angle = (step * Math.PI) / 120;
    skirt.lineTo(at.x + reach(angle) * Math.cos(angle), at.y + reach(angle) * Math.sin(angle));
  }
  skirt.closePath();
  model.slab(
    skirt,
    around(at, radius),
    { color: '#25272b', rough: 0.42, grain: 0.25 },
    { top: z, edge: 0.14 },
  );
  model.disc(
    at,
    radius * 0.66,
    { color: '#cfd1d2', metal: 1, rough: 0.3, grain: 0.08 },
    { top: z + 0.06, edge: 0.04 },
  );
  const angle = ((KNOB.from + KNOB.sweep * turn) * Math.PI) / 180;
  const pointer = new Path2D();
  pointer.moveTo(at.x + 0.2 * radius * Math.cos(angle), at.y + 0.2 * radius * Math.sin(angle));
  pointer.lineTo(at.x + 0.94 * radius * Math.cos(angle), at.y + 0.94 * radius * Math.sin(angle));
  model.line(pointer, '#e8671c', radius * 0.13);
}

function screwTerminal(places: readonly number[]): Look {
  const left = Math.min(...places) - 1;
  const width = 2 * places.length;
  return {
    extent: box(left - 0.1, -1.6, width + 0.2, 3.7),
    height: 1.9,
    hasLegs: true,
    build(model) {
      const green = { color: '#2f8a4e', rough: 0.42, grain: 0.1 };
      for (const x of places) leg(model, [x, 1.1, 0.4], { x, y: 2 });
      const front = box(left, -1.5, width, 3);
      model.slab(rounded(front, 0.08), front, green, { top: 1, edge: 0.07 });
      const top = box(left, -1.5, width, 2.3);
      model.slab(rounded(top, 0.08), top, green, { top: 1.7, edge: 0.1 });
      for (const x of places) {
        // The opening for the wire, in the lower step at the front.
        model.ink(rounded(box(x - 0.55, 0.92, 1.1, 0.44), 0.06), '#0e2416');
        model.ink(circle({ x, y: -0.35 }, 0.76), '#174a2a');
        model.disc(
          { x, y: -0.35 },
          0.64,
          { color: '#c9ccd0', metal: 1, rough: 0.3 },
          { top: 1.75, edge: 0.08 },
        );
        const slot = new Path2D(`M${x - 0.42} -.05L${x + 0.42} -.65`);
        model.line(slot, '#3a3d42', 0.14);
      }
    },
  };
}

function pinHeader(places: readonly number[]): Look {
  const left = Math.min(...places) - 0.5;
  return {
    extent: box(left - 0.1, -0.6, places.length + 0.2, 1.7),
    height: 1.5,
    hasLegs: true,
    build(model) {
      const plastic = { color: '#1d1f23', rough: 0.5, grain: 0.15 };
      for (const x of places) leg(model, [x, 0.4, 0.2], { x, y: 1 });
      for (const x of places) {
        // Notches between the pins are where the strip breaks.
        const block = new Path2D(
          `M${x - 0.4} -.5H${x + 0.4}L${x + 0.5} -.32V.32L${x + 0.4} .5H${x - 0.4}L${x - 0.5} .32V-.32Z`,
        );
        model.slab(block, box(x - 0.5, -0.5, 1, 1), plastic, { top: 0.6, edge: 0.05 });
      }
      for (const x of places) {
        const pin = box(x - 0.15, -0.15, 0.3, 0.3);
        model.slab(
          rounded(pin, 0.03),
          pin,
          { color: '#e0b84c', metal: 1, rough: 0.25 },
          { top: 1.5, edge: 0.06 },
        );
      }
    },
  };
}

/** Two digits and the number of zeros after them: 103 is 10 kΩ. */
function digitCode(value: number): string {
  if (!(value >= 10)) return String(value);
  const zeros = Math.floor(Math.log10(value)) - 1;
  const digits = Math.round(value / 10 ** zeros);
  return digits === 100 ? `10${zeros + 1}` : `${digits}${zeros}`;
}

function trimmer(params: Params): Look {
  const middle = { x: 0, y: -0.2 };
  return {
    extent: box(-2.1, -2.1, 4.2, 3.2),
    height: 1,
    hasLegs: true,
    build(model) {
      for (const side of [-1, 1]) leg(model, [side * 0.9, 0, 0.3], { x: side * 2, y: 0 });
      leg(model, [0, -1.1, 0.3], { x: 0, y: -2 });
      const body = box(middle.x - 1.05, middle.y - 1.05, 2.1, 2.1);
      model.slab(
        rounded(body, 0.1),
        body,
        { color: '#1f5fae', rough: 0.4, grain: 0.12 },
        { top: 0.8, edge: 0.08 },
      );
      const screw = { x: middle.x, y: middle.y - 0.2 };
      model.disc(
        screw,
        0.66,
        { color: '#e9e6dc', rough: 0.45, grain: 0.08 },
        { top: 0.92, edge: 0.07 },
      );
      const angle = ((KNOB.from + KNOB.sweep * num(params, 'position')) * Math.PI) / 180;
      const [x, y] = [Math.cos(angle), Math.sin(angle)];
      const slot = new Path2D();
      slot.moveTo(screw.x - 0.42 * x, screw.y - 0.42 * y);
      slot.lineTo(screw.x + 0.5 * x, screw.y + 0.5 * y);
      model.line(slot, '#55524a', 0.15);
      // The arrow shows which end of the slot points at the wiper.
      const tip = new Path2D();
      tip.moveTo(screw.x + 0.6 * x, screw.y + 0.6 * y);
      tip.lineTo(screw.x + 0.36 * x - 0.2 * y, screw.y + 0.36 * y + 0.2 * x);
      tip.lineTo(screw.x + 0.36 * x + 0.2 * y, screw.y + 0.36 * y - 0.2 * x);
      tip.closePath();
      model.ink(tip, '#55524a');
      model.print(
        digitCode(num(params, 'resistance')),
        { x: middle.x, y: middle.y + 0.76 },
        0.36,
        PRINT,
      );
    },
  };
}

function potentiometer(params: Params): Look {
  const middle = { x: 0, y: -0.22 };
  return {
    extent: box(-2.1, -2.1, 4.2, 3.2),
    height: 1.7,
    hasLegs: true,
    build(model) {
      for (const side of [-1, 1]) leg(model, [side * 1.05, 0, 0.3], { x: side * 2, y: 0 });
      leg(model, [0, -1.2, 0.3], { x: 0, y: -2 });
      model.disc(
        middle,
        1.26,
        { color: '#24507a', rough: 0.35, grain: 0.15 },
        { top: 0.5, edge: 0.06 },
      );
      for (let index = 0; index <= 10; index += 1) {
        const angle = ((-240 + 30 * index) * Math.PI) / 180;
        const mark = new Path2D();
        mark.moveTo(middle.x + 1 * Math.cos(angle), middle.y + 1 * Math.sin(angle));
        mark.lineTo(middle.x + 1.15 * Math.cos(angle), middle.y + 1.15 * Math.sin(angle));
        model.line(mark, PRINT, 0.055);
      }
      knob(model, middle, 0.88, 1.5, num(params, 'position'));
    },
  };
}

function pushButton(isDown: boolean): Look {
  const area = box(-1.15, -0.92, 2.3, 1.84);
  const middle = { x: 0, y: 0 };
  return {
    extent: box(-2.1, -1, 4.2, 2),
    height: isDown ? 0.85 : 1.35,
    hasLegs: true,
    build(model) {
      for (const side of [-1, 1]) leg(model, [side * 1.05, 0, 0.3], { x: side * 2, y: 0 });
      model.slab(rounded(area, 0.1), area, MOULDED, { top: 0.55, edge: 0.05 });
      const plate = box(-1.02, -0.8, 2.04, 1.6);
      model.slab(
        rounded(plate, 0.08),
        plate,
        { color: '#c3c6c7', metal: 1, rough: 0.38, grain: 0.15 },
        { top: 0.62, edge: 0.04 },
      );
      for (const x of [-0.84, 0.84])
        for (const y of [-0.62, 0.62]) model.dome({ x, y }, 0.1, MOULDED, 0.6, 0.07);
      model.disc(middle, 0.72, { color: '#0e0f10', rough: 0.9 }, { top: 0.5, edge: 0.02 });
      model.disc(
        middle,
        0.64,
        { color: '#b81f1b', rough: 0.22 },
        { top: isDown ? 0.78 : 1.35, edge: 0.12, crown: -0.02 },
      );
    },
  };
}

function relay(params: Params): Look {
  const area = box(-2.3, -2.6, 4.6, 5.2);
  return {
    extent: box(-3.1, -2.7, 6.2, 5.4),
    height: 2.2,
    hasLegs: true,
    build(model) {
      for (const y of [-2, 2]) leg(model, [-2.2, y, 0.3], { x: -3, y });
      for (const y of [-2, 0, 2]) leg(model, [2.2, y, 0.3], { x: 3, y });
      model.slab(
        rounded(area, 0.16),
        area,
        { color: '#1c57a5', rough: 0.24, grain: 0.1 },
        { top: 2.2, edge: 0.14, crown: 0.04 },
      );
      const ink = '#dce8f7';
      model.print('RELAY', { x: 0, y: -1.5 }, 0.72, ink);
      model.print(`${text(num(params, 'coil_voltage'), 'V')} DC`, { x: 0, y: -0.7 }, 0.56, ink);
      model.line(
        new Path2D('M-1.7 .5H-.8V1.7H-1.7ZM-1.7 .8L-.8 1.4M.2 .6H.9M.2 1.6H.9M1.7 1.1H1.3L.8 .72'),
        ink,
        0.07,
      );
      model.print('nc', { x: 1.8, y: -1.95 }, 0.42, ink);
      model.print('no', { x: 1.8, y: 2 }, 0.42, ink);
      // The spot where the case was filled, as on every one of them.
      model.disc(
        { x: -1.9, y: 2.2 },
        0.13,
        { color: '#143f78', rough: 0.4 },
        { top: 2.1, edge: 0.03 },
      );
    },
  };
}

function fuse(params: Params): Look {
  const radius = 0.46;
  return {
    extent: box(-2.1, -0.52, 4.2, 1.04),
    height: 0.96,
    hasLegs: true,
    build(model) {
      axialLegs(model, 1.4, radius);
      model.turned(-1.3, 1.3, 0, radius, { color: '#51676b', rough: 0.03 }, () => radius - 0.04);
      // The wire that melts, seen through the glass.
      model.line(new Path2D('M-.95 .03Q-.45 -.08 0 .04T.95 -.02'), '#e4e6e4', 0.05);
      for (const side of [-1, 1]) {
        const from = side < 0 ? -1.42 : 0.88;
        model.turned(from, from + 0.54, 0, radius, STEEL_STUFF, (x) => {
          const outer = 1.42 - Math.abs(x);
          return radius * (0.82 + 0.18 * roundEnd(outer, 0.1));
        });
      }
      model.print(text(num(params, 'rating'), 'A'), { x: 0, y: 0.2 }, 0.3, '#e9efef');
    },
  };
}

function lamp(): Look {
  const middle = { x: 0, y: 0 };
  return {
    extent: box(-2.1, -1, 4.2, 2),
    height: 1.7,
    hasLegs: true,
    build(model) {
      for (const side of [-1, 1]) leg(model, [side * 0.7, 0, 0.2], { x: side * 2, y: 0 });
      model.disc(middle, 0.95, BRASS, { top: 0.4, edge: 0.08 });
      model.disc(middle, 0.84, { ...BRASS, rough: 0.42 }, { top: 0.55, edge: 0.06 });
      model.dome(middle, 0.74, { color: '#6b675c', rough: 0.03 }, 0.55, 1.05);
      // The filament on its two posts.
      model.line(new Path2D('M-.36 .24V-.02M.36 .24V-.02'), '#2c2a26', 0.06);
      model.line(
        new Path2D('M-.36 -.02L-.26 -.14L-.16 .06L-.05 -.14L.06 .06L.16 -.14L.26 .06L.36 -.02'),
        '#e0a052',
        0.055,
      );
    },
  };
}

/** A round body standing upright on the page, that is, lying along y. */
function turnedDown(
  model: Model,
  from: number,
  to: number,
  x: number,
  axis: number,
  stuff: Stuff,
  radius: (y: number) => number,
): void {
  const path = new Path2D();
  let widest = 0;
  for (let step = 0; step <= 160; step += 1) {
    const y = from + ((to - from) * step) / 160;
    widest = Math.max(widest, radius(y));
    path.lineTo(x - radius(y), y);
  }
  for (let step = 160; step >= 0; step -= 1) {
    const y = from + ((to - from) * step) / 160;
    path.lineTo(x + radius(y), y);
  }
  path.closePath();
  model.solid(path, box(x - widest, from, 2 * widest, to - from), stuff, (px, py) => {
    const r = radius(Math.min(to, Math.max(from, py)));
    return axis + Math.sqrt(Math.max(0, r * r - (px - x) ** 2));
  });
}

function transformer(definition: PartDefinition, preset = ''): Look {
  const area = box(-1.55, -2.35, 3.1, 4.7);
  return {
    extent: box(-2.1, -2.45, 4.2, 4.9),
    height: 2.2,
    hasLegs: true,
    build(model) {
      for (const { at } of definition.terminals) leg(model, [Math.sign(at.x) * 1.3, at.y, 0.6], at);
      // A stack of thin sheets of iron, held by two screws.
      model.slab(
        rounded(area, 0.05),
        area,
        { color: '#6c7176', metal: 0.85, rough: 0.5, grain: 0.35 },
        { top: 1.1, edge: 0.05 },
      );
      for (const y of [-2.1, 2.1])
        for (const x of [-1.05, 1.05]) model.dome({ x, y }, 0.15, STEEL_STUFF, 1.08, 0.12);
      const coil = 1.62;
      const flat = 0.72;
      // The coil bulges out of the core on a former of pale plastic.
      const former = box(-1.42, -1.74, 2.84, 3.48);
      model.slab(
        rounded(former, 0.08),
        former,
        { color: '#d9d2bd', rough: 0.5 },
        { top: 1.35, edge: 0.05 },
      );
      const winding = box(-1.32, -coil, 2.64, 2 * coil);
      const round = (x: number) => {
        const over = Math.max(0, Math.abs(x) - flat) / (1.32 - flat);
        return 1.4 + 0.8 * Math.sqrt(Math.max(0, 1 - Math.min(1, over) ** 2));
      };
      const wire = 0.09;
      model.solid(
        rounded(winding, 0.05),
        winding,
        { color: '#b96a35', metal: 1, rough: 0.3 },
        (x, y) => {
          const off = ((((y + coil) / wire) % 1) - 0.5) * 2;
          return round(x) - 0.04 + 0.03 * Math.sqrt(Math.max(0, 1 - off * off));
        },
      );
      // Yellow tape holds the winding, except at its ends.
      const tape = box(-1.32, -1.16, 2.64, 2.32);
      model.solid(
        rounded(tape, 0.02),
        tape,
        { color: '#d9a21c', rough: 0.3, grain: 0.1 },
        (x) => round(x) + 0.02,
      );
      const watts = /(\d+) (VA|W)/.exec(preset);
      model.print(watts ? `${watts[1]} ${watts[2]}` : 'T', { x: 0, y: 0 }, 0.58, '#3a2803', 1.9);
    },
  };
}

function electret(): Look {
  const middle = { x: 0, y: 0 };
  return {
    extent: box(-1.35, -1.35, 3.45, 2.7),
    height: 1,
    hasLegs: true,
    build(model) {
      for (const y of [-1, 1]) leg(model, [0.7, y * 0.6, 0.2], { x: 2, y });
      model.disc(
        middle,
        1.24,
        { color: '#d2d5d6', metal: 1, rough: 0.26 },
        { top: 0.95, edge: 0.12 },
      );
      model.disc(middle, 0.96, { color: '#0c0d0e', rough: 1 }, { top: 0.78, edge: 0.02 });
      model.disc(
        middle,
        0.92,
        { color: '#1d1f23', rough: 1, grain: 1 },
        { top: 0.9, edge: 0.08, crown: 0.03 },
      );
    },
  };
}

function dynamicMicrophone(): Look {
  const middle = { x: -0.35, y: 0 };
  const ball = 1.38;
  return {
    extent: box(-1.8, -1.5, 3.9, 3),
    height: 2.7,
    hasLegs: true,
    build(model) {
      for (const y of [-1, 1]) leg(model, [1.4, y * 0.7, 0.9], { x: 2, y });
      model.turned(
        0.7,
        1.7,
        0,
        ball,
        { color: '#2b2d31', rough: 0.48, grain: 0.3 },
        (x) => 1.08 - 0.3 * smooth(0.9, 1.7, x),
      );
      // A ball of woven steel wire: each wire goes over one and under the next.
      const grid = 0.17;
      model.solid(
        circle(middle, ball),
        around(middle, ball),
        { color: '#a9adb0', metal: 1, rough: 0.34 },
        (x, y) => {
          const share = ((x - middle.x) ** 2 + (y - middle.y) ** 2) / (ball * ball);
          const u = (x + y) / grid / Math.SQRT2;
          const v = (x - y) / grid / Math.SQRT2;
          const over = Math.max(
            Math.abs(Math.sin(Math.PI * u)) ** 0.5,
            Math.abs(Math.sin(Math.PI * v)) ** 0.5,
          );
          return 1.32 * Math.sqrt(Math.max(0, 1 - share)) + 1.3 - 0.13 * (1 - over) * 2;
        },
      );
      model.turned(
        0.5,
        0.82,
        0,
        ball,
        STEEL_STUFF,
        (x) => 1.2 + 0.05 * roundEnd(Math.min(x - 0.5, 0.82 - x), 0.08),
      );
    },
  };
}

function guitarPickup(preset = ''): Look {
  const isDouble = /humbucker/.test(preset);
  const area = isDouble ? box(-1.35, -1.75, 2.6, 3.5) : box(-0.85, -1.85, 1.7, 3.7);
  return {
    extent: box(-1.45, -1.95, 3.55, 3.9),
    height: 1,
    hasLegs: true,
    build(model) {
      for (const y of [-1, 1]) leg(model, [0.7, y, 0.3], { x: 2, y });
      model.slab(
        rounded(area, isDouble ? 0.2 : 0.82),
        area,
        isDouble
          ? { color: '#d9dad8', metal: 1, rough: 0.16 }
          : { color: '#ded6bf', rough: 0.3, grain: 0.05 },
        { top: 0.95, edge: 0.16, crown: 0.02 },
      );
      for (let index = 0; index < 6; index += 1) {
        const at = { x: isDouble ? -0.6 : 0, y: -1.2 + index * 0.48 };
        model.disc(at, 0.18, { color: '#3b3c3e', rough: 0.8 }, { top: 0.88, edge: 0.02 });
        model.disc(at, 0.155, STEEL_STUFF, { top: 1, edge: 0.04 });
        if (isDouble)
          model.line(
            new Path2D(`M${at.x - 0.1} ${at.y - 0.05}L${at.x + 0.1} ${at.y + 0.05}`),
            '#26282b',
            0.045,
          );
      }
    },
  };
}

function tube(definition: PartDefinition, preset: string, isPower: boolean): Look {
  const half = isPower ? 1.28 : 1.06;
  const top = -1.72;
  const radius = (y: number) => {
    // A drawn-off tip, a round shoulder and straight glass below it.
    const tip = 0.16 * Math.sqrt(Math.max(0, Math.min(1, (y - top) / 0.12)));
    return Math.max(tip, half * roundEnd(y - top - 0.12, 0.85));
  };
  return {
    extent: box(-2.1, -2.1, 4.2, 4.2),
    height: 2 * half,
    hasLegs: true,
    glow: { x: 0, y: 0.55, radius: 1.5, color: '#ff8a35' },
    build(model) {
      for (const { at, leaves } of definition.terminals) {
        const isSide = leaves === 'left' || leaves === 'right';
        leg(model, isSide ? [Math.sign(at.x) * 0.9, 0, 0.5] : [0, Math.sign(at.y) * 1.5, 0.5], at);
      }
      const { pen } = model;
      turnedDown(model, top, 1.1, 0, half, { color: '#2c3336', rough: 0.03 }, radius);
      // Seen through the glass: mica discs, the plates, and the heater at their ends.
      const plates: [number, number][] = isPower
        ? [[0, 0.8]]
        : [
            [-0.42, 0.34],
            [0.42, 0.34],
          ];
      for (const [x, width] of plates) {
        const gray = pen.createLinearGradient(x - width, 0, x + width, 0);
        gray.addColorStop(0, '#3c4144');
        gray.addColorStop(0.35, '#7b8184');
        gray.addColorStop(1, '#353a3d');
        model.ink(rounded(box(x - width, -0.72, 2 * width, 1.38), 0.05), gray);
        model.line(new Path2D(`M${x} -.7V.64`), '#4b5053', 0.05);
        model.ink(rounded(box(x - 0.08, 0.66, 0.16, 0.26), 0.05), '#e8792f');
        model.ink(rounded(box(x - 0.07, -0.94, 0.14, 0.2), 0.05), '#d96a28');
      }
      for (const y of [-0.8, 0.64])
        model.ink(rounded(box(-half * 0.88, y, 1.76 * half, 0.1), 0.04), '#aaa594');
      // The getter leaves a silver mirror inside the top.
      const mirror = pen.createLinearGradient(0, top, 0, -0.85);
      mirror.addColorStop(0, '#c6cbce');
      mirror.addColorStop(0.55, '#7d8488');
      mirror.addColorStop(1, 'rgb(90 100 104 / 0)');
      model.ink(rounded(box(-half, -2, 2 * half, 1.15), 0), mirror);
      const foot = isPower ? 1.72 : 1.5;
      turnedDown(
        model,
        1,
        foot,
        0,
        half,
        isPower ? { color: '#3d2a20', rough: 0.35 } : { color: '#d3cdbd', rough: 0.4 },
        (y) => half * (0.94 + 0.06 * roundEnd(Math.min(y - 1, foot - y), 0.08)),
      );
      model.print(preset, { x: 0, y: (1 + foot) / 2 }, 0.34, isPower ? '#dccaa8' : '#33353a', 1.7);
    },
  };
}

const SIGNAL_BOARD = '#3a2a5c';

/** The small board that switches and clocks for digital inputs are built on. */
function signalBoard(
  definition: PartDefinition,
  height: number,
  build: (model: Model) => void,
): Look {
  const area = box(-2.2, -1.8, 4.4, 3.6);
  return {
    extent: box(-2.3, -1.9, 5.4, 5),
    height,
    hasLegs: true,
    build(model) {
      for (const { id, at } of definition.terminals) {
        leg(model, id === 'out' ? [1.9, 0, 0.26] : [0, 1.5, 0.26], at);
      }
      model.slab(
        rounded(area, 0.16),
        area,
        { color: SIGNAL_BOARD, rough: 0.34, grain: 0.12 },
        { top: 0.22, edge: 0.03 },
      );
      for (const pad of [
        { x: 1.88, y: 0 },
        { x: 0, y: 1.48 },
      ]) {
        model.ink(circle(pad, 0.27), BRASS.color, BRASS);
        model.dome(pad, 0.2, { ...TINNED, rough: 0.2 }, 0.22, 0.2);
      }
      build(model);
    },
  };
}

function logicToggle(definition: PartDefinition, params: Params): Look {
  const isHigh = params.level === true;
  return signalBoard(definition, 1.3, (model) => {
    const frame = box(-1.75, -0.85, 3, 1.7);
    model.slab(rounded(frame, 0.12), frame, MOULDED, { top: 0.75, edge: 0.08 });
    const slot = box(-1.55, -0.65, 2.6, 1.3);
    model.slab(
      rounded(slot, 0.08),
      slot,
      { color: '#101113', rough: 0.9 },
      { top: 0.55, edge: 0.02 },
    );
    const cap = box(isHigh ? -0.2 : -1.5, -0.6, 1.2, 1.2);
    model.slab(
      rounded(cap, 0.1),
      cap,
      { color: isHigh ? '#e9a53a' : '#c9cdd0', rough: 0.35 },
      { top: 1.3, edge: 0.12, crown: -0.06 },
    );
    model.print(
      isHigh ? '1' : '0',
      { x: cap.x + 0.6, y: 0.02 },
      0.85,
      isHigh ? '#3a2208' : '#2b3034',
    );
    model.print('0', { x: -1.5, y: 1.32 }, 0.5, PRINT);
    model.print('1', { x: 1, y: 1.32 }, 0.5, PRINT);
  });
}

function logicClock(definition: PartDefinition, params: Params): Look {
  const isRunning = params.running === true;
  return signalBoard(definition, 0.95, (model) => {
    model.line(new Path2D('M-1.75 -.75V-1.4H-1.05V-.75H-.35V-1.4H.35V-.75'), PRINT, 0.09);
    model.disc(
      { x: 1.45, y: -1.05 },
      0.36,
      { color: '#1d5a30', rough: 0.15 },
      { top: 0.5, edge: 0.12 },
    );
    for (const x of [-1.05, 1.05]) {
      const middle = { x, y: 0.55 };
      const base = box(x - 0.8, -0.25, 1.6, 1.6);
      model.slab(rounded(base, 0.1), base, MOULDED, { top: 0.5, edge: 0.05 });
      const isDown = x < 0 && isRunning;
      model.disc(
        middle,
        0.58,
        { color: x < 0 ? (isRunning ? '#3f9d56' : '#d9dcde') : '#d9dcde', rough: 0.3 },
        { top: isDown ? 0.68 : 0.95, edge: 0.1, crown: -0.02 },
      );
    }
    const ink = '#1c2124';
    if (isRunning) {
      model.line(new Path2D('M-1.22 .33V.77M-.88 .33V.77'), '#f4fff6', 0.14);
    } else {
      model.ink(new Path2D('M-1.23 .27L-.77 .55L-1.23 .83Z'), ink);
    }
    model.line(new Path2D('M.72 .75H.92V.35H1.18V.75H1.38'), ink, 0.09);
  });
}

const DIP_RED: Stuff = { color: '#b3261f', rough: 0.42, grain: 0.3 };

/** One slider in its slot. To the right is on. */
function slider(model: Model, slot: Extent, isOn: boolean, top: number): void {
  model.slab(
    rounded(slot, 0.05),
    slot,
    { color: '#3a0d0b', rough: 0.9 },
    { top: top - 0.2, edge: 0.02 },
  );
  const cap = box(
    slot.x + (isOn ? slot.width / 2 : 0.04),
    slot.y + 0.05,
    slot.width / 2 - 0.04,
    slot.height - 0.1,
  );
  model.slab(
    rounded(cap, 0.04),
    cap,
    { color: '#eceae2', rough: 0.4 },
    { top: top + 0.2, edge: 0.06 },
  );
}

/** The legs that come out at both sides of a case that is laid out for easy wiring. */
function sideLegs(model: Model, definition: PartDefinition, from: number): void {
  for (const { at, leaves } of definition.terminals) {
    if (leaves === 'left' || leaves === 'right') {
      leg(model, [Math.sign(at.x) * from, at.y, 0.3], at);
    } else {
      leg(model, [at.x, Math.sign(at.y) * (Math.abs(at.y) - 1.3), 0.3], at);
    }
  }
}

function dipSwitch(definition: PartDefinition, params: Params, count: number): Look {
  const area = box(-2, -count + 0.1, 4, 2 * count - 0.2);
  return {
    extent: box(-3.1, -count, 6.2, 2 * count),
    height: 1.2,
    hasLegs: true,
    build(model) {
      sideLegs(model, definition, 1.9);
      model.slab(rounded(area, 0.1), area, DIP_RED, { top: 1, edge: 0.08 });
      for (let row = 0; row < count; row += 1) {
        const y = 2 * row - count + 1;
        slider(model, box(-0.95, y - 0.42, 1.9, 0.84), params[`on${row + 1}`] === true, 1);
        model.print(`${row + 1}`, { x: -1.45, y }, 0.55, '#f3e6e2');
      }
      model.print('ON', { x: 1.45, y: -count + 0.62 }, 0.4, '#f3e6e2');
    },
  };
}

/** The window of an LED that is off: milky plastic with a hint of its color. */
const windowInk = (color: string): string => dim(mixed(color, '#b9b9b4', 0.72), 0.62);

function mixed(a: string, b: string, share: number): string {
  const at = (color: string, index: number) =>
    Number.parseInt(color.slice(1 + 2 * index, 3 + 2 * index), 16);
  const channel = (index: number) =>
    Math.round(at(a, index) * (1 - share) + at(b, index) * share)
      .toString(16)
      .padStart(2, '0');
  return `#${channel(0)}${channel(1)}${channel(2)}`;
}

/** A black face with windows, for LED bars and digits. */
function litFace(model: Model, area: Extent, lights: readonly Light[], top: number): void {
  model.slab(
    rounded(area, 0.08),
    area,
    { color: '#dcdcd6', rough: 0.5, grain: 0.15 },
    { top: top - 0.06, edge: 0.06 },
  );
  const face = box(area.x + 0.1, area.y + 0.1, area.width - 0.2, area.height - 0.2);
  model.slab(rounded(face, 0.05), face, { color: '#17181a', rough: 0.32 }, { top, edge: 0.03 });
  for (const { d, color } of lights) {
    if (d) model.ink(new Path2D(d), windowInk(color), { rough: 0.45 });
  }
}

function ledBar(definition: PartDefinition, lights: readonly Light[]): Look {
  return {
    extent: box(-3.1, -10, 6.2, 20),
    height: 1.1,
    hasLegs: true,
    build(model) {
      sideLegs(model, definition, 1.9);
      litFace(model, box(-2, -9.9, 4, 19.8), lights, 1.1);
    },
  };
}

function digitDisplay(definition: PartDefinition, lights: readonly Light[]): Look {
  return {
    extent: box(-4.1, -5.1, 8.2, 10.2),
    height: 1.4,
    hasLegs: true,
    build(model) {
      sideLegs(model, definition, 2.9);
      litFace(model, box(-3, -3.8, 6, 7.6), lights, 1.4);
      for (const { id, at } of definition.terminals) {
        if (at.x !== 0) model.print(id, { x: Math.sign(at.x) * 2.5, y: at.y }, 0.42, '#8d9194');
      }
    },
  };
}

/** What is printed on chips that come in one kind only. Logic chips are types of their own. */
const CHIP_NAMES: Record<string, string> = { 'timer-555': 'NE555', lm386: 'LM386' };

/** How a part looks while it is plugged into a breadboard, standing on its real pins. */
export function packageLook(
  definition: PartDefinition,
  real: PackageDefinition,
  params: Params,
  preset = '',
): Look | undefined {
  const { outline, terminals, legs = Object.values(terminals), symbol } = real;
  const { x, y, width, height } = symbol.bounds;
  const extent = box(x - 0.1, y - 0.1, width + 0.2, height + 0.2);
  switch (outline) {
    case 'DIP':
      return {
        extent,
        height: 1.05,
        build(model) {
          dualInLineChip(model, legs, 1, false, 0);
          const name = preset || CHIP_NAMES[definition.type] || definition.type;
          if (width < 3) {
            // Only four legs, so the name takes two lines.
            const [, letters = name, digits = ''] = /^([A-Z]+)(\d.*)$/.exec(name) ?? [];
            const middle = x + width / 2 + 0.1;
            model.print(letters, { x: middle, y: 0.2 }, 0.42, '#d3d6da', width - 0.6);
            model.print(digits, { x: middle, y: 0.72 }, 0.42, '#d3d6da', width - 0.6);
            return;
          }
          model.print(name, { x: x + width / 2 + 0.15, y: 0.5 }, 0.55, '#d3d6da', width - 1.2);
        },
      };
    case 'DIP-switch':
      return dipSwitchPackage(real, params);
    case 'tactile':
      return tactilePackage(params.pressed === true);
    case 'LED-bar':
      return {
        extent,
        height: 1.1,
        build(model) {
          // It covers its legs.
          litFace(model, box(x, y, width, height), symbol.lights ?? [], 1.1);
        },
      };
    case 'digit':
      return {
        extent,
        height: 2,
        build(model) {
          litFace(model, box(x, y, width, height), symbol.lights ?? [], 2);
        },
      };
    case 'TO-92':
      return {
        extent,
        height: 1.8,
        build(model) {
          const body = new Path2D('M-1.22 .5H1.22Q1.36 -.85 0 -.85Q-1.36 -.85 -1.22 .5Z');
          model.slab(body, box(-1.3, -0.85, 2.6, 1.35), MOULDED, { top: 1.8, edge: 0.07 });
          model.print(preset, { x: 0, y: -0.08 }, 0.4, '#d3d6da', 1.9);
          if (definition.isUnlisted) {
            for (const [index, { id }] of definition.terminals.entries()) {
              model.print(id, { x: index - 1, y: 0.18 }, 0.5, '#b9bdc2');
            }
          }
        },
      };
    case 'TO-220':
      return {
        extent,
        height: 2.4,
        build(model) {
          const body = box(-1.95, -0.85, 3.9, 1.4);
          model.slab(rounded(body, 0.06), body, MOULDED, { top: 1.7, edge: 0.08 });
          const tab = box(-1.95, -1.15, 3.9, 0.42);
          model.slab(
            rounded(tab, 0.04),
            tab,
            { color: '#c9cccd', metal: 1, rough: 0.34, grain: 0.12 },
            { top: 2.4, edge: 0.04 },
          );
          model.print(preset, { x: 0, y: -0.08 }, 0.56, '#d3d6da', 3);
        },
      };
    case 'slide-switch':
      return {
        extent,
        height: 1.4,
        build(model) {
          const area = box(-1.55, -0.75, 3.1, 1.5);
          model.slab(
            rounded(area, 0.06),
            area,
            { color: '#c3c6c7', metal: 1, rough: 0.36, grain: 0.15 },
            { top: 0.9, edge: 0.07 },
          );
          const slot = box(-1.02, -0.36, 2.04, 0.72);
          model.slab(
            rounded(slot, 0.04),
            slot,
            { color: '#101113', rough: 0.9 },
            { top: 0.6, edge: 0.02 },
          );
          const cap = box(params.position === true ? 0.1 : -0.94, -0.3, 0.84, 0.6);
          model.slab(rounded(cap, 0.05), cap, MOULDED, { top: 1.4, edge: 0.07 });
          for (const at of [-0.16, 0, 0.16]) {
            const line = cap.x + cap.width / 2 + at;
            model.line(new Path2D(`M${line} -.22V.22`), '#0c0d0f', 0.05);
          }
        },
      };
    default:
      return undefined;
  }
}

const lightsOf = (definition: PartDefinition, params: Params, preset?: string): readonly Light[] =>
  (definition.symbolFor?.(params, preset) ?? definition.symbol).lights ?? [];

/**
 * How a part looks, or undefined for things that do not exist as objects, such as ground. Those keep
 * their symbol.
 */
export function lookOf(
  definition: PartDefinition,
  params: Params,
  preset?: string,
): Look | undefined {
  switch (definition.type) {
    case 'resistor':
      return resistor(params);
    case 'capacitor':
      return capacitor(params);
    case 'electrolytic-capacitor':
      return electrolytic(params);
    case 'inductor':
      return inductor();
    case 'photoresistor':
      return photoresistor();
    case 'crystal':
      return crystal(params);
    case 'transformer':
    case 'transformer-center-tapped':
      return transformer(definition, preset);
    case 'diode':
    case 'zener':
    case 'schottky':
      return diode(preset);
    case 'led':
      return led(lightsOf(definition, params, preset)[0]?.color ?? '#ff3b30', num(params, 'size'));
    case 'npn':
    case 'pnp':
    case 'nmos':
    case 'pmos':
    case 'njfet':
    case 'pjfet':
      return transistor(preset);
    case 'unmarked-transistor-a':
    case 'unmarked-transistor-b':
      return unmarkedTransistor();
    case 'worn-capacitor':
      return wornCapacitor();
    case 'opamp':
      return chipBoard(
        definition,
        { half: 2.35, color: '#1f3f7d', label: preset ?? '', names: OPAMP_NAMES },
        params,
        preset,
      );
    case 'opamp-dual':
    case 'opamp-quad':
      return pinoutBoard(definition, '#1f3f7d', preset ?? '', params, preset);
    case 'lm386':
      return chipBoard(
        definition,
        { half: 3.3, color: '#5b2a5e', label: 'LM386', names: LM386_NAMES },
        params,
        preset,
      );
    case 'timer-555':
      return chipBoard(
        definition,
        { half: 3.3, color: '#8a2a22', label: 'NE555', names: TIMER_NAMES },
        params,
        preset,
      );
    case 'regulator':
    case 'regulator-negative':
      return preset?.startsWith('78L') ? smallRegulator(preset) : regulator(preset);
    case 'shunt-reference':
      return shuntReference(preset);
    case 'comparator':
      return chipBoard(
        definition,
        { half: 2.35, color: '#14524b', label: preset ?? '', names: OPAMP_NAMES },
        params,
        preset,
      );
    case 'comparator-dual':
      return pinoutBoard(definition, '#14524b', preset ?? '', params, preset);
    case 'optocoupler':
      return pinoutBoard(definition, '#3a4650', preset ?? '', params, preset);
    case 'ULN2003':
      return pinoutBoard(definition, '#7a4518', definition.type, params, preset);
    case 'CD4047':
    case 'UC3842':
      return pinoutBoard(definition, '#702036', definition.type, params, preset);
    case 'screw-terminal-2':
    case 'screw-terminal-3':
      return screwTerminal(definition.terminals.map(({ at }) => at.x));
    case 'pin-header-6':
      return pinHeader(definition.terminals.map(({ at }) => at.x));
    case 'trimmer':
      return trimmer(params);
    case 'potentiometer':
      return potentiometer(params);
    case 'switch':
      return toggle(params.closed === true ? 1 : -1);
    case 'changeover-switch':
      return toggle(params.position === true ? 1 : -1, true);
    case 'push-button':
      return pushButton(params.pressed === true);
    case 'logic-toggle':
      return logicToggle(definition, params);
    case 'logic-clock':
      return logicClock(definition, params);
    case 'dip-switch-4':
      return dipSwitch(definition, params, 4);
    case 'dip-switch-8':
      return dipSwitch(definition, params, 8);
    case 'led-bar':
      return ledBar(definition, lightsOf(definition, params, preset));
    case 'seven-segment-cathode':
    case 'seven-segment-anode':
      return digitDisplay(definition, lightsOf(definition, params, preset));
    case 'relay':
      return relay(params);
    case 'fuse':
      return fuse(params);
    case 'lamp':
      return lamp();
    case 'battery':
      return battery(params, preset);
    case 'voltage-source':
      return sourceModule('voltage', text(num(params, 'voltage'), 'V'));
    case 'current-source':
      return sourceModule('current', text(num(params, 'current'), 'A'));
    case 'signal-source':
      return sourceModule('signal', text(num(params, 'frequency'), 'Hz'));
    case 'loudspeaker':
      return /tweeter/.test(preset ?? '') ? tweeter() : loudspeaker();
    case 'electret-microphone':
      return electret();
    case 'dynamic-microphone':
      return dynamicMicrophone();
    case 'guitar-pickup':
      return guitarPickup(preset);
    case 'breadboard':
    case 'breadboard-full':
    case 'breadboard-mini':
      return definition.board && breadboardLook(definition.board, definition.symbol.bounds);
    case 'perfboard-2x8':
    case 'perfboard-3x7':
    case 'perfboard-4x6':
    case 'perfboard-5x7':
      return definition.board && perfboardLook(definition.board, definition.symbol.bounds);
    case 'lcr-t4':
      return testerLook(definition);
    case 'audio-input':
    case 'audio-file':
    case 'audio-output':
      return deviceLook(definition.type, definition.face?.aspect ?? 1);
    case 'triode':
      return tube(definition, preset ?? '12AX7', false);
    case 'pentode':
      return tube(definition, preset ?? 'EL34', true);
    default:
      // Every logic chip has legs in two rows. Single gates only exist as symbols.
      return definition.category === 'logic' && definition.packageFor
        ? pinoutBoard(definition, '#46306b', definition.type, params, preset)
        : undefined;
  }
}
