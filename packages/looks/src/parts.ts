import type { ParamValue, PartDefinition } from '@livebench/catalog';
import { formatQuantity } from '@livebench/ui/quantity';
import { bandsOf } from './bands.ts';
import { around, type Brush, box, circle, type Extent, rounded } from './light.ts';
import type { Bend, Model, Stuff } from './model.ts';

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
  /** Its metal legs reach the terminals, so no conductor is drawn there. */
  hasLegs?: boolean;
  /** A piece that moves with a reading, painted around the origin and drawn on top. */
  moving?: { reading: string; extent: Extent; build(model: Model): void };
  /** Where it glows on its own while it runs, such as a tube's heater. */
  glow?: { x: number; y: number; radius: number; color: string };
}

const STEEL = { color: '#c3c9d0', gloss: 0.95 };
const TIN = { color: '#b9c0c7', gloss: 0.8 };
const COPPER = '#c8733a';
/** Black epoxy, light enough to be seen on a dark bench. */
const EPOXY = { color: '#34383f', gloss: 0.35 };
const PRINT = '#dfe4ea';
const DARK = '#0b0d10';

const text = (value: number, unit: string): string =>
  formatQuantity(value, unit).replace(/[\s\u202f\u00a0]/g, '');
const num = (params: Params, id: string): number => Number(params[id] ?? 0);

const edge = (brush: Brush, path: Path2D, width = 0.045): void =>
  brush.line(path, 'rgb(6 8 10 / 0.85)', width);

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

function led(color: string): Look {
  const middle = { x: 0, y: 0 };
  // The flat side is the cathode.
  const flange = new Path2D();
  flange.arc(0, 0, 0.98, 0.5, 2 * Math.PI - 0.5);
  flange.closePath();
  return {
    extent: box(-2.1, -1, 4.2, 2),
    height: 1.5,
    hasLegs: true,
    build(model) {
      for (const side of [-1, 1]) leg(model, [side * 0.6, 0, 0.2], { x: side * 2, y: 0 });
      model.slab(
        flange,
        around(middle, 0.98),
        { color: dim(color, 0.62), rough: 0.18 },
        { top: 0.42, edge: 0.07 },
      );
      model.dome(middle, 0.8, { color: dim(color, 0.8), rough: 0.05 }, 0.42, 0.95);
      const { pen } = model;
      // The cup and the wire inside, seen through the lens, and the light that the lens gathers.
      const inside = pen.createRadialGradient(0, 0, 0.05, 0, 0, 0.5);
      inside.addColorStop(0, dim(color, 0.95));
      inside.addColorStop(0.45, dim(color, 0.5));
      inside.addColorStop(0.6, dim(color, 0.36));
      inside.addColorStop(1, `${dim(color, 0.6)}00`);
      model.ink(circle(middle, 0.5), inside);
      model.line(new Path2D('M.3 .02L.02 0'), dim(color, 0.25), 0.05);
      const gathered = model.towardsLamp(middle, -0.42);
      const glow = pen.createRadialGradient(
        gathered.x,
        gathered.y,
        0,
        gathered.x,
        gathered.y,
        0.46,
      );
      glow.addColorStop(0, 'rgb(255 220 200 / 0.6)');
      glow.addColorStop(1, 'rgb(255 220 200 / 0)');
      model.ink(circle(middle, 0.8), glow);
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

function transistor(preset = ''): Look {
  if (METAL_CASE.test(preset)) return metalPowerTransistor(preset);
  if (POWER_CASE.test(preset)) return powerTransistor(preset);
  if (CAN_CASE.test(preset)) return canTransistor(preset);
  // A small plastic case lying on its round side, with the flat, printed one up.
  const area = box(-0.72, -1.05, 2.1, 2.1);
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
      const outline = rounded(area, [0.12, 0.2, 0.2, 0.12]);
      model.solid(outline, area, MOULDED, (_, y) => {
        // The round back slopes away at the sides, and the flat face is a little sunk.
        const rest = Math.max(0, Math.abs(y) - 0.74) / 0.31;
        return 0.86 - 0.62 * (1 - Math.sqrt(Math.max(0, 1 - Math.min(1, rest) ** 2)));
      });
      const face = box(-0.6, -0.74, 1.86, 1.48);
      model.slab(
        rounded(face, 0.05),
        face,
        { color: '#2e3034', rough: 0.62, grain: 0.6 },
        { top: 0.88, edge: 0.03 },
      );
      const [, letters = preset, digits = ''] = /^(\w*?[A-Z]+)(\d.*)$/.exec(preset) ?? [];
      model.print(letters, { x: 0.33, y: digits ? -0.27 : 0 }, 0.5, '#c9ccd0', 1.6);
      model.print(digits, { x: 0.33, y: 0.29 }, 0.5, '#c9ccd0', 1.6);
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

/** A band around a body that lies along x. */
function band(brush: Brush, body: Path2D, x: number, width: number, radius: number, color: string) {
  brush.within(body, () => {
    brush.cylinder(rounded(box(x - width / 2, -radius, width, 2 * radius), 0), 'x', 0, radius, {
      color,
      gloss: 0.5,
    });
  });
}

/** From a few watts on, they come as a white block of cement. */
function powerResistor(ohms: number, watts: number): Look {
  const area = box(-1.55, -0.72, 3.1, 1.44);
  const body = rounded(area, 0.08);
  return {
    extent: area,
    height: 0.75,
    paint(brush) {
      edge(brush, body);
      brush.slab(body, area, { color: '#e4e2da', gloss: 0.15 }, 0.13);
      brush.print(
        `${text(watts, 'W')}  ${text(ohms, 'Ω')}`,
        { x: 0, y: -0.16 },
        0.5,
        '#33363b',
        2.6,
      );
      brush.print('CEMENT', { x: 0, y: 0.32 }, 0.26, '#6a6d72');
    },
  };
}

function inductor(): Look {
  const area = box(-1.35, -0.78, 2.7, 1.5);
  return {
    extent: area,
    height: 0.8,
    paint(brush) {
      const core = rounded(box(-1.3, -0.42, 2.6, 0.84), 0.12);
      edge(brush, core);
      brush.cylinder(core, 'x', 0, 0.42, { color: '#4a4d55', gloss: 0.3 });
      const turns = 13;
      const step = 2.06 / turns;
      for (let index = 0; index < turns; index += 1) {
        const x = -1.03 + index * step;
        const turn = new Path2D();
        turn.roundRect(x + 0.012, -0.68, step - 0.02, 1.36, step / 2);
        brush.fill(turn, '#3b1c0a');
        brush.cylinder(turn, 'x', 0, 0.68, { color: COPPER, gloss: 0.95 });
        const shine = new Path2D(`M${x + step * 0.36} -.5V.45`);
        brush.line(shine, 'rgb(255 226 190 / 0.35)', 0.022);
      }
    },
  };
}

function photoresistor(): Look {
  const middle = { x: 0, y: 0 };
  return {
    extent: around(middle, 1),
    height: 0.4,
    paint(brush) {
      const rim = circle(middle, 0.92);
      edge(brush, rim);
      brush.slab(rim, around(middle, 0.92), { color: '#d9cfb8', gloss: 0.4 }, 0.12);
      brush.hollow(circle(middle, 0.76), around(middle, 0.76), '#a33a24', 0.06);
      const track = new Path2D(
        'M-.52 -.42H.4Q.56 -.42 .56 -.28T.4 -.14H-.4Q-.56 -.14 -.56 0T-.4 .14H.4Q.56 .14 .56 .28T.4 .42H-.52',
      );
      brush.line(track, '#f1c08c', 0.09);
      const window = new Path2D();
      window.arc(0, 0, 0.7, Math.PI * 1.08, Math.PI * 1.5);
      brush.line(window, 'rgb(255 255 255 / 0.5)', 0.07);
    },
  };
}

interface DiodeStyle {
  glass: boolean;
  color: string;
  mark: string;
  half: number;
  radius: number;
}

function diode(preset = ''): Look {
  const isGlass = /1N4148|1N34A|BAT85|BZX/.test(preset);
  const style: DiodeStyle = isGlass
    ? { glass: true, color: '#c9612b', mark: '#17181b', half: 0.85, radius: 0.36 }
    : {
        glass: false,
        color: EPOXY.color,
        mark: '#cfd5db',
        half: preset === '1N5404' ? 1.25 : 1,
        radius: preset === '1N5404' ? 0.62 : 0.46,
      };
  const { half, radius } = style;
  const area = box(-half, -radius, 2 * half, 2 * radius);
  const body = rounded(area, isGlass ? radius * 0.7 : 0.1);
  return {
    extent: area,
    height: radius,
    paint(brush) {
      edge(brush, body);
      brush.cylinder(body, 'x', 0, radius, { color: style.color, gloss: isGlass ? 1 : 0.4 });
      band(brush, body, half - (isGlass ? 0.32 : 0.3), isGlass ? 0.24 : 0.26, radius, style.mark);
      if (isGlass) {
        // The chip between its two slugs shows through the glass.
        brush.line(new Path2D('M-.55 0H-.1M.02 0H.32'), 'rgb(60 20 8 / 0.75)', 0.26);
        brush.line(
          new Path2D(`M${-half + 0.3} ${-radius * 0.5}H${half - 0.5}`),
          'rgb(255 255 255 / 0.55)',
          0.05,
        );
      } else if (preset) {
        brush.print(preset, { x: -0.16, y: 0 }, 0.31, PRINT, 1.2);
      }
    },
  };
}

/** A darker version that stays a plain #rrggbb, for shading. */
function dim(color: string, share: number): string {
  const value = Number.parseInt(color.slice(1), 16);
  const part = (shift: number) => Math.round(((value >> shift) & 255) * share) << shift;
  return `#${(part(16) | part(8) | part(0)).toString(16).padStart(6, '0')}`;
}

const POWER_CASE = /BD139|BD140|TIP|IRF|IRL/;
const METAL_CASE = /2N3055|MJ2955/;
const CAN_CASE = /AC128|2N2222|2N2907/;

function canTransistor(preset: string): Look {
  const middle = { x: 0.25, y: 0 };
  return {
    extent: around(middle, 1.45),
    height: 1,
    paint(brush) {
      const flange = circle(middle, 1.28);
      const tab = new Path2D('M-.55 1.05L-.9 1.4L-.68 1.6L-.3 1.22Z');
      brush.fill(tab, '#9aa1a9');
      edge(brush, tab);
      edge(brush, flange);
      brush.slab(flange, around(middle, 1.28), STEEL, 0.1);
      brush.dome(middle, 1.02, { color: '#b9bfc6', gloss: 0.8 }, 0.6);
      brush.slab(
        circle(middle, 0.84),
        around(middle, 0.84),
        { color: '#aab1b9', gloss: 0.6 },
        0.05,
      );
      brush.print(preset, middle, 0.36, '#2b2f35', 1.5);
    },
  };
}

function metalPowerTransistor(preset: string): Look {
  return {
    extent: box(-1.95, -1.6, 4.4, 3.2),
    height: 0.9,
    paint(brush) {
      const area = box(-1.75, -1.5, 4, 3);
      const plate = new Path2D(
        'M-1.7 0Q-1.7 -.4 -1.3 -.7L-.2 -1.45Q.25 -1.62 .7 -1.45L1.8 -.7Q2.2 -.4 2.2 0Q2.2 .4 1.8 .7L.7 1.45Q.25 1.62 -.2 1.45L-1.3 .7Q-1.7 .4 -1.7 0Z',
      );
      edge(brush, plate);
      brush.slab(plate, area, { color: '#a9b0b8', gloss: 0.8 }, 0.12);
      for (const x of [-1.22, 1.72]) {
        const hole = { x, y: 0 };
        brush.hollow(circle(hole, 0.2), around(hole, 0.2), '#1a1d21', 0.05);
      }
      const middle = { x: 0.25, y: 0 };
      brush.fill(circle({ x: 0.33, y: 0.1 }, 1.1), 'rgb(0 0 0 / 0.35)');
      brush.dome(middle, 1.04, { color: '#c0c6cd', gloss: 0.9 }, 0.6);
      brush.slab(
        circle(middle, 0.86),
        around(middle, 0.86),
        { color: '#b3bac2', gloss: 0.7 },
        0.05,
      );
      brush.print(preset, middle, 0.38, '#2b2f35', 1.5);
    },
  };
}

/** A plastic block on a metal tab with a hole for the heat sink. */
function tabbed(brush: Brush, label: string, x: number, legend?: [string, string]): void {
  const tab = box(x - 1.3, -1.9, 2.6, 1.5);
  const path = rounded(tab, [0.2, 0.2, 0, 0]);
  edge(brush, path);
  brush.slab(path, tab, TIN, 0.09);
  const hole = { x, y: -1.38 };
  brush.hollow(circle(hole, 0.27), around(hole, 0.27), '#15181c', 0.06);
  const area = box(x - 1.3, -0.85, 2.6, 2.25);
  const body = rounded(area, 0.08);
  edge(brush, body);
  brush.slab(body, area, EPOXY, 0.16);
  brush.print(label, { x, y: 0.02 }, 0.52, PRINT, 2.2);
  if (legend) {
    brush.print(legend[0], { x: x - 0.75, y: 0.75 }, 0.36, '#9aa3ae');
    brush.print(legend[1], { x: x + 0.72, y: 0.75 }, 0.36, '#9aa3ae');
  }
}

const powerTransistor = (preset: string): Look => ({
  extent: box(-1.15, -1.95, 2.8, 3.4),
  height: 0.75,
  paint: (brush) => tabbed(brush, preset, 0.25),
});

const regulator = (preset = ''): Look => ({
  extent: box(-2.05, -1.95, 4.1, 3.4),
  height: 0.75,
  paint(brush) {
    for (const x of [-2, 1.2]) {
      const leg = box(x, -0.14, 0.8, 0.28);
      const path = rounded(leg, 0.04);
      edge(brush, path);
      brush.slab(path, leg, TIN, 0.07);
    }
    tabbed(brush, preset || 'REG', 0, ['in', 'out']);
  },
});

/** A black chip whose pins come out where the drawing of its circuit needs them. */
function chip(
  definition: PartDefinition,
  half: { x: number; y: number },
  label: string,
  ink: (brush: Brush) => void,
): Look {
  const { bounds } = definition.symbol;
  const area = box(-half.x, -half.y, 2 * half.x, 2 * half.y);
  const body = rounded(area, 0.12);
  return {
    extent: bounds,
    height: 0.6,
    paint(brush) {
      for (const { at, leaves } of definition.terminals) {
        const isSide = leaves === 'left' || leaves === 'right';
        const sign = leaves === 'left' || leaves === 'up' ? -1 : 1;
        const start = isSide ? half.x : half.y;
        const pin = isSide
          ? box(sign > 0 ? start - 0.1 : -start - 0.42, at.y - 0.22, 0.52, 0.44)
          : box(at.x - 0.22, sign > 0 ? start - 0.1 : -start - 0.42, 0.44, 0.52);
        const path = rounded(pin, 0.06);
        edge(brush, path);
        brush.slab(path, pin, TIN, 0.08);
      }
      edge(brush, body);
      brush.slab(body, area, EPOXY, 0.18);
      const dimple = { x: -half.x + 0.5, y: -half.y + 0.5 };
      brush.hollow(circle(dimple, 0.17), around(dimple, 0.17), '#25282d', 0.05);
      brush.print(label, { x: 0.12, y: -half.y + 0.52 }, 0.5, PRINT, 2 * half.x - 1.6);
      ink(brush);
    },
  };
}

function amplifierChip(definition: PartDefinition, preset: string, half: number): Look {
  return chip(definition, { x: half, y: half }, preset, (brush) => {
    const line = 'rgb(223 228 234 / 0.55)';
    const s = half / 2.3;
    brush.line(
      new Path2D(`M${-1.35 * s} ${-1 * s}L${1.45 * s} ${0.35 * s}L${-1.35 * s} ${1.7 * s}Z`),
      line,
      0.07,
    );
    for (const { id, at } of definition.terminals) {
      if (id !== 'in+' && id !== 'in-') continue;
      brush.print(id === 'in+' ? '+' : '−', { x: -half + 0.42, y: at.y }, 0.62, PRINT);
    }
  });
}

const PIN_NAMES: Record<string, string> = {
  gnd: 'gnd',
  trigger: 'trg',
  out: 'out',
  reset: 'rst',
  control: 'ctl',
  threshold: 'thr',
  discharge: 'dis',
  vcc: 'v+',
};

function timerChip(definition: PartDefinition): Look {
  return chip(definition, { x: 3, y: 3 }, '', (brush) => {
    brush.print('NE555', { x: 0, y: -0.12 }, 0.95, PRINT);
    brush.print('TIMER', { x: 0, y: 0.62 }, 0.36, '#9aa3ae');
    for (const { id, at, leaves } of definition.terminals) {
      const isSide = leaves === 'left' || leaves === 'right';
      const place = isSide
        ? { x: Math.sign(at.x) * 2.45, y: at.y }
        : { x: at.x, y: Math.sign(at.y) * 2.5 };
      brush.print(PIN_NAMES[id] ?? id, place, 0.4, '#aeb6c0');
    }
  });
}

/** A cap with a pointer that turns through 300 degrees, seen from above. */
function knob(brush: Brush, at: { x: number; y: number }, radius: number, turn: number): void {
  const skirt = new Path2D();
  const flutes = 22;
  for (let index = 0; index < flutes * 2; index += 1) {
    const angle = (index * Math.PI) / flutes;
    const reach = radius * (index % 2 === 0 ? 1 : 0.94);
    skirt.lineTo(at.x + reach * Math.cos(angle), at.y + reach * Math.sin(angle));
  }
  skirt.closePath();
  brush.fill(circle({ x: at.x + 0.07, y: at.y + 0.13 }, radius * 1.04), 'rgb(0 0 0 / 0.45)');
  edge(brush, skirt);
  brush.slab(skirt, around(at, radius), { color: '#2b2f36', gloss: 0.6 }, radius * 0.16);
  const cap = circle(at, radius * 0.7);
  brush.slab(cap, around(at, radius * 0.7), { color: '#c4cad1', gloss: 0.9 }, radius * 0.07);
  const angle = ((-240 + 300 * turn) * Math.PI) / 180;
  const pointer = new Path2D();
  pointer.moveTo(at.x + 0.25 * radius * Math.cos(angle), at.y + 0.25 * radius * Math.sin(angle));
  pointer.lineTo(at.x + 0.93 * radius * Math.cos(angle), at.y + 0.93 * radius * Math.sin(angle));
  brush.line(pointer, '#101215', radius * 0.17);
  brush.line(pointer, '#ff8a2a', radius * 0.1);
}

function potentiometer(params: Params): Look {
  const area = box(-1.5, -1.62, 3, 2.55);
  const middle = { x: 0, y: -0.36 };
  return {
    extent: area,
    height: 0.9,
    paint(brush) {
      const body = rounded(area, 0.2);
      edge(brush, body);
      brush.slab(body, area, { color: '#3c6f86', gloss: 0.5 }, 0.13);
      for (let index = 0; index <= 10; index += 1) {
        const angle = ((-240 + 30 * index) * Math.PI) / 180;
        const mark = new Path2D();
        mark.moveTo(middle.x + 1.02 * Math.cos(angle), middle.y + 1.02 * Math.sin(angle));
        mark.lineTo(middle.x + 1.14 * Math.cos(angle), middle.y + 1.14 * Math.sin(angle));
        brush.line(mark, PRINT, 0.05);
      }
      knob(brush, middle, 0.92, num(params, 'position'));
    },
  };
}

function pushButton(isDown: boolean): Look {
  const area = box(-1.2, -0.95, 2.4, 1.9);
  const middle = { x: 0, y: 0 };
  return {
    extent: area,
    height: 0.7,
    paint(brush) {
      const plate = rounded(area, 0.14);
      edge(brush, plate);
      brush.slab(plate, area, { color: '#3a3f47', gloss: 0.4 }, 0.12);
      for (const x of [-0.98, 0.98]) {
        for (const y of [-0.72, 0.72]) brush.dome({ x, y }, 0.1, TIN);
      }
      brush.hollow(circle(middle, 0.78), around(middle, 0.78), '#15171a', 0.08);
      const reach = isDown ? 0.62 : 0.68;
      if (!isDown) brush.fill(circle({ x: 0.08, y: 0.14 }, 0.68), 'rgb(0 0 0 / 0.55)');
      brush.slab(
        circle(middle, reach),
        around(middle, reach),
        { color: isDown ? '#a3211f' : '#d8322c', gloss: 0.8 },
        isDown ? 0.05 : 0.14,
      );
    },
  };
}

function relay(params: Params): Look {
  const area = box(-2.45, -2.7, 4.9, 5.4);
  return {
    extent: area,
    height: 1.3,
    paint(brush) {
      const body = rounded(area, 0.22);
      edge(brush, body);
      brush.slab(body, area, { color: '#2467b5', gloss: 0.7 }, 0.24);
      brush.print('RELAY', { x: 0, y: -1.55 }, 0.72, '#eaf2fc');
      brush.print(
        `${text(num(params, 'coil_voltage'), 'V')} DC`,
        { x: 0, y: -0.7 },
        0.56,
        '#eaf2fc',
      );
      const ink = 'rgb(234 242 252 / 0.75)';
      brush.line(
        new Path2D('M-1.7 .5H-.8V1.7H-1.7ZM-1.7 .8L-.8 1.4M.2 .6H.9M.2 1.6H.9M1.7 1.1H1.3L.8 .72'),
        ink,
        0.08,
      );
      brush.print('nc', { x: 1.9, y: -1.95 }, 0.42, ink);
      brush.print('no', { x: 1.9, y: 2 }, 0.42, ink);
    },
  };
}

function fuse(params: Params): Look {
  const area = box(-1.4, -0.42, 2.8, 0.84);
  const body = rounded(area, 0.1);
  return {
    extent: area,
    height: 0.42,
    paint(brush) {
      edge(brush, body);
      brush.cylinder(body, 'x', 0, 0.42, { color: '#6d8590', gloss: 1 });
      brush.line(new Path2D('M-.9 .04Q-.4 -.1 0 .05T.9 -.02'), '#f1f4f7', 0.045);
      brush.line(new Path2D('M-.8 -.2H.8'), 'rgb(255 255 255 / 0.6)', 0.06);
      for (const x of [-1.4, 0.88]) {
        const cap = rounded(box(x, -0.42, 0.52, 0.84), 0.08);
        edge(brush, cap);
        brush.cylinder(cap, 'x', 0, 0.42, STEEL);
      }
      brush.print(text(num(params, 'rating'), 'A'), { x: 0, y: 0.17 }, 0.3, '#13212a');
    },
  };
}

function lamp(): Look {
  const middle = { x: 0, y: 0 };
  return {
    extent: around(middle, 0.98),
    height: 1,
    paint(brush) {
      const base = circle(middle, 0.95);
      edge(brush, base);
      brush.slab(base, around(middle, 0.95), { color: '#b08d43', gloss: 0.9 }, 0.13);
      brush.dome(middle, 0.78, { color: '#8a8577', gloss: 1 }, 0.95);
      brush.line(
        new Path2D('M-.4 .2L-.22 -.1L-.1 .1L.02 -.12L.14 .1L.26 -.1L.4 .2'),
        '#ffb45a',
        0.06,
      );
      const spot = brush.towardsLamp(middle, 0.42);
      brush.fill(circle(spot, 0.12), 'rgb(255 255 255 / 0.8)');
    },
  };
}

function transformer(preset = ''): Look {
  const area = box(-1.62, -2.35, 3.24, 4.7);
  return {
    extent: area,
    height: 1.3,
    paint(brush) {
      const core = rounded(area, 0.1);
      edge(brush, core);
      brush.slab(core, area, { color: '#59616b', gloss: 0.5 }, 0.14);
      brush.within(core, () => {
        for (let y = -2.25; y < 2.3; y += 0.13) {
          brush.line(new Path2D(`M-1.62 ${y}H1.62`), 'rgb(0 0 0 / 0.28)', 0.035);
        }
      });
      const coil = box(-1.32, -1.55, 2.64, 3.1);
      const winding = rounded(coil, 0.3);
      edge(brush, winding);
      brush.cylinder(winding, 'y', 0, 1.32, { color: '#e0a92c', gloss: 0.45 });
      brush.within(winding, () => {
        for (const y of [-1.2, 1.2]) {
          brush.cylinder(rounded(box(-1.32, y - 0.24, 2.64, 0.48), 0), 'y', 0, 1.32, {
            color: COPPER,
            gloss: 0.8,
          });
          for (let line = -0.2; line < 0.24; line += 0.08) {
            brush.line(new Path2D(`M-1.32 ${y + line}H1.32`), 'rgb(60 24 6 / 0.45)', 0.025);
          }
        }
      });
      const watts = /(\d+) (VA|W)/.exec(preset);
      brush.print(watts ? `${watts[1]} ${watts[2]}` : 'T', { x: 0, y: 0 }, 0.6, '#3a2803');
      for (const x of [-1.62, 1.38]) {
        for (const y of [-2.12, 1.88]) {
          const lug = box(x, y, 0.24, 0.24);
          brush.slab(rounded(lug, 0.04), lug, TIN, 0.05);
        }
      }
    },
  };
}

function electret(): Look {
  const middle = { x: 0, y: 0 };
  return {
    extent: around(middle, 1.3),
    height: 0.8,
    paint(brush) {
      const can = circle(middle, 1.24);
      edge(brush, can);
      brush.slab(can, around(middle, 1.24), STEEL, 0.15);
      brush.hollow(circle(middle, 0.94), around(middle, 0.94), '#1d2024', 0.1);
      brush.within(circle(middle, 0.92), () => {
        // Felt.
        for (let index = 0; index < 220; index += 1) {
          const angle = index * 2.39996;
          const radius = 0.92 * Math.sqrt(index / 220);
          const at = { x: radius * Math.cos(angle), y: radius * Math.sin(angle) };
          brush.fill(circle(at, 0.028), index % 3 === 0 ? '#3a3f46' : '#0f1114');
        }
      });
    },
  };
}

function dynamicMicrophone(): Look {
  const middle = { x: -0.3, y: 0 };
  return {
    extent: box(-1.75, -1.5, 3.5, 3),
    height: 1.2,
    paint(brush) {
      const collar = rounded(box(0.75, -1.05, 0.95, 2.1), [0.1, 0.4, 0.4, 0.1]);
      edge(brush, collar);
      brush.cylinder(collar, 'x', 0, 1.05, { color: '#3d434b', gloss: 0.5 });
      const ball = circle(middle, 1.38);
      edge(brush, ball);
      brush.dome(middle, 1.38, { color: '#8d959e', gloss: 0.7 });
      brush.within(ball, () => {
        for (let offset = -3; offset <= 3; offset += 0.2) {
          brush.line(new Path2D(`M${offset - 2} -2L${offset + 2} 2`), 'rgb(8 10 12 / 0.6)', 0.07);
          brush.line(new Path2D(`M${offset + 2} -2L${offset - 2} 2`), 'rgb(8 10 12 / 0.6)', 0.07);
        }
        const rim = brush.pen.createRadialGradient(-0.45, -0.2, 0.7, -0.3, 0, 1.4);
        rim.addColorStop(0, 'rgb(0 0 0 / 0)');
        rim.addColorStop(1, 'rgb(0 0 0 / 0.6)');
        brush.fill(ball, rim);
      });
      const ring = rounded(box(0.62, -1.16, 0.24, 2.32), 0.08);
      edge(brush, ring);
      brush.cylinder(ring, 'x', 0, 1.16, STEEL);
    },
  };
}

function guitarPickup(preset = ''): Look {
  const isDouble = /humbucker/.test(preset);
  const area = isDouble ? box(-1.35, -1.75, 2.6, 3.5) : box(-0.95, -1.85, 1.9, 3.7);
  return {
    extent: area,
    height: 0.8,
    paint(brush) {
      const body = rounded(area, isDouble ? 0.24 : 0.9);
      edge(brush, body);
      const surface = isDouble
        ? { color: '#c3b483', gloss: 0.95 }
        : { color: '#ece6d4', gloss: 0.6 };
      brush.slab(body, area, surface, 0.18);
      for (const x of isDouble ? [-0.62] : [0]) {
        for (let index = 0; index < 6; index += 1) {
          const at = { x, y: -1.2 + index * 0.48 };
          brush.hollow(circle(at, 0.18), around(at, 0.18), '#5c5f64', 0.04);
          brush.dome(at, 0.15, STEEL, 0.5);
          if (isDouble) brush.line(new Path2D(`M${x - 0.1} ${at.y}H${x + 0.1}`), '#30343a', 0.04);
        }
      }
    },
  };
}

function tube(preset: string, isPower: boolean): Look {
  const half = isPower ? 1.3 : 1.08;
  const glass = new Path2D(
    `M${-half} 1.05V-.95Q${-half} -1.62 -.38 -1.74Q0 -1.98 .38 -1.74Q${half} -1.62 ${half} -.95V1.05Z`,
  );
  return {
    extent: box(-1.45, -1.98, 2.9, 3.9),
    height: 1.4,
    glow: { x: 0, y: 0.55, radius: 1.9, color: '#ff8a35' },
    paint(brush) {
      const { pen } = brush;
      edge(brush, glass);
      pen.globalAlpha = 0.94;
      brush.cylinder(glass, 'y', 0, half, { color: '#3b444c', gloss: 0.6 });
      pen.globalAlpha = 1;
      brush.within(glass, () => {
        // Seen through the glass: mica discs, the plate, and the heater at its ends.
        for (const y of [-0.92, 0.72]) {
          const mica = rounded(box(-half * 0.86, y, 1.72 * half, 0.1), 0.04);
          brush.fill(mica, '#b9b4a6');
        }
        const plates = isPower
          ? [[0, 0.86]]
          : [
              [-0.45, 0.36],
              [0.45, 0.36],
            ];
        for (const [x = 0, w = 0] of plates) {
          const plate = rounded(box(x - w, -0.78, 2 * w, 1.46), 0.06);
          edge(brush, plate, 0.03);
          brush.cylinder(plate, 'y', x, w, { color: '#767d86', gloss: 0.35 });
          brush.line(new Path2D(`M${x} -.74V.64`), 'rgb(0 0 0 / 0.4)', 0.05);
          const heater = rounded(box(x - 0.09, 0.66, 0.18, 0.3), 0.06);
          brush.fill(heater, '#ff9a45');
          brush.fill(rounded(box(x - 0.07, -0.98, 0.14, 0.2), 0.05), '#ff8a35');
        }
        // The getter's silver mirror at the top.
        const mirror = pen.createLinearGradient(0, -1.98, 0, -0.95);
        mirror.addColorStop(0, 'rgb(214 222 230 / 0.95)');
        mirror.addColorStop(0.5, 'rgb(120 130 140 / 0.75)');
        mirror.addColorStop(1, 'rgb(90 100 110 / 0)');
        brush.fill(rounded(box(-half, -2, 2 * half, 1.05), 0), mirror);
        const shine = brush.towardsLamp({ x: 0, y: 0 }, 1);
        const side = shine.x < 0 ? -1 : 1;
        brush.line(new Path2D(`M${side * half * 0.74} -1.05V.8`), 'rgb(255 255 255 / 0.42)', 0.1);
        brush.line(new Path2D(`M${-side * half * 0.86} -.8V.7`), 'rgb(255 255 255 / 0.12)', 0.06);
      });
      const base = box(-half * 0.98, 0.98, 1.96 * half, isPower ? 0.78 : 0.5);
      const socket = rounded(base, 0.1);
      edge(brush, socket);
      brush.cylinder(
        socket,
        'y',
        0,
        half,
        isPower ? { color: '#4a2f22', gloss: 0.6 } : { color: '#d8d3c6', gloss: 0.4 },
      );
      brush.print(
        preset,
        { x: 0, y: base.y + base.height / 2 },
        0.36,
        isPower ? '#e8d6b8' : '#3b3c40',
        1.9,
      );
    },
  };
}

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
    case 'transformer':
    case 'transformer-center-tapped':
      return transformer(preset);
    case 'diode':
    case 'zener':
    case 'schottky':
      return diode(preset);
    case 'led':
      return led(definition.symbolFor?.(params, preset).light?.color ?? '#ff3b30');
    case 'npn':
    case 'pnp':
    case 'nmos':
    case 'pmos':
    case 'njfet':
    case 'pjfet':
      return transistor(preset);
    case 'opamp':
      return amplifierChip(definition, preset ?? '', 2.3);
    case 'lm386':
      return amplifierChip(definition, 'LM386', 3);
    case 'timer-555':
      return timerChip(definition);
    case 'regulator':
    case 'regulator-negative':
      return regulator(preset);
    case 'potentiometer':
      return potentiometer(params);
    case 'switch':
      return toggle(params.closed === true ? 1 : -1);
    case 'changeover-switch':
      return toggle(params.position === true ? 1 : -1, true);
    case 'push-button':
      return pushButton(params.closed === true);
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
      return loudspeaker();
    case 'electret-microphone':
      return electret();
    case 'dynamic-microphone':
      return dynamicMicrophone();
    case 'guitar-pickup':
      return guitarPickup(preset);
    case 'triode':
      return tube(preset ?? '12AX7', false);
    case 'pentode':
      return tube(preset ?? 'EL34', true);
    default:
      return undefined;
  }
}
