import type { Point } from '@livebench/catalog';
import type { Box } from '../wiring/geometry.ts';

const MIN_SCALE = 5;
const MAX_SCALE = 140;
export const DEFAULT_SCALE = 24;
/** From here on, names and notes are easy to read. */
const LEGIBLE = 0.75 * DEFAULT_SCALE;
/** Grid units that stay free around a circuit that is fitted into the view. */
const ROOM = 4;
/** Pixels around a large one, which needs the space more. */
const NARROW_ROOM = 16;

/** Every rectangle between the edges of `covers` that touches none of them. */
function openAreas(whole: Box, covers: readonly Box[]): Box[] {
  const edges = (from: (box: Box) => number, size: (box: Box) => number) => {
    const last = from(whole) + size(whole);
    const inside = covers
      .flatMap((box) => [from(box), from(box) + size(box)])
      .filter((edge) => edge > from(whole) && edge < last);
    return [...new Set([from(whole), ...inside, last])].sort((a, b) => a - b);
  };
  const xs = edges(
    (box) => box.x,
    (box) => box.width,
  );
  const ys = edges(
    (box) => box.y,
    (box) => box.height,
  );
  const spans = (list: number[]) =>
    list.flatMap((from, index) => list.slice(index + 1).map((to) => [from, to] as const));
  return spans(xs).flatMap(([left, right]) =>
    spans(ys).flatMap(([top, bottom]) =>
      covers.some(
        (box) =>
          box.x < right && box.x + box.width > left && box.y < bottom && box.y + box.height > top,
      )
        ? []
        : [{ x: left, y: top, width: right - left, height: bottom - top }],
    ),
  );
}

/** Which part of the bench is on screen. `scale` is pixels per grid unit. */
export class Camera {
  /** Bench point in the middle of the view. */
  centre: Point = { x: 0, y: 0 };
  scale = DEFAULT_SCALE;
  width = 1;
  height = 1;

  resize(width: number, height: number): void {
    this.width = Math.max(1, width);
    this.height = Math.max(1, height);
  }

  toBench(screen: Point): Point {
    return {
      x: this.centre.x + (screen.x - this.width / 2) / this.scale,
      y: this.centre.y + (screen.y - this.height / 2) / this.scale,
    };
  }

  toScreen(bench: Point): Point {
    return {
      x: (bench.x - this.centre.x) * this.scale + this.width / 2,
      y: (bench.y - this.centre.y) * this.scale + this.height / 2,
    };
  }

  panBy(dx: number, dy: number): void {
    this.centre = { x: this.centre.x - dx / this.scale, y: this.centre.y - dy / this.scale };
  }

  /** Zooms while keeping the bench point under `around` where it is. */
  zoomBy(factor: number, around: Point = { x: this.width / 2, y: this.height / 2 }): void {
    const before = this.toBench(around);
    this.scale = Math.min(MAX_SCALE, Math.max(MIN_SCALE, this.scale * factor));
    const after = this.toBench(around);
    this.centre = {
      x: this.centre.x + before.x - after.x,
      y: this.centre.y + before.y - after.y,
    };
  }

  /**
   * The view that shows a box with some room around it. `covers` are places on the screen where
   * something lies over the bench. The box goes where it can be largest beside them.
   */
  fitting(box: Box, covers: readonly Box[] = []): { centre: Point; scale: number } {
    const scaleIn = (area: Box) =>
      Math.max(
        Math.min(
          area.width / (box.width + 2 * ROOM),
          area.height / (box.height + 2 * ROOM),
          1.5 * DEFAULT_SCALE,
        ),
        Math.min(
          (area.width - 2 * NARROW_ROOM) / box.width,
          (area.height - 2 * NARROW_ROOM) / box.height,
          LEGIBLE,
        ),
      );
    const whole = { x: 0, y: 0, width: this.width, height: this.height };
    const middle = (area: Box) => ({ x: area.x + area.width / 2, y: area.y + area.height / 2 });
    const offCentre = (area: Box) =>
      Math.hypot(middle(area).x - this.width / 2, middle(area).y - this.height / 2);
    const [best] = openAreas(whole, covers).sort(
      (a, b) => scaleIn(b) - scaleIn(a) || offCentre(a) - offCentre(b),
    );
    // Hardly any room is left beside them, so the circuit has to go underneath.
    const area = best && scaleIn(best) >= scaleIn(whole) / 2 ? best : whole;
    const scale = Math.max(MIN_SCALE, scaleIn(area));
    const at = middle(area);
    return {
      centre: {
        x: box.x + box.width / 2 - (at.x - this.width / 2) / scale,
        y: box.y + box.height / 2 - (at.y - this.height / 2) / scale,
      },
      scale,
    };
  }
}
