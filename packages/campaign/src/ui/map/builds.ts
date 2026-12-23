import type { Point } from '@livebench/catalog';
import { around, type Brush, box, circle, type Look, rounded, tone } from '@livebench/looks';
import type { Build } from '../../model/types.ts';

const STEEL = { color: '#c3c9d0', gloss: 0.95 };
const BLACK = { color: '#2b2f36', gloss: 0.5 };
const PRINT = '#f3efe4';

/** A control knob from the front. The angle is 0 at the top and grows clockwise. */
function knob(brush: Brush, at: Point, radius: number, color: string, degrees: number): void {
  brush.fill(circle({ x: at.x + 0.05, y: at.y + 0.09 }, radius * 1.08), 'rgb(0 0 0 / 0.45)');
  brush.slab(circle(at, radius), around(at, radius), { color, gloss: 0.5 }, radius * 0.2);
  brush.dome(at, radius * 0.72, { color, gloss: 0.6 }, 0.55);
  const angle = ((degrees - 90) * Math.PI) / 180;
  const mark = new Path2D();
  mark.moveTo(at.x + Math.cos(angle) * radius * 0.35, at.y + Math.sin(angle) * radius * 0.35);
  mark.lineTo(at.x + Math.cos(angle) * radius * 0.9, at.y + Math.sin(angle) * radius * 0.9);
  brush.line(mark, isLight(color) ? '#2a2622' : PRINT, radius * 0.16);
}

const isLight = (color: string): boolean => Number.parseInt(color.slice(1, 3), 16) > 150;

function screw(brush: Brush, at: Point): void {
  brush.dome(at, 0.09, STEEL, 0.6);
  const slot = new Path2D();
  slot.moveTo(at.x - 0.05, at.y - 0.04);
  slot.lineTo(at.x + 0.05, at.y + 0.04);
  brush.line(slot, '#4a4f56', 0.03);
}

function jack(brush: Brush, at: Point, radius: number): void {
  brush.slab(circle(at, radius), around(at, radius), STEEL, radius * 0.3);
  const hole = circle(at, radius * 0.55);
  brush.hollow(hole, around(at, radius * 0.55), '#0a0b0d', 0.06);
}

function indicator(brush: Brush, at: Point, color: string): void {
  brush.fill(circle(at, 0.13), '#14161a');
  brush.dome(at, 0.095, { color, gloss: 0.9 });
  brush.fill(circle({ x: at.x - 0.03, y: at.y - 0.035 }, 0.03), 'rgb(255 255 255 / 0.85)');
}

/** A speaker from the front, with its frame, surround, cone and dust cap. */
function driver(brush: Brush, at: Point, radius: number, cone: string): void {
  brush.slab(circle(at, radius), around(at, radius), BLACK, radius * 0.1);
  brush.hollow(circle(at, radius * 0.86), around(at, radius * 0.86), '#111316', radius * 0.12);
  brush.dome(at, radius * 0.8, { color: '#33383f', gloss: 0.3 }, 0.5);
  brush.hollow(circle(at, radius * 0.66), around(at, radius * 0.66), cone, radius * 0.18);
  brush.dome(at, radius * 0.26, { color: cone, gloss: 0.5 });
}

/** An integrated circuit in its usual case with eight legs, as it is bought. */
export const chip = (label: string): Look => ({
  extent: box(-1.45, -1.15, 2.9, 2.3),
  height: 0.4,
  paint(brush) {
    for (const x of [-1.05, -0.35, 0.35, 1.05]) {
      for (const side of [-1, 1]) {
        const shoulder = box(x - 0.17, side * 0.86 - 0.14, 0.34, 0.28);
        brush.slab(rounded(shoulder, 0.04), shoulder, STEEL, 0.05);
        const leg = box(x - 0.09, side * 1.02 - 0.13, 0.18, 0.26);
        brush.slab(rounded(leg, 0.03), leg, STEEL, 0.04);
      }
    }
    const body = box(-1.45, -0.8, 2.9, 1.6);
    brush.slab(rounded(body, 0.07), body, { color: '#2a2d32', gloss: 0.35 }, 0.13);
    const notch = { x: -1.38, y: 0 };
    brush.within(rounded(body, 0.07), () => {
      brush.hollow(circle(notch, 0.24), around(notch, 0.24), '#17191c', 0.07);
    });
    const first = { x: -1.12, y: 0.5 };
    brush.hollow(circle(first, 0.09), around(first, 0.09), '#1a1c1f', 0.04);
    brush.print(label, { x: 0.12, y: -0.12 }, 0.44, '#d5d9de', 2);
    brush.print('8 PIN', { x: 0.12, y: 0.34 }, 0.2, '#8d949d');
  },
});

const overdrive: Look = {
  extent: box(-1.45, -1.75, 2.9, 3.5),
  height: 0.55,
  paint(brush) {
    for (const side of [-1, 1]) {
      const socket = box(side * 1.29 - 0.16, -0.32, 0.32, 0.46);
      brush.slab(rounded(socket, 0.06), socket, STEEL, 0.07);
    }
    const body = box(-1.2, -1.75, 2.4, 3.5);
    brush.slab(rounded(body, 0.22), body, { color: '#e0a21c', gloss: 0.65 }, 0.14);
    knob(brush, { x: -0.56, y: -1.08 }, 0.36, '#26292f', 50);
    knob(brush, { x: 0.56, y: -1.08 }, 0.36, '#26292f', -30);
    brush.print('DRIVE', { x: -0.56, y: -0.52 }, 0.2, '#2b1f07');
    brush.print('LEVEL', { x: 0.56, y: -0.52 }, 0.2, '#2b1f07');
    indicator(brush, { x: 0, y: -1.25 }, '#ff3b30');
    brush.print('Overdrive', { x: 0, y: 0.08 }, 0.42, '#2b1f07', 2);
    const plate = box(-1, 0.5, 2, 1.05);
    brush.slab(rounded(plate, 0.1), plate, { color: '#c98d10', gloss: 0.4 }, 0.05);
    const nut = { x: 0, y: 1.03 };
    brush.slab(circle(nut, 0.38), around(nut, 0.38), STEEL, 0.1);
    brush.dome(nut, 0.27, STEEL, 0.75);
    for (const x of [-1.02, 1.02]) for (const y of [-1.57, 1.57]) screw(brush, { x, y });
  },
};

const headphoneAmp: Look = {
  extent: box(-2.05, -1.15, 4.1, 2.3),
  height: 0.55,
  paint(brush) {
    const body = box(-2.05, -1.05, 4.1, 2.1);
    brush.slab(rounded(body, 0.16), body, { color: '#2c5b48', gloss: 0.5 }, 0.12);
    const face = box(-1.85, -0.85, 3.7, 1.7);
    brush.slab(rounded(face, 0.08), face, { color: '#c9ced3', gloss: 0.8 }, 0.05);
    knob(brush, { x: 0.95, y: -0.02 }, 0.62, '#24272c', 35);
    for (let i = 0; i <= 10; i += 1) {
      const angle = ((-225 + i * 27) * Math.PI) / 180;
      brush.fill(
        circle({ x: 0.95 + Math.cos(angle) * 0.78, y: -0.02 + Math.sin(angle) * 0.78 }, 0.025),
        '#30343a',
      );
    }
    jack(brush, { x: -1.3, y: 0.16 }, 0.3);
    jack(brush, { x: -0.5, y: 0.16 }, 0.2);
    brush.print('PHONES', { x: -1.3, y: -0.38 }, 0.19, '#30343a');
    brush.print('IN', { x: -0.5, y: -0.38 }, 0.19, '#30343a');
    indicator(brush, { x: -0.02, y: -0.6 }, '#58e08a');
  },
};

const benchSupply: Look = {
  extent: box(-2.05, -1.4, 4.1, 2.8),
  height: 0.7,
  paint(brush) {
    for (const x of [-1.5, 1.1]) {
      const foot = box(x, 1.2, 0.45, 0.2);
      brush.slab(rounded(foot, 0.05), foot, BLACK, 0.04);
    }
    const body = box(-2.05, -1.4, 4.1, 2.65);
    brush.slab(rounded(body, 0.14), body, { color: '#8e3029', gloss: 0.5 }, 0.12);
    const face = box(-1.85, -1.2, 3.7, 2.25);
    brush.slab(rounded(face, 0.06), face, { color: '#e2ddd0', gloss: 0.35 }, 0.05);
    const display = box(-1.6, -0.98, 1.85, 0.85);
    brush.hollow(rounded(display, 0.06), display, '#0b120d', 0.07);
    brush.print('12.0 V', { x: -0.68, y: -0.55 }, 0.56, '#6dff9c', 1.65);
    knob(brush, { x: 1.05, y: -0.42 }, 0.52, '#2a2d33', 40);
    brush.print('VOLTAGE', { x: 1.05, y: 0.3 }, 0.19, '#4b463b');
    for (const [x, color] of [
      [-1.2, '#22252b'],
      [-0.4, '#d8382f'],
    ] as const) {
      brush.slab(circle({ x, y: 0.52 }, 0.29), around({ x, y: 0.52 }, 0.29), STEEL, 0.06);
      brush.dome({ x, y: 0.52 }, 0.23, { color, gloss: 0.7 }, 0.7);
      brush.hollow(circle({ x, y: 0.52 }, 0.08), around({ x, y: 0.52 }, 0.08), '#08090a', 0.03);
    }
    const lever = box(0.92, 0.55, 0.26, 0.4);
    brush.hollow(rounded(lever, 0.04), lever, '#1b1d21', 0.05);
    const tip = box(0.96, 0.58, 0.18, 0.18);
    brush.slab(rounded(tip, 0.03), tip, { color: '#e2473c', gloss: 0.6 }, 0.03);
  },
};

const toneStack: Look = {
  extent: box(-2.1, -1.45, 4.2, 2.9),
  height: 0.7,
  paint(brush) {
    const cabinet = box(-2.1, -1.35, 4.2, 2.8);
    const handle = box(-0.7, -1.45, 1.4, 0.24);
    brush.slab(rounded(handle, 0.1), handle, { color: '#5a3a22', gloss: 0.5 }, 0.06);
    brush.slab(rounded(cabinet, 0.2), cabinet, { color: '#2f4e76', gloss: 0.35 }, 0.14);
    const panel = box(-1.88, -1.12, 3.76, 1.12);
    brush.slab(rounded(panel, 0.06), panel, { color: '#1f2126', gloss: 0.6 }, 0.04);
    for (const [x, label, angle] of [
      [-1.2, 'BASS', 40],
      [0, 'MIDDLE', -35],
      [1.2, 'TREBLE', 75],
    ] as const) {
      knob(brush, { x, y: -0.66 }, 0.33, '#ece3cb', angle);
      brush.print(label, { x, y: -0.15 }, 0.18, PRINT);
    }
    const cloth = box(-1.88, 0.12, 3.76, 1.13);
    const grille = rounded(cloth, 0.06);
    brush.hollow(grille, cloth, '#a98f63', 0.08);
    brush.within(grille, () => {
      for (let i = -30; i <= 30; i += 1) {
        const thread = new Path2D();
        thread.moveTo(i * 0.13 - 0.6, 0.1);
        thread.lineTo(i * 0.13 + 0.6, 1.3);
        brush.line(thread, i % 2 ? 'rgb(60 40 15 / 0.3)' : 'rgb(255 240 200 / 0.18)', 0.04);
      }
    });
    brush.line(grille, tone('#d9c48e', 0.1), 0.05);
  },
};

const poweredSpeaker: Look = {
  extent: box(-1.3, -1.8, 2.6, 3.6),
  height: 0.8,
  paint(brush) {
    const cabinet = box(-1.3, -1.8, 2.6, 3.6);
    const outline = rounded(cabinet, 0.12);
    brush.slab(outline, cabinet, { color: '#a4683a', gloss: 0.5 }, 0.12);
    brush.within(outline, () => {
      for (let i = 0; i < 14; i += 1) {
        const x = -1.25 + i * 0.19;
        const grain = new Path2D();
        grain.moveTo(x, -1.8);
        grain.bezierCurveTo(x + 0.1, -0.6, x - 0.09, 0.6, x + 0.04 * Math.sin(i * 2.1), 1.8);
        brush.line(grain, 'rgb(70 35 10 / 0.28)', 0.025 + 0.015 * (i % 3));
      }
    });
    const front = box(-1.1, -1.6, 2.2, 3.2);
    brush.slab(rounded(front, 0.08), front, { color: '#33373d', gloss: 0.25 }, 0.05);
    driver(brush, { x: 0, y: -0.92 }, 0.48, '#b9bfc6');
    driver(brush, { x: 0, y: 0.52 }, 0.94, '#8d7a62');
    indicator(brush, { x: 0.86, y: -1.38 }, '#5aa9ff');
  },
};

const sequencer: Look = {
  extent: box(-2.2, -1.3, 4.4, 2.6),
  height: 0.5,
  paint(brush) {
    const body = box(-2.2, -1.3, 4.4, 2.6);
    brush.slab(rounded(body, 0.14), body, { color: '#e4ddcf', gloss: 0.3 }, 0.14);
    for (const side of [-1, 1]) {
      const cheek = box(side * 2.08 - 0.12, -1.3, 0.24, 2.6);
      brush.slab(rounded(cheek, 0.06), cheek, { color: '#7a4a26', gloss: 0.35 }, 0.08);
    }
    brush.print('Sequencer', { x: -1.02, y: -0.95 }, 0.32, '#3a342b', 2);
    const turns = [-120, -120, -60, -60, -10, -10, -10, 100];
    turns.forEach((turn, i) => {
      const x = -1.61 + i * 0.46;
      knob(brush, { x, y: -0.2 }, 0.19, '#2c2f35', turn);
      if (i === 2) indicator(brush, { x, y: 0.3 }, '#ff3b30');
      else brush.hollow(circle({ x, y: 0.3 }, 0.06), around({ x, y: 0.3 }, 0.06), '#5a1f1c', 0.03);
      const key = box(x - 0.18, 0.55, 0.36, 0.5);
      const color = i % 4 === 0 ? '#d9713c' : '#f6f2e9';
      brush.slab(rounded(key, 0.05), key, { color, gloss: 0.4 }, 0.07);
    });
  },
};

export const buildLooks: Record<Build, Look> = {
  overdrive,
  'headphone-amp': headphoneAmp,
  'bench-supply': benchSupply,
  'tone-stack': toneStack,
  'powered-speaker': poweredSpeaker,
  sequencer,
};
