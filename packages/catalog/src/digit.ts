import type { Light, Point } from './types.ts';

/** From the middle of a digit to its outer edges, in grid units. */
const HALF_WIDTH = 1.25;
const HALF_HEIGHT = 2.2;
const THICK = 0.21;
/** Digits lean a little, as on every real display. */
const LEAN = 0.1;

const path = (points: [number, number][]): string =>
  `M${points.map(([x, y]) => `${(x - LEAN * y).toFixed(3)} ${y.toFixed(3)}`).join('L')}Z`;

const across = (y: number): string => {
  const end = HALF_WIDTH - 0.07;
  return path([
    [-end, y],
    [-end + THICK, y - THICK],
    [end - THICK, y - THICK],
    [end, y],
    [end - THICK, y + THICK],
    [-end + THICK, y + THICK],
  ]);
};

const upright = (x: number, top: number): string => {
  const from = top + 0.07;
  const to = top + HALF_HEIGHT - 0.07;
  return path([
    [x, from],
    [x + THICK, from + THICK],
    [x + THICK, to - THICK],
    [x, to],
    [x - THICK, to - THICK],
    [x - THICK, from + THICK],
  ]);
};

const DOT: Point = { x: 1.72, y: 2.2 };

/** The seven segments of a digit and its decimal point, by their usual letters. */
export const digitSegments: Record<string, string> = {
  a: across(-HALF_HEIGHT),
  b: upright(HALF_WIDTH, -HALF_HEIGHT),
  c: upright(HALF_WIDTH, 0),
  d: across(HALF_HEIGHT),
  e: upright(-HALF_WIDTH, 0),
  f: upright(-HALF_WIDTH, -HALF_HEIGHT),
  g: across(0),
  dp: `M${DOT.x - 0.24} ${DOT.y}A.24 .24 0 1 0 ${DOT.x + 0.24} ${DOT.y}A.24 .24 0 1 0 ${DOT.x - 0.24} ${DOT.y}Z`,
};

export const digitLights = (color: string): Light[] =>
  Object.entries(digitSegments).map(([reading, d]) => ({
    reading,
    color,
    at: { x: 0, y: 0 },
    radius: 0.35,
    d,
  }));
