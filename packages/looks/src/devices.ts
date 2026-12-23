import { around, box, circle, rounded } from './light.ts';
import type { Model, Stuff } from './model.ts';
import type { Look } from './parts.ts';

// The devices that join a circuit to this computer's sound. Their controls are real ones that
// packages/audio puts on the ivory plate. Here they are 8 units wide, which is 320 of the units
// that the controls are laid out in.

const HALF = 4;
const PIXELS = 40;

/** How much of a device lies above the plate with its controls, in layout units. */
export const HOODS = { 'audio-input': 116, 'audio-file': 126, 'audio-output': 186 } as const;

export type DeviceType = keyof typeof HOODS;

/** Where the pieces that move are, from the middle of the upper edge. */
export const CONE = { x: -1.45, y: 2.42 };
export const REELS = [
  { x: -1.75, y: 1.6 },
  { x: 1.75, y: 1.6 },
];

const IVORY: Stuff = { color: '#ded3ba', rough: 0.42, grain: 0.05 };
const STEEL: Stuff = { color: '#d9dadb', metal: 1, rough: 0.22 };
const BLACK: Stuff = { color: '#202226', rough: 0.55, grain: 0.5 };
const HOLE: Stuff = { color: '#0c0d0e', rough: 0.95 };

function device(type: DeviceType, tall: number, body: Stuff, build: (model: Model) => void): Look {
  const area = box(-HALF, 0, 2 * HALF, tall);
  return {
    extent: area,
    height: 1,
    hasLegs: true,
    build(model) {
      model.slab(rounded(area, 0.42), area, body, { top: 0.8, edge: 0.16 });
      build(model);
      const from = HOODS[type] / PIXELS;
      const plate = box(-HALF + 0.22, from, 2 * HALF - 0.44, tall - 0.22 - from);
      model.slab(rounded(plate, 0.22), plate, IVORY, { top: 0.9, edge: 0.06 });
      for (const x of [plate.x + 0.2, plate.x + plate.width - 0.2]) {
        screw(model, { x, y: plate.y + plate.height - 0.2 }, 0.9);
      }
    },
  };
}

function screw(model: Model, at: { x: number; y: number }, z: number): void {
  model.dome(at, 0.1, STEEL, z - 0.02, 0.06);
  model.line(
    new Path2D(`M${at.x - 0.06} ${at.y - 0.04}L${at.x + 0.06} ${at.y + 0.04}`),
    '#33363a',
    0.03,
  );
}

/** A studio microphone: woven steel over the capsule, and a body of brass. */
const microphone = (tall: number): Look =>
  device('audio-input', tall, { color: '#a98246', metal: 1, rough: 0.4, grain: 0.15 }, (model) => {
    const grille = box(-HALF + 0.22, 0.2, 2 * HALF - 0.44, 2.36);
    const grid = 0.17;
    const middle = grille.y + grille.height / 2;
    model.solid(
      rounded(grille, [0.9, 0.9, 0.1, 0.1]),
      grille,
      { color: '#b4b8ba', metal: 1, rough: 0.34 },
      (x, y) => {
        // Curved like the front of a barrel, and folded back at its rim.
        const across = Math.min(1, Math.abs(x) / (grille.width / 2));
        const down = Math.min(1, Math.abs(y - middle) / (grille.height / 2));
        const u = Math.abs(Math.sin((Math.PI * (x + y)) / grid / Math.SQRT2)) ** 0.5;
        const v = Math.abs(Math.sin((Math.PI * (x - y)) / grid / Math.SQRT2)) ** 0.5;
        return (
          0.5 + 0.75 * Math.sqrt((1 - across ** 4) * (1 - down ** 4)) - 0.2 * (1 - Math.max(u, v))
        );
      },
    );
    for (const x of [-1.3, 1.3]) {
      const rib = box(x - 0.09, grille.y + 0.02, 0.18, grille.height - 0.04);
      model.slab(rounded(rib, 0.08), rib, STEEL, { top: 1.34, edge: 0.08 });
    }
  });

/** A portable tape recorder. The reels are pieces that move. */
const player = (tall: number): Look => ({
  ...device('audio-file', tall, { color: '#a5392b', rough: 0.34, grain: 0.2 }, (model) => {
    const frame = box(-HALF + 0.32, 0.3, 2 * HALF - 0.64, 2.76);
    model.slab(rounded(frame, 0.3), frame, STEEL, { top: 0.95, edge: 0.08 });
    const well = box(frame.x + 0.14, frame.y + 0.14, frame.width - 0.28, frame.height - 0.28);
    model.slab(
      rounded(well, 0.2),
      well,
      { color: '#17181a', rough: 0.6 },
      { top: 0.4, edge: 0.04 },
    );
    // The heads between the reels, which the tape runs past.
    const head = box(-0.34, frame.y + frame.height - 0.72, 0.68, 0.4);
    model.slab(rounded(head, 0.06), head, STEEL, { top: 0.7, edge: 0.06 });
  }),
  moving: {
    reading: 'playhead',
    at: REELS,
    extent: around({ x: 0, y: 0 }, 0.46),
    build(model) {
      model.disc({ x: 0, y: 0 }, 0.44, { color: '#e9e3d3', rough: 0.4 }, { top: 0.3, edge: 0.05 });
      model.disc({ x: 0, y: 0 }, 0.22, HOLE, { top: 0.1, edge: 0.02 });
      for (let index = 0; index < 3; index += 1) {
        const angle = (index * 2 * Math.PI) / 3;
        const at = (radius: number) => `${radius * Math.cos(angle)} ${radius * Math.sin(angle)}`;
        model.line(new Path2D(`M${at(0.1)}L${at(0.24)}`), '#e9e3d3', 0.08);
        model.ink(
          circle({ x: 0.33 * Math.cos(angle + 1), y: 0.33 * Math.sin(angle + 1) }, 0.045),
          '#2a2826',
        );
      }
    },
  },
});

/** A bookshelf speaker of walnut with a black front. Its cone is a piece that moves. */
const speaker = (tall: number): Look => ({
  ...device('audio-output', tall, { color: '#5a3620', rough: 0.4, grain: 0.3 }, (model) => {
    // The veneer's grain runs from side to side.
    for (let line = 0; line < 60; line += 1) {
      const y = (line * tall) / 60 + 0.05 * Math.sin(line * 7.3);
      const wave = 0.05 * Math.sin(line * 3.1);
      model.line(
        new Path2D(`M${-HALF} ${y}Q-1.5 ${y + wave} 0 ${y}T${HALF} ${y}`),
        line % 3 === 0 ? 'rgb(28 14 6 / 0.45)' : 'rgb(120 76 44 / 0.28)',
        0.04 + 0.03 * Math.abs(Math.sin(line * 1.9)),
      );
    }
    const front = box(-HALF + 0.22, 0.22, 2 * HALF - 0.44, 4.32);
    model.slab(rounded(front, 0.22), front, BLACK, { top: 0.9, edge: 0.05 });
    const rim = (radius: number) => circle(CONE, radius);
    model.disc(CONE, 1.98, { color: '#3a3d41', metal: 0.8, rough: 0.45 }, { top: 1, edge: 0.06 });
    for (let index = 0; index < 6; index += 1) {
      const angle = ((index + 0.5) * Math.PI) / 3;
      screw(model, { x: CONE.x + 1.83 * Math.cos(angle), y: CONE.y + 1.83 * Math.sin(angle) }, 1);
    }
    model.solid(rim(1.68), around(CONE, 1.68), { color: '#1b1c1e', rough: 0.42 }, (x, y) => {
      const off = (Math.hypot(x - CONE.x, y - CONE.y) - 1.5) / 0.18;
      return 0.92 + 0.2 * Math.sqrt(Math.max(0, 1 - off * off));
    });
    model.disc(CONE, 1.34, HOLE, { top: 0.5, edge: 0.04 });
    const tweeter = { x: 2.2, y: CONE.y - 0.72 };
    model.disc(
      tweeter,
      1.02,
      { color: '#3a3d41', metal: 0.8, rough: 0.45 },
      { top: 1, edge: 0.06 },
    );
    model.disc(tweeter, 0.68, HOLE, { top: 0.86, edge: 0.04 });
    model.dome(tweeter, 0.5, { color: '#b8bcc0', metal: 1, rough: 0.3 }, 0.8, 0.34);
    // The opening that lets the bass out.
    const port = { x: 2.2, y: CONE.y + 1.24 };
    model.disc(port, 0.56, BLACK, { top: 0.98, edge: 0.08 });
    model.disc(port, 0.42, { color: '#050506', rough: 1 }, { top: 0.1, edge: 0.02 });
  }),
  moving: {
    reading: 'level',
    at: [CONE],
    extent: around({ x: 0, y: 0 }, 1.4),
    build(model) {
      const middle = { x: 0, y: 0 };
      // Woven yellow fibre, pressed into a cone.
      model.solid(
        circle(middle, 1.37),
        around(middle, 1.37),
        { color: '#c08a2c', rough: 0.5, grain: 0.3 },
        (x, y) => {
          const weave = Math.sin(x * 34) * Math.sin(y * 34);
          return 0.2 + 0.52 * Math.hypot(x, y) + 0.006 * weave;
        },
      );
      model.dome(middle, 0.5, { color: '#1f2023', rough: 0.4, grain: 0.2 }, 0.4, 0.28);
    },
  },
});

/** `aspect` is the shape of its face, as wide as it is tall. */
export function deviceLook(type: DeviceType, aspect: number): Look {
  const tall = (2 * HALF) / aspect;
  switch (type) {
    case 'audio-input':
      return microphone(tall);
    case 'audio-file':
      return player(tall);
    case 'audio-output':
      return speaker(tall);
  }
}
