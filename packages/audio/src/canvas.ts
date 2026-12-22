/** Matches the canvas to its size on screen and clears it. Draw in CSS pixels afterwards. */
export function fitCanvas(context: CanvasRenderingContext2D, element: HTMLCanvasElement): void {
  const ratio = devicePixelRatio;
  const width = Math.round(element.clientWidth * ratio);
  const height = Math.round(element.clientHeight * ratio);
  if (element.width !== width) element.width = width;
  if (element.height !== height) element.height = height;
  context.setTransform(ratio, 0, 0, ratio, 0, 0);
  context.clearRect(0, 0, element.clientWidth, element.clientHeight);
}
