import type { ParamValue, PartDefinition } from '@livebench/catalog';
import { formatQuantity } from '@livebench/ui';
import { bandsOf } from './bands.ts';
import { around, type Brush, box, circle, type Extent, rounded, tone } from './light.ts';

type Params = Record<string, ParamValue>;

/** How a part looks as a real object, in grid units around its origin. */
export interface Look {
  /** Everything it paints lies in here. */
  extent: Extent;
  /** How far it stands above the bench, which decides its shadow. */
  height: number;
  paint(brush: Brush): void;
  /** A piece that moves with a reading, painted around the origin and drawn on top. */
  moving?: { reading: string; extent: Extent; paint(brush: Brush): void };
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

/** Symmetric about the x axis: pairs of position and half height, joined smoothly. */
function lathe(profile: readonly (readonly [number, number])[]): Path2D {
  const path = new Path2D();
  const line = (points: readonly (readonly [number, number])[], sign: number) => {
    points.forEach(([x, half], index) => {
      const before = points[index - 1];
      if (!before) {
        if (sign < 0) path.moveTo(x, -half);
        else path.lineTo(x, half);
        return;
      }
      const middle = (before[0] + x) / 2;
      path.bezierCurveTo(middle, sign * before[1], middle, sign * half, x, sign * half);
    });
  };
  line(profile, -1);
  line([...profile].reverse(), 1);
  path.closePath();
  return path;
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

function resistor(params: Params): Look {
  const ohms = num(params, 'resistance');
  const watts = num(params, 'power_rating');
  if (watts >= 3) return powerResistor(ohms, watts);
  const { colors, digits } = bandsOf(ohms);
  const size = watts >= 1 ? 1.25 : 1;
  const half = 1.12 * size;
  const bulge = 0.43 * size;
  const waist = 0.35 * size;
  const surface = { color: digits === 2 ? '#d9b685' : '#6fa9c9', gloss: 0.55 };
  const body = lathe([
    [-half - 0.08, 0.12],
    [-half + 0.12, bulge],
    [-half + 0.42, bulge],
    [-half + 0.62, waist],
    [half - 0.62, waist],
    [half - 0.42, bulge],
    [half - 0.12, bulge],
    [half + 0.08, 0.12],
  ]);
  return {
    extent: box(-half - 0.2, -bulge - 0.1, 2 * half + 0.4, 2 * bulge + 0.2),
    height: 0.45 * size,
    paint(brush) {
      edge(brush, body);
      brush.cylinder(body, 'x', 0, bulge, surface);
      const count = colors.length;
      colors.forEach((color, index) => {
        const isLast = index === count - 1;
        const first = -half + 0.29;
        const step = digits === 2 ? 0.44 : 0.36;
        const x = isLast ? half - 0.29 : first + index * step * size + (index > 0 ? 0.08 : 0);
        band(brush, body, x, 0.17 * size, bulge, color);
      });
    },
  };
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

function capacitor(params: Params): Look {
  const farads = num(params, 'capacitance');
  const volts = num(params, 'max_voltage');
  if (farads < 2.2e-9) {
    const picofarads = farads * 1e12;
    const power = Math.max(0, Math.floor(Math.log10(picofarads)) - 1);
    const code =
      picofarads < 10 ? `${picofarads}` : `${Math.round(picofarads / 10 ** power)}${power}`;
    return {
      extent: around({ x: 0, y: 0 }, 1),
      height: 0.35,
      paint(brush) {
        const disc = circle({ x: 0, y: 0 }, 0.92);
        edge(brush, disc);
        brush.dome({ x: 0, y: 0 }, 0.92, { color: '#d98236', gloss: 0.5 }, 0.55);
        brush.print(code, { x: 0, y: 0 }, 0.62, '#3a1c08');
      },
    };
  }
  // Film capacitors: small ones red, larger ones yellow, as many makers do it.
  const color = farads <= 1.2e-7 ? '#c8322e' : '#e3b51f';
  const ink = farads <= 1.2e-7 ? '#fbeee8' : '#3a2c05';
  const area = box(-1.35, -0.85, 2.7, 1.7);
  const body = rounded(area, 0.14);
  return {
    extent: area,
    height: 0.7,
    paint(brush) {
      edge(brush, body);
      brush.slab(body, area, { color, gloss: 0.7 }, 0.15);
      brush.print(
        text(farads, 'F').replace('µF', 'µ').replace('nF', 'n'),
        { x: 0, y: -0.2 },
        0.72,
        ink,
      );
      brush.print(`${text(volts, 'V')}  MKT`, { x: 0, y: 0.42 }, 0.32, ink);
    },
  };
}

function electrolytic(params: Params): Look {
  const area = box(-1.5, -0.88, 3, 1.76);
  const can = rounded(area, 0.16);
  return {
    extent: area,
    height: 0.95,
    paint(brush) {
      const { pen } = brush;
      edge(brush, can);
      brush.cylinder(can, 'x', 0, 0.88, { color: '#2d4f8f', gloss: 0.6 });
      brush.within(can, () => {
        // The pale stripe with minus signs marks the negative side.
        const stripe = rounded(box(0.72, -0.88, 0.5, 1.76), 0);
        brush.cylinder(stripe, 'x', 0, 0.88, { color: '#c9d3e2', gloss: 0.5 });
        for (const y of [-0.5, 0, 0.5]) {
          brush.line(new Path2D(`M.97 ${y - 0.12}V${y + 0.12}`), '#22335a', 0.11);
        }
        // Bare aluminium shows at both ends of the sleeve.
        for (const x of [-1.5, 1.38]) {
          brush.cylinder(rounded(box(x, -0.88, 0.12, 1.76), 0), 'x', 0, 0.88, STEEL);
        }
        const groove = pen.createLinearGradient(-1.26, 0, -1.02, 0);
        groove.addColorStop(0, 'rgb(0 0 0 / 0)');
        groove.addColorStop(0.5, 'rgb(0 0 0 / 0.5)');
        groove.addColorStop(1, 'rgb(255 255 255 / 0.12)');
        brush.fill(rounded(box(-1.26, -0.88, 0.24, 1.76), 0), groove);
      });
      const ink = '#e9eef8';
      brush.print(text(num(params, 'capacitance'), 'F'), { x: -0.2, y: -0.18 }, 0.5, ink, 1.5);
      brush.print(text(num(params, 'max_voltage'), 'V'), { x: -0.2, y: 0.32 }, 0.36, ink, 1.5);
      brush.line(new Path2D('M-1.36 -.62H-1.16M-1.26 -.72V-.52'), ink, 0.05);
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

function led(color: string): Look {
  const middle = { x: 0, y: 0 };
  const lens = new Path2D();
  // The flat side is the cathode.
  lens.arc(0, 0, 0.98, 0.6, 2 * Math.PI - 0.6);
  lens.closePath();
  return {
    extent: around(middle, 1.02),
    height: 0.9,
    paint(brush) {
      edge(brush, lens);
      brush.slab(lens, around(middle, 0.98), { color: dim(color, 0.55), gloss: 0.6 }, 0.12);
      brush.dome(middle, 0.78, { color: dim(color, 0.82), gloss: 0.95 }, 0.9);
      brush.pen.globalAlpha = 0.45;
      brush.line(new Path2D('M-.3 .28V-.02L-.08 -.2M.28 .3V-.1'), dim(color, 0.3), 0.13);
      brush.pen.globalAlpha = 1;
      const spot = brush.towardsLamp(middle, 0.4);
      brush.fill(circle(spot, 0.13), 'rgb(255 255 255 / 0.85)');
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

function transistor(preset = ''): Look {
  if (METAL_CASE.test(preset)) return metalPowerTransistor(preset);
  if (POWER_CASE.test(preset)) return powerTransistor(preset);
  if (CAN_CASE.test(preset)) return canTransistor(preset);
  // A small plastic case lying on its round side, with the flat, printed one up.
  const area = box(-0.95, -1.12, 2.45, 2.24);
  const body = rounded(area, [0.5, 0.18, 0.18, 0.5]);
  const face = box(-0.72, -0.92, 2, 1.84);
  return {
    extent: area,
    height: 0.8,
    paint(brush) {
      edge(brush, body);
      brush.cylinder(body, 'x', 0, 1.12, EPOXY);
      brush.slab(
        rounded(face, [0.36, 0.1, 0.1, 0.36]),
        face,
        { color: '#3b4048', gloss: 0.3 },
        0.08,
      );
      const [, letters = preset, digits = ''] = /^(\w*?[A-Z]+)(\d.*)$/.exec(preset) ?? [];
      brush.print(letters, { x: 0.3, y: digits ? -0.28 : 0 }, 0.52, PRINT, 1.7);
      brush.print(digits, { x: 0.3, y: 0.3 }, 0.52, PRINT, 1.7);
    },
  };
}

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

function toggle(position: number, vertical = false): Look {
  const area = vertical ? box(-1.4, -1.6, 2.8, 3.2) : box(-1.35, -0.88, 2.7, 1.76);
  const middle = { x: 0, y: 0 };
  return {
    extent: vertical ? area : box(-1.4, -0.95, 2.8, 1.9),
    height: 0.9,
    paint(brush) {
      const plate = rounded(area, 0.16);
      edge(brush, plate);
      brush.slab(plate, area, { color: '#2f7d6b', gloss: 0.5 }, 0.12);
      const nut = new Path2D();
      for (let index = 0; index < 6; index += 1) {
        const angle = (index * Math.PI) / 3;
        nut.lineTo(0.72 * Math.cos(angle), 0.72 * Math.sin(angle));
      }
      nut.closePath();
      edge(brush, nut);
      brush.slab(nut, around(middle, 0.72), STEEL, 0.1);
      brush.hollow(circle(middle, 0.42), around(middle, 0.42), '#1b1e22', 0.09);
      // The bat leans over to the side that it connects.
      const end = vertical ? { x: 0.35, y: 0.95 * position } : { x: 0.95 * position, y: 0 };
      const bat = new Path2D(`M0 0L${end.x} ${end.y}`);
      brush.line(new Path2D(`M.1 .16L${end.x + 0.16} ${end.y + 0.26}`), 'rgb(0 0 0 / 0.4)', 0.42);
      brush.line(bat, DARK, 0.42);
      brush.line(bat, '#8f969e', 0.34);
      const shine = brush.towardsLamp({ x: 0, y: 0 }, 0.07);
      brush.line(
        new Path2D(`M${shine.x} ${shine.y}L${end.x + shine.x} ${end.y + shine.y}`),
        '#eef1f4',
        0.12,
      );
      brush.dome(end, 0.3, STEEL);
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

function battery(params: Params, preset = ''): Look {
  const volts = text(num(params, 'voltage'), 'V');
  if (/coin/.test(preset)) {
    const middle = { x: 0, y: 0 };
    return {
      extent: around(middle, 1),
      height: 0.35,
      paint(brush) {
        const cell = circle(middle, 0.97);
        edge(brush, cell);
        brush.slab(cell, around(middle, 0.97), STEEL, 0.1);
        brush.slab(
          circle(middle, 0.74),
          around(middle, 0.74),
          { color: '#c9ced4', gloss: 0.6 },
          0.04,
        );
        brush.print('+', { x: 0, y: -0.34 }, 0.6, '#454b53');
        brush.print(volts, { x: 0, y: 0.24 }, 0.42, '#454b53');
      },
    };
  }
  if (/^AA|18650/.test(preset)) {
    const isLithium = preset.includes('18650');
    const area = box(-1.55, -0.66, 3.1, 1.32);
    const body = rounded(box(-1.38, -0.66, 2.93, 1.32), 0.1);
    return {
      extent: area,
      height: 0.7,
      paint(brush) {
        const nub = rounded(box(-1.58, -0.24, 0.3, 0.48), 0.07);
        edge(brush, nub);
        brush.cylinder(nub, 'x', 0, 0.24, STEEL);
        edge(brush, body);
        const sleeve = isLithium ? '#2f8f62' : '#2c3036';
        brush.cylinder(body, 'x', 0, 0.66, { color: sleeve, gloss: 0.8 });
        if (!isLithium) band(brush, body, -0.88, 1, 0.66, '#c98732');
        band(brush, body, 1.49, 0.12, 0.66, STEEL.color);
        brush.print(volts, { x: 0.45, y: 0 }, 0.52, PRINT);
        brush.print('+', { x: -0.95, y: 0 }, 0.62, isLithium ? PRINT : '#2a1a05');
      },
    };
  }
  // A 9 V block, or for higher voltages a bigger one of the same kind.
  const isBig = /lead/.test(preset);
  const area = box(-1.2, -0.95, 2.65, 1.9);
  const top = box(-1.55, -0.88, 0.4, 1.76);
  return {
    extent: box(-1.75, -0.98, 3.2, 1.96),
    height: 1,
    paint(brush) {
      for (const [y, half] of [
        [-0.45, 0.2],
        [0.45, 0.28],
      ] as const) {
        const snap = rounded(box(-1.75, y - half, 0.28, 2 * half), 0.06);
        edge(brush, snap);
        brush.cylinder(snap, 'x', y, half, STEEL);
      }
      const lid = rounded(top, [0.1, 0, 0, 0.1]);
      edge(brush, lid);
      brush.slab(lid, top, { color: '#23262b', gloss: 0.4 }, 0.08);
      const body = rounded(area, 0.12);
      edge(brush, body);
      brush.slab(body, area, { color: isBig ? '#3b414a' : '#23272e', gloss: 0.7 }, 0.13);
      const label = box(-0.45, -0.95, 1.9, 1.9);
      brush.within(body, () => {
        brush.fill(rounded(label, 0), brush.across(label, '#f0a63c', '#b9661a'));
        brush.line(new Path2D('M-.45 -.95V.95'), 'rgb(255 236 200 / 0.6)', 0.05);
      });
      brush.within(body, () => {
        brush.pen.lineWidth = 0.22;
        brush.pen.strokeStyle = brush.across(
          area,
          'rgb(255 255 255 / 0.4)',
          'rgb(0 0 0 / 0.5)',
          'rgb(0 0 0 / 0)',
        );
        brush.pen.stroke(body);
      });
      brush.print(volts, { x: 0.52, y: 0 }, 0.82, '#241503', 1.6);
      brush.print('+', { x: -0.82, y: -0.45 }, 0.55, PRINT);
      brush.print('−', { x: -0.82, y: 0.45 }, 0.55, PRINT);
    },
  };
}

function loudspeaker(): Look {
  const middle = { x: 0, y: 0 };
  return {
    extent: around(middle, 2),
    height: 1.1,
    paint(brush) {
      const frame = circle(middle, 1.95);
      edge(brush, frame);
      brush.slab(frame, around(middle, 1.95), { color: '#3e444c', gloss: 0.6 }, 0.14);
      for (let index = 0; index < 8; index += 1) {
        const angle = ((index + 0.5) * Math.PI) / 4;
        const screw = { x: 1.76 * Math.cos(angle), y: 1.76 * Math.sin(angle) };
        brush.dome(screw, 0.1, TIN);
      }
      brush.hollow(circle(middle, 1.6), around(middle, 1.6), '#101215', 0.14);
      // The rubber surround is a ring that bulges upwards.
      for (let step = 0; step <= 8; step += 1) {
        const t = step / 8 - 0.5;
        const radius = 1.43 + t * 0.26;
        brush.line(circle(middle, radius), tone('#30353c', 0.3 * (0.5 - Math.abs(t)) - 0.12), 0.05);
      }
      brush.pen.globalAlpha = 0.5;
      brush.line(
        circle(middle, 1.43),
        brush.across(around(middle, 1.5), '#aab3bd', '#000000', '#30353c'),
        0.06,
      );
      brush.pen.globalAlpha = 1;
    },
    moving: {
      reading: 'displacement',
      extent: around(middle, 1.35),
      paint(brush) {
        // A cone goes down towards the middle, so its far side catches the light.
        const cone = brush.pen.createRadialGradient(0, 0, 0.3, 0, 0, 1.3);
        cone.addColorStop(0, '#15171a');
        cone.addColorStop(0.55, '#3b3a38');
        cone.addColorStop(1, '#5b5853');
        brush.fill(circle(middle, 1.3), cone);
        brush.fill(
          circle(middle, 1.3),
          brush.across(around(middle, 1.3), 'rgb(0 0 0 / 0.5)', 'rgb(255 240 215 / 0.24)'),
        );
        for (let radius = 0.6; radius < 1.28; radius += 0.115) {
          brush.line(circle(middle, radius), 'rgb(0 0 0 / 0.22)', 0.028);
        }
        brush.fill(circle({ x: 0.05, y: 0.09 }, 0.5), 'rgb(0 0 0 / 0.45)');
        brush.dome(middle, 0.46, { color: '#4b4f55', gloss: 0.8 }, 0.8);
      },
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

/** The ideal sources do not exist as such, so they are small modules that do the same job. */
function sourceModule(kind: 'voltage' | 'current' | 'signal', legend: string): Look {
  const area = box(-1.6, -1.12, 3.2, 2.24);
  const color = { voltage: '#a3312c', current: '#2b5da8', signal: '#1f7a5a' }[kind];
  return {
    extent: area,
    height: 0.8,
    paint(brush) {
      const board = rounded(area, 0.14);
      edge(brush, board);
      brush.slab(board, area, { color, gloss: 0.55 }, 0.09);
      for (const x of [-1.38, 1.38]) {
        for (const y of [-0.88, 0.88]) {
          brush.fill(circle({ x, y }, 0.13), '#d6b25a');
          brush.fill(circle({ x, y }, 0.07), DARK);
        }
        const pad = { x, y: 0 };
        brush.dome(pad, 0.2, TIN, 0.6);
      }
      const shadow = (path: Path2D) => brush.fill(path, 'rgb(0 0 0 / 0.4)');
      if (kind === 'signal') {
        // A crystal in its metal can sets the pitch.
        shadow(rounded(box(-0.88, -0.62, 1.9, 0.92), 0.44));
        const can = box(-0.95, -0.76, 1.9, 0.92);
        const path = rounded(can, 0.44);
        edge(brush, path);
        brush.slab(path, can, STEEL, 0.12);
        brush.line(new Path2D('M-.6 -.3C-.4 -.75 -.2 -.75 0 -.3S.4 .15 .6 -.3'), '#4a515a', 0.07);
      } else if (kind === 'voltage') {
        // Binding posts, red for plus.
        for (const [x, post] of [
          [-0.55, '#e2463d'],
          [0.55, '#33383f'],
        ] as const) {
          const at = { x, y: -0.28 };
          shadow(circle({ x: x + 0.09, y: -0.14 }, 0.44));
          brush.dome(at, 0.43, { color: post, gloss: 0.7 }, 0.5);
          brush.dome(at, 0.22, STEEL, 0.6);
          brush.print(x < 0 ? '+' : '−', { x: x * 0.05 + x, y: 0.34 }, 0.34, PRINT);
        }
      } else {
        // A heat sink, because all the excess has to go somewhere.
        shadow(rounded(box(-0.88, -0.66, 1.9, 0.96), 0.06));
        for (let x = -0.95; x < 0.9; x += 0.27) {
          const fin = box(x, -0.8, 0.2, 0.96);
          brush.slab(rounded(fin, 0.03), fin, { color: '#59616b', gloss: 0.6 }, 0.05);
        }
        brush.line(new Path2D('M-.45 .36H.4M.2 .24L.42 .36L.2 .48'), PRINT, 0.06);
      }
      brush.print(legend, { x: 0, y: 0.76 }, 0.42, PRINT, 2.2);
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
