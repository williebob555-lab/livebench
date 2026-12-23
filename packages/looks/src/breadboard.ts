import type { BoardDefinition } from '@livebench/catalog';
import { box, type Extent, rounded } from './light.ts';
import type { Stuff } from './model.ts';
import type { Look } from './parts.ts';

/** Black ones exist, and light wires and names stay readable on them. */
const PLASTIC: Stuff = { color: '#2b2d31', rough: 0.5, grain: 0.35 };
const PRINT = '#aeb3ba';
const TOP = 0.9;

const path = (area: Extent, radius: number) => rounded(area, radius);

/** A solderless breadboard: moulded plastic with a funnel around every hole. */
export function breadboardLook(board: BoardDefinition, bounds: Extent): Look {
  const { channel } = board;
  return {
    extent: bounds,
    height: TOP,
    quick: 8,
    finest: 90,
    hasLegs: true,
    build(model) {
      model.slab(path(bounds, 0.3), bounds, PLASTIC, { top: TOP, edge: 0.14 });
      if (channel) {
        const { x, y, width, height } = channel;
        const groove = box(x + 0.02, y + 0.12, width - 0.04, height - 0.24);
        model.slab(path(groove, 0.04), groove, PLASTIC, { top: 0.45, edge: 0.05 });
      }
      // The rails are strips of their own, clipped onto the board.
      const outer = board.rails.map(({ from }) => from.y);
      for (const seam of seams(outer)) {
        const line = box(bounds.x + 0.02, seam - 0.035, bounds.width - 0.04, 0.07);
        model.slab(path(line, 0.02), line, PLASTIC, { top: TOP - 0.2, edge: 0.02 });
      }
      for (const { sign, from, to } of board.rails) {
        const line = new Path2D(`M${from.x} ${from.y}L${to.x} ${to.y}`);
        model.line(line, sign === 'plus' ? '#c2463d' : '#4478c2', 0.1);
      }
      for (const { at } of board.holes) {
        const funnel = box(at.x - 0.25, at.y - 0.25, 0.5, 0.5);
        model.slab(path(funnel, 0.07), funnel, PLASTIC, { top: TOP - 0.07, edge: 0.05 });
        const hole = box(at.x - 0.16, at.y - 0.16, 0.32, 0.32);
        model.slab(
          path(hole, 0.03),
          hole,
          { color: '#08090a', rough: 0.9 },
          { top: 0.3, edge: 0.02 },
        );
      }
      for (const { text, at } of board.labels) model.print(text, at, 0.5, PRINT);
    },
  };
}

/** Between the pairs of rails at the edges and the rows in the middle. */
function seams(rails: number[]): number[] {
  if (rails.length === 0) return [];
  const above = rails.filter((y) => y < 0);
  const below = rails.filter((y) => y > 0);
  return [Math.max(...above) + 0.45, Math.min(...below) - 0.45];
}

const LACQUER: Stuff = { color: '#1c5c3d', rough: 0.3, grain: 0.1 };
/** Duller than fresh tin, so that names stay readable on it. */
const TIN: Stuff = { color: '#a3aaa4', metal: 1, rough: 0.45 };
const DRILLED = '#0b110e';
/** As thick as real boards, 1.6 mm. */
const THICKNESS = 0.63;

const circles = (centres: readonly { x: number; y: number }[], radius: number): Path2D => {
  const all = new Path2D();
  for (const { x, y } of centres) {
    all.moveTo(x + radius, y);
    all.arc(x, y, radius, 0, 2 * Math.PI);
  }
  return all;
};

/** A board to solder on: green lacquer, and a tinned ring around every hole. */
export function perfboardLook(board: BoardDefinition, bounds: Extent): Look {
  return {
    extent: bounds,
    height: THICKNESS,
    quick: 8,
    finest: 90,
    hasLegs: true,
    build(model) {
      model.slab(path(bounds, 0.25), bounds, LACQUER, { top: THICKNESS, edge: 0.05 });
      // All at once, because every change of the material costs time on a board this large.
      const centres = board.holes.map(({ at }) => at);
      model.ink(circles(centres, 0.36), TIN.color, TIN);
      model.ink(circles(centres, 0.19), DRILLED, { rough: 1 });
      model.ink(circles(board.mounts ?? [], 0.4), DRILLED, { rough: 1 });
      for (const { text, at } of board.labels) model.print(text, at, 0.42, '#e6ece2');
    },
  };
}
