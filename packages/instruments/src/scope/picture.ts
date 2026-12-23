import type { ScopeMask, ScopeScreen } from '@livebench/protocol';
import { readCanvasPalette } from '@livebench/ui';
import { drawAnnotations, drawGraticule } from './overlay.ts';
import type { ScopeParams } from './params.ts';
import type { KeptTrace } from './storage.ts';
import { TraceRenderer } from './trace-renderer.ts';
import { keptTraces, toTraces } from './traces.ts';

/** Twice as sharp as the real display, however small the scope is on the bench. */
const WIDTH = 1600;
/** What lies over the traces only to help with using the scope. */
const LEFT_OUT = '.lb-lcd-menu, .lb-lcd-advice, .lb-drawing, canvas';

interface Shown {
  params: ScopeParams;
  screen: ScopeScreen | null;
  kept: KeptTrace | null;
  mask: ScopeMask | null;
}

/** The scope's display as a PNG file. */
export async function displayPicture(lcd: HTMLElement, shown: Shown): Promise<Uint8Array> {
  const box = lcd.getBoundingClientRect();
  const plot = lcd.querySelector('.lb-scope-plot')?.getBoundingClientRect();
  const canvas = new OffscreenCanvas(WIDTH, Math.round((WIDTH * box.height) / box.width));
  const context = canvas.getContext('2d');
  if (!context || !plot) throw new Error('The display cannot be drawn');
  context.fillStyle = '#000';
  context.fillRect(0, 0, canvas.width, canvas.height);

  const scale = WIDTH / box.width;
  const [left, top] = [(plot.left - box.left) * scale, (plot.top - box.top) * scale];
  const size = { width: Math.round(plot.width * scale), height: Math.round(plot.height * scale) };
  for (const { layer, alpha } of plotLayers(lcd, size, shown)) {
    context.globalAlpha = alpha;
    context.drawImage(layer, left, top);
  }
  context.globalAlpha = 1;
  context.scale(scale, scale);
  context.translate(-box.left, -box.top);
  // The bench may show the scope larger or smaller than its styles say.
  paint(lcd, context, box.width / lcd.offsetWidth);
  paintCursors(lcd, plot, context);
  const blob = await canvas.convertToBlob({ type: 'image/png' });
  return new Uint8Array(await blob.arrayBuffer());
}

/** Drawn again at the size of the picture, since the ones on the bench can be tiny. */
function plotLayers(
  lcd: HTMLElement,
  size: { width: number; height: number },
  { params, screen, kept, mask }: Shown,
) {
  const palette = readCanvasPalette(lcd);
  const layer = () => Object.assign(document.createElement('canvas'), size);
  const [grid, traces, notes] = [layer(), layer(), layer()];

  const renderer = new TraceRenderer(traces);
  const { height } = size;
  const columns = screen?.sweeps[0]?.channels.find(Boolean)?.length ?? 2 * size.width;
  const drawn = [
    ...keptTraces(params, kept, palette, height, columns / 2),
    ...toTraces(params, screen, palette, height),
  ];
  renderer.draw(drawn, size.width / 770);

  const draw = (canvas: HTMLCanvasElement, action: (context: CanvasRenderingContext2D) => void) => {
    const context = canvas.getContext('2d');
    if (!context) return;
    // Text takes its font from the element.
    canvas.hidden = true;
    lcd.append(canvas);
    action(context);
    canvas.remove();
  };
  draw(grid, (context) => drawGraticule({ context, ...size, palette }));
  draw(notes, (context) =>
    drawAnnotations({ context, ...size, palette }, params, screen, null, mask),
  );
  return [
    { layer: grid, alpha: 1 },
    { layer: traces, alpha: params.math === 'fft' ? 0.25 : 1 },
    { layer: notes, alpha: 1 },
  ];
}

/** Paints the boxes, symbols and text of an element, in the coordinates of the window. */
function paint(root: Element, context: OffscreenCanvasRenderingContext2D, zoom: number): void {
  for (const node of root.childNodes) {
    if (node instanceof Text) paintText(node, context, zoom);
    if (!(node instanceof Element) || node.matches(LEFT_OUT)) continue;
    const style = getComputedStyle(node);
    if (node instanceof SVGPathElement) {
      const matrix = node.getScreenCTM();
      if (!matrix) continue;
      context.save();
      context.transform(matrix.a, matrix.b, matrix.c, matrix.d, matrix.e, matrix.f);
      context.strokeStyle = style.stroke;
      context.lineWidth = Number.parseFloat(style.strokeWidth);
      context.stroke(new Path2D(node.getAttribute('d') ?? ''));
      context.restore();
      continue;
    }
    context.fillStyle = style.backgroundColor;
    context.fill(outline(node.getBoundingClientRect(), style.clipPath));
    paint(node, context, zoom);
  }
}

function paintText(text: Text, context: OffscreenCanvasRenderingContext2D, zoom: number): void {
  const parent = text.parentElement;
  if (!parent || !text.data.trim()) return;
  const range = document.createRange();
  range.selectNodeContents(text);
  const box = range.getBoundingClientRect();
  const { fontWeight, fontSize, fontFamily, letterSpacing, color } = getComputedStyle(parent);
  context.font = `${fontWeight} ${Number.parseFloat(fontSize) * zoom}px ${fontFamily}`;
  context.letterSpacing = `${(Number.parseFloat(letterSpacing) || 0) * zoom}px`;
  context.fillStyle = color;
  const { fontBoundingBoxAscent } = context.measureText(text.data);
  context.fillText(text.data.trim(), box.left, box.top + fontBoundingBoxAscent);
}

/** A box, or the arrow that a `clip-path: polygon()` cuts out of it. */
function outline({ left, top, width, height }: DOMRect, clipPath: string): Path2D {
  const path = new Path2D();
  const corners = /^polygon\((.*)\)$/.exec(clipPath)?.[1]?.split(',');
  if (!corners) {
    path.rect(left, top, width, height);
    return path;
  }
  for (const corner of corners) {
    const [x = 0, y = 0] = corner.trim().split(' ').map(Number.parseFloat);
    path.lineTo(left + (x / 100) * width, top + (y / 100) * height);
  }
  path.closePath();
  return path;
}

/** The dashed lines of the cursors, which only exist in the styles. */
function paintCursors(lcd: Element, plot: DOMRect, context: OffscreenCanvasRenderingContext2D) {
  const thin = plot.width / 770;
  context.strokeStyle = '#fff';
  context.lineWidth = thin;
  context.setLineDash([3 * thin, 3 * thin]);
  for (const cursor of lcd.querySelectorAll<HTMLElement>('.lb-scope-marker[data-kind^=cursor]')) {
    const { left, top } = cursor.getBoundingClientRect();
    context.beginPath();
    if (cursor.dataset.kind === 'cursor-time') {
      context.moveTo(left, plot.top);
      context.lineTo(left, plot.bottom);
    } else {
      context.moveTo(plot.left, top);
      context.lineTo(plot.right, top);
    }
    context.stroke();
  }
}
