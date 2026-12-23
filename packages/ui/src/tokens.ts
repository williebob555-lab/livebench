/** Names of the colour tokens that canvas and WebGL code needs. */
export const canvasTokens = [
  'panel',
  'panel-raised',
  'panel-sunken',
  'line',
  'line-strong',
  'ink',
  'ink-2',
  'ink-3',
  'accent',
  'bench',
  'bench-grid',
  'bench-ink',
  'block',
  'block-line',
  'board',
  'board-edge',
  'board-hole',
  'board-ink',
  'wire-edge',
  'wire-core',
  'voltage-negative',
  'voltage-zero',
  'voltage-positive',
  'channel-1',
  'channel-2',
  'channel-3',
  'channel-4',
  'good',
  'caution',
  'danger',
] as const;

export type CanvasToken = (typeof canvasTokens)[number];
export type CanvasPalette = Record<CanvasToken, number>;

/**
 * Resolves tokens to 0xRRGGBB for the current theme. CSS cannot reach into a canvas, so call this
 * again when the theme changes.
 */
export function readCanvasPalette(element: Element = document.documentElement): CanvasPalette {
  const style = getComputedStyle(element);
  const context = new OffscreenCanvas(1, 1).getContext('2d', { willReadFrequently: true });
  if (!context) throw new Error('2D canvas is not available');
  const entries = canvasTokens.map((token) => {
    context.fillStyle = style.getPropertyValue(`--${token}`).trim();
    context.fillRect(0, 0, 1, 1);
    const [red = 0, green = 0, blue = 0] = context.getImageData(0, 0, 1, 1).data;
    return [token, (red << 16) | (green << 8) | blue] as const;
  });
  return Object.fromEntries(entries) as CanvasPalette;
}
