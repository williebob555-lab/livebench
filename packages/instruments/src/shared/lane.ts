import type { BusSymbol } from '@livebench/protocol';
import { type BusParams, wordings } from '../scope/bus.ts';

export const css = (color: number, alpha = 1) =>
  `rgb(${color >> 16} ${(color >> 8) & 255} ${color & 255} / ${alpha})`;

/** Behind a lane, so that traces do not disturb the text. */
export const LANE = 0x05070c;

/** Where a lane is drawn, in the units of the canvas. */
interface LaneSurface {
  context: CanvasRenderingContext2D;
  left: number;
  right: number;
  middle: number;
  /** Half the height of a box. */
  half: number;
  /** The size of a pixel of the instrument's display. */
  px: number;
  /** Of the line through the middle, where nothing is said. */
  color: number;
  ink: number;
}

/** A value and how long it lasts. */
export interface LaneBox {
  from: number;
  to: number;
  color: number;
  /** What it says, from the longest wording to the shortest. */
  wordings: string[];
}

/** Values that follow each other, one box for each, as wide as it lasts. */
export function drawLane(surface: LaneSurface, boxes: LaneBox[]): void {
  const { context, left, right, middle, half, px, color: line, ink } = surface;
  context.strokeStyle = css(line, 0.5);
  context.lineWidth = Math.max(1, px);
  context.beginPath();
  context.moveTo(left, middle);
  context.lineTo(right, middle);
  context.stroke();

  const { fontFamily } = getComputedStyle(context.canvas);
  const setSize = (size: number) => {
    context.font = `600 ${size * px}px ${fontFamily}`;
  };
  context.textAlign = 'center';
  context.textBaseline = 'middle';
  for (const { from, to, color, wordings } of boxes) {
    if (to - from < 5 * px) {
      // Too narrow for a box, or only a moment, such as the start of a message.
      context.fillStyle = css(color);
      context.fillRect((from + to) / 2 - px, middle - half, Math.max(2 * px, to - from), 2 * half);
      continue;
    }
    const slant = Math.min(5 * px, (to - from) / 3);
    context.beginPath();
    context.moveTo(from, middle);
    context.lineTo(from + slant, middle - half);
    context.lineTo(to - slant, middle - half);
    context.lineTo(to, middle);
    context.lineTo(to - slant, middle + half);
    context.lineTo(from + slant, middle + half);
    context.closePath();
    context.fillStyle = css(LANE);
    context.fill();
    context.fillStyle = css(color, 0.24);
    context.fill();
    context.strokeStyle = css(color);
    context.stroke();
    // The text stays readable while its box is only partly on the screen.
    const [start, end] = [Math.max(left, from), Math.min(right, to)];
    const room = end - start - 1.4 * slant;
    const fits = (text: string) => context.measureText(text).width <= room;
    setSize(14);
    let text = wordings.find(fits);
    if (!text) {
      setSize(11);
      text = wordings.find(fits);
    }
    if (!text) continue;
    context.fillStyle = css(ink);
    context.fillText(text, (start + end) / 2, middle + px);
  }
  context.textBaseline = 'alphabetic';
}

/** What was read from a serial line, for `drawLane`. */
export function symbolBoxes(
  symbols: BusSymbol[],
  p: Pick<BusParams, 'decodeProtocol' | 'decodeFormat'>,
  colors: { data: number; name: number; fault: number; other: number },
  toX: (t: number) => number,
): LaneBox[] {
  return (
    symbols
      // The start bit of a UART is part of the box of its byte.
      .filter(({ kind }) => kind !== 'start' || p.decodeProtocol !== 'uart')
      .map((symbol) => {
        const { kind, fault } = symbol;
        const names = kind === 'address' || kind === 'id';
        const color = kind === 'data' ? colors.data : names ? colors.name : colors.other;
        return {
          from: toX(symbol.from),
          to: toX(symbol.to),
          color: fault ? colors.fault : color,
          wordings: wordings(symbol, p.decodeFormat),
        };
      })
  );
}
