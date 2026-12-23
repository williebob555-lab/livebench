import { TextureStyle } from 'pixi.js';

// While the bench is zoomed out, pictures of parts are shown much smaller than they were painted.
// Half as large copies keep them from flickering then. Pixi would blend these in as soon as
// something is only a little smaller, which makes it soft. So the nearest copy is used instead.
// Texts have no such copies: Pixi used them for some names that did not need them.
TextureStyle.defaultOptions.mipmapFilter = 'nearest';

/** How many times more pixels each step has than the one before. */
const STEP = 1.25;
/** Things rarely lie on whole pixels, so they are only sharp if they are painted a little finer. */
const FINER = 1.12;

/**
 * The pixels to paint with so that something is sharp when it is shown with this many: always a
 * little more, but less than 1.41 times as many, where its half as large copy would be used.
 */
export function paintedAt(pixels: number, least: number, most: number): number {
  const step = STEP ** Math.ceil(Math.log(pixels * FINER) / Math.log(STEP) - 1e-6);
  return Math.min(most, Math.max(least, step));
}
