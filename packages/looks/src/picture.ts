import { effectiveParams, type ParamValue, type PartDefinition } from '@livebench/catalog';
import { Brush, type Extent, type Pen } from './light.ts';
import { Model, pixels, type Turn } from './model.ts';
import { type Look, lookOf } from './parts.ts';

export type { Turn };

/** The look of a part with these settings, or undefined if only its symbol makes sense. */
export function partLook(
  definition: PartDefinition,
  params: Record<string, ParamValue> = {},
  preset: string | undefined = definition.defaultPreset,
): Look | undefined {
  const values = effectiveParams(
    definition,
    preset === undefined ? { params } : { params, preset },
  );
  return lookOf(definition, values, preset);
}

/** Room around a part for its shadow, in grid units. */
export const shadowRoom = (height: number): number => 0.3 + 2.2 * height;

export function makeCanvas(extent: Extent, unit: number): { canvas: OffscreenCanvas; pen: Pen } {
  const canvas = new OffscreenCanvas(pixels(extent.width, unit), pixels(extent.height, unit));
  const pen = canvas.getContext('2d');
  if (!pen) throw new Error('2D canvas is not available');
  pen.setTransform(unit, 0, 0, unit, -extent.x * unit, -extent.y * unit);
  return { canvas, pen };
}

const grown = ({ x, y, width, height }: Extent, by: number): Extent => ({
  x: x - by,
  y: y - by,
  width: width + 2 * by,
  height: height + 2 * by,
});

/**
 * Grown to whole pixels. A picture that is squeezed from its pixels into a slightly smaller box
 * would change its size a little whenever it is painted again for another zoom.
 */
export const inPixels = ({ x, y, width, height }: Extent, unit: number): Extent => ({
  x,
  y,
  width: pixels(width, unit) / unit,
  height: pixels(height, unit) / unit,
});

/** The box that a turned part takes up around its origin. */
export function turnedExtent({ x, y, width, height }: Extent, turn: Turn): Extent {
  const side = turn.mirrored ? -1 : 1;
  const angle = ((turn.rotation ?? 0) * Math.PI) / 180;
  const cos = Math.round(Math.cos(angle));
  const sin = Math.round(Math.sin(angle));
  const corners = [
    [x, y],
    [x + width, y],
    [x, y + height],
    [x + width, y + height],
  ].map(([cx = 0, cy = 0]) => ({ x: side * cx * cos - cy * sin, y: side * cx * sin + cy * cos }));
  const xs = corners.map((corner) => corner.x);
  const ys = corners.map((corner) => corner.y);
  const left = Math.min(...xs);
  const top = Math.min(...ys);
  return { x: left, y: top, width: Math.max(...xs) - left, height: Math.max(...ys) - top };
}

export interface Picture {
  canvas: OffscreenCanvas | ImageBitmap;
  /** Where it goes, in grid units around the part's origin. */
  extent: Extent;
}

export interface PartPictures {
  art: Picture;
  shadow: Picture;
  moving?: Picture;
}

/** Paints a part and its shadow, turned as it lies on the bench, at `unit` pixels per grid unit. */
export function paintPart(look: Look, turn: Turn, unit: number): PartPictures {
  return look.build ? buildPart(look, turn, unit) : drawFlat(look, turn, unit);
}

/** Small pictures are made larger and then reduced, so that edges stay smooth. */
const FINE = 50;

function buildPart(look: Look, turn: Turn, unit: number): PartPictures {
  const fine = unit < FINE ? 2 : 1;
  const build = (extent: Extent, make: (model: Model) => void) => {
    const placed = inPixels(grown(turnedExtent(extent, turn), 0.08), unit);
    const model = new Model(placed, turn, unit * fine);
    make(model);
    return {
      model,
      picture: { canvas: reduced(model.render(), placed, unit, fine), extent: placed },
    };
  };
  const { model, picture: art } = build(look.extent, (model) => look.build?.(model));
  const coarse = fine * (unit > 40 ? 2 : 1);
  const extent = inPixels(grown(art.extent, shadowRoom(look.height)), (unit * fine) / coarse);
  const { moving } = look;
  return {
    art,
    shadow: { canvas: model.renderShadow(extent, coarse), extent },
    ...(moving && { moving: build(moving.extent, (piece) => moving.build(piece)).picture }),
  };
}

function reduced(
  canvas: OffscreenCanvas,
  extent: Extent,
  unit: number,
  fine: number,
): OffscreenCanvas {
  if (fine === 1) return canvas;
  const { canvas: small, pen } = makeCanvas(extent, unit);
  pen.imageSmoothingQuality = 'high';
  pen.drawImage(
    canvas,
    extent.x,
    extent.y,
    canvas.width / (unit * fine),
    canvas.height / (unit * fine),
  );
  return small;
}

function drawFlat(look: Look, turn: Turn, unit: number): PartPictures {
  const paint = (piece: Pick<Look, 'extent' | 'paint'>): Picture => {
    const extent = inPixels(grown(turnedExtent(piece.extent, turn), 0.08), unit);
    const { canvas, pen } = makeCanvas(extent, unit);
    pen.rotate(((turn.rotation ?? 0) * Math.PI) / 180);
    if (turn.mirrored) pen.scale(-1, 1);
    piece.paint?.(new Brush(pen, turn.rotation, turn.mirrored));
    return { canvas, extent };
  };
  const art = paint(look);
  const extent = inPixels(grown(art.extent, shadowRoom(look.height)), unit);
  const shadow = makeCanvas(extent, unit);
  const drawShadow = (blur: number, right: number, down: number, alpha: number) => {
    const { pen } = shadow;
    pen.save();
    pen.shadowColor = `rgb(0 0 0 / ${alpha})`;
    pen.shadowBlur = blur * unit;
    // The part itself is painted far outside, so that only its shadow arrives.
    const away = 1000 + extent.width;
    pen.shadowOffsetX = (away + right) * unit;
    pen.shadowOffsetY = down * unit;
    const { x, y, width, height } = art.extent;
    pen.drawImage(art.canvas, x - away, y, width, height);
    pen.restore();
  };
  const { height } = look;
  drawShadow(0.12 + 0.12 * height, 0.05, 0.09, 0.75);
  drawShadow(0.3 + 0.8 * height, 0.32 * height, 0.55 * height, 0.6);
  return {
    art,
    shadow: { canvas: shadow.canvas, extent },
  };
}

/**
 * Draws a part with its wire ends into a box of the given size in pixels, for lists, shops and
 * maps. Returns false if the part has no real shape, and then its symbol should be shown.
 */
export function drawPart(
  pen: CanvasRenderingContext2D,
  definition: PartDefinition,
  size: { width: number; height: number },
  params?: Record<string, ParamValue>,
  preset?: string,
): boolean {
  const look = partLook(definition, params, preset);
  if (!look) return false;
  const { unit } = fit(definition, look, size);
  placePart(pen, definition, look, size, paintPart(look, {}, unit));
  return true;
}

/** How large a part with its wire ends can be in a box, and where its origin comes to lie. */
export function fit(
  definition: PartDefinition,
  look: Look,
  size: { width: number; height: number },
) {
  const { bounds } = definition.symbol;
  const { extent } = look;
  const left = Math.min(bounds.x, extent.x) - 0.15;
  const top = Math.min(extent.y, ...definition.terminals.map(({ at }) => at.y)) - 0.25;
  const right = Math.max(bounds.x + bounds.width, extent.x + extent.width) + 0.35;
  const bottom =
    Math.max(extent.y + extent.height, ...definition.terminals.map(({ at }) => at.y)) + 0.55;
  const unit = Math.min(size.width / (right - left), size.height / (bottom - top));
  return {
    unit,
    x: size.width / 2 - (unit * (left + right)) / 2,
    y: size.height / 2 - (unit * (top + bottom)) / 2,
  };
}

/** Puts painted pictures of a part, and wires for its terminals, into a box. */
export function placePart(
  pen: CanvasRenderingContext2D,
  definition: PartDefinition,
  look: Look,
  size: { width: number; height: number },
  { art, shadow, moving }: PartPictures,
): void {
  const { unit, x, y } = fit(definition, look, size);
  pen.save();
  pen.translate(x, y);
  pen.scale(unit, unit);
  const place = ({ canvas, extent: at }: Picture) =>
    pen.drawImage(canvas, at.x, at.y, at.width, at.height);
  place(shadow);
  const brush = new Brush(pen);
  for (const conductor of look.hasLegs ? [] : (definition.symbol.conductors ?? [])) {
    const wire = new Path2D(conductor.d);
    brush.line(wire, '#0b0d10', 0.2);
    brush.line(wire, '#9aa2ab', 0.14);
    pen.save();
    pen.translate(-0.02, -0.03);
    brush.line(wire, '#e3e8ed', 0.045);
    pen.restore();
  }
  place(art);
  if (moving) {
    for (const at of look.moving?.at ?? [{ x: 0, y: 0 }]) {
      const { extent } = moving;
      place({ ...moving, extent: { ...extent, x: extent.x + at.x, y: extent.y + at.y } });
    }
  }
  pen.restore();
}
