import type { Point } from '@livebench/catalog';
import { area } from './layout.ts';

export interface Camera {
  /** The place on the map in the middle of the view. */
  x: number;
  y: number;
  /** Pixels per grid unit. */
  scale: number;
}

/** The part of the map that nothing covers, in pixels. */
export interface View {
  width: number;
  height: number;
  /** Covered on the right by the data sheet. */
  inset: number;
}

const MAX_SCALE = 90;
/** Below this, the names are too small to read. */
const READABLE = 31;

export const fittingScale = ({ width, height, inset }: View): number =>
  Math.min((width - inset) / area.width, height / area.height);

export function limited(camera: Camera, view: View): Camera {
  const clamp = (value: number, low: number, high: number) => Math.min(high, Math.max(low, value));
  const scale = clamp(camera.scale, Math.min(READABLE, fittingScale(view) * 0.9), MAX_SCALE);
  // A third of the view, or of the map, stays in sight. A tighter limit would push the map aside
  // while zooming close to its edge.
  const inside = (at: number, from: number, size: number, seen: number) => {
    const beyond = seen / 2 - Math.min(size, seen) / 3;
    return clamp(at, from - beyond, from + size + beyond);
  };
  return {
    x: inside(camera.x, area.x, area.width, (view.width - view.inset) / scale),
    y: inside(camera.y, area.y, area.height, view.height / scale),
    scale,
  };
}

/** The whole area. */
export const overview = (view: View): Camera => ({
  x: area.x + area.width / 2,
  y: area.y + area.height / 2,
  scale: fittingScale(view),
});

/** Close enough to read, around a place. */
export const closeUp = (at: Point, view: View): Camera =>
  limited({ ...at, scale: Math.max(READABLE, fittingScale(view)) }, view);

export const toScreen = (p: Point, camera: Camera, view: View): Point => ({
  x: (p.x - camera.x) * camera.scale + (view.width - view.inset) / 2,
  y: (p.y - camera.y) * camera.scale + view.height / 2,
});

/** Zooms so that the place under the pointer stays there. */
export function zoomedAt(camera: Camera, view: View, pointer: Point, factor: number): Camera {
  const dx = pointer.x - (view.width - view.inset) / 2;
  const dy = pointer.y - view.height / 2;
  const { scale } = limited({ ...camera, scale: camera.scale * factor }, view);
  return limited(
    {
      x: camera.x + dx / camera.scale - dx / scale,
      y: camera.y + dy / camera.scale - dy / scale,
      scale,
    },
    view,
  );
}
