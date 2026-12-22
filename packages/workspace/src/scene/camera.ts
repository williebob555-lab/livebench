import type { Point } from '@livebench/catalog';
import type { Box } from '../wiring/geometry.ts';

const MIN_SCALE = 5;
const MAX_SCALE = 140;
export const DEFAULT_SCALE = 26;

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

  /** The view that shows a box with some room around it. */
  fitting(box: Box): { centre: Point; scale: number } {
    const room = 4;
    const scale = Math.min(
      this.width / (box.width + 2 * room),
      this.height / (box.height + 2 * room),
      1.5 * DEFAULT_SCALE,
    );
    return {
      centre: { x: box.x + box.width / 2, y: box.y + box.height / 2 },
      scale: Math.max(MIN_SCALE, scale),
    };
  }
}
