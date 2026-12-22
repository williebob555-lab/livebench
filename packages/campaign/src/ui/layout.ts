import type { Point } from '@livebench/catalog';
import { paths, skills } from '../content/index.ts';
import type { PathId, Skill } from '../model/types.ts';

export const NODE = 46;
const STEP = 104;
const COLUMN = 156;
const ROW = 72;
const PATH_HEIGHT = 2 * ROW + 26;
const MARGIN = { x: 56, y: 44 };

const introduction = skills.filter((skill) => skill.path === null);
/** Where the paths begin: after the introduction, with room for the traces to fan out. */
const PATHS_X = MARGIN.x + introduction.length * STEP + 64;

export const treeSize = {
  width: PATHS_X + 3 * COLUMN + MARGIN.x + 30,
  height: paths.length * PATH_HEIGHT + 14,
};

const pathTop = (path: PathId): number =>
  paths.findIndex(({ id }) => id === path) * PATH_HEIGHT + MARGIN.y;

/** Centre of a skill on the tree, in pixels. */
export function position({ path, at }: Skill): Point {
  if (path === null) return { x: MARGIN.x + at.x * STEP, y: pathTop('amplifiers') + ROW / 2 };
  return { x: PATHS_X + at.x * COLUMN, y: pathTop(path) + at.y * ROW };
}

export const pathLabel = (path: PathId): Point => ({
  x: PATHS_X - NODE / 2,
  y: pathTop(path) - 40,
});

/** A trace as on a circuit board: straight, one 45° bend each way, straight. */
export function trace(from: Skill, to: Skill): string {
  const a = position(from);
  const b = position(to);
  const start = a.x + NODE / 2;
  const end = b.x - NODE / 2;
  const rise = b.y - a.y;
  if (rise === 0) return `M${start} ${a.y}H${end}`;
  // Traces to the paths share one column, and turn off it one after the other.
  const middle = from.path === to.path ? (start + end) / 2 : end - 52;
  const bend = Math.min(10, Math.abs(rise) / 2);
  const down = Math.sign(rise) * bend;
  return `M${start} ${a.y}H${middle - bend}L${middle} ${a.y + down}V${b.y - down}L${middle + bend} ${b.y}H${end}`;
}
