/// <reference lib="webworker" />

import interUrl from '@fontsource-variable/inter/files/inter-latin-wght-normal.woff2?url';
import { catalog, effectiveParams } from '@livebench/catalog';
import type { PaintJob, PaintResult } from './painter.ts';
import { packageLook } from './parts.ts';
import { type Picture, paintPart, partLook } from './picture.ts';

const worker = self as unknown as DedicatedWorkerGlobalScope;

// A worker does not see the fonts of the page.
const font = new FontFace('Inter Variable', `url(${interUrl})`, { weight: '100 900' });
worker.fonts.add(font);
const ready = font
  .load()
  .catch((error) => console.warn('Parts are printed in another font', error));

worker.onmessage = async ({ data }: MessageEvent<PaintJob>) => {
  await ready;
  const { id, type, params, preset, turn, unit, isPackage } = data;
  const definition = catalog.get(type);
  const values = definition && effectiveParams(definition, { params, ...(preset && { preset }) });
  const real = isPackage && values ? definition.packageFor?.(values, preset) : undefined;
  const look =
    definition && real
      ? packageLook(definition, real, values ?? params, preset)
      : definition && partLook(definition, params, preset);
  if (!look) {
    worker.postMessage({ id } satisfies PaintResult);
    return;
  }
  const { art, shadow, moving } = paintPart(look, turn, unit);
  const packed = ({ canvas, extent }: Picture) => ({
    canvas: canvas instanceof OffscreenCanvas ? canvas.transferToImageBitmap() : canvas,
    extent,
  });
  const pictures = {
    art: packed(art),
    shadow: packed(shadow),
    ...(moving && { moving: packed(moving) }),
  };
  worker.postMessage(
    { id, pictures } satisfies PaintResult,
    [pictures.art, pictures.shadow, pictures.moving ?? []].flat().map(({ canvas }) => canvas),
  );
};
