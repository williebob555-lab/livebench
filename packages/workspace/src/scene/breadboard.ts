import type { BoardDefinition, Point } from '@livebench/catalog';
import type { CanvasPalette } from '@livebench/ui';
import { Container, Graphics, Text } from 'pixi.js';
import type { Box } from '../wiring/geometry.ts';
import { DETAIL } from './polyline.ts';

const HOLE = 0.36;
const LABEL_PIXELS = 24;
const LABEL_UNITS = 0.52;

/** The board itself, in its own coordinates. Light falls on it from the upper left. */
export function drawBreadboard(
  board: BoardDefinition,
  bounds: Box,
  palette: CanvasPalette,
  /** Quarter turns are undone for the labels, so that they can always be read. */
  rotation: number,
): Container {
  const view = new Container();
  const shape = new Graphics();
  shape.scale.set(1 / DETAIL);
  const box = ({ x, y, width, height }: Box, radius: number) =>
    shape.roundRect(x * DETAIL, y * DETAIL, width * DETAIL, height * DETAIL, radius * DETAIL);
  const line = (from: Point, to: Point) =>
    shape.moveTo(from.x * DETAIL, from.y * DETAIL).lineTo(to.x * DETAIL, to.y * DETAIL);

  for (const grow of [0.55, 0.4, 0.25, 0.1]) {
    const shadow = {
      x: bounds.x - grow + 0.25,
      y: bounds.y - grow + 0.35,
      width: bounds.width + 2 * grow,
      height: bounds.height + 2 * grow,
    };
    box(shadow, 0.4 + grow).fill({ color: 0, alpha: 0.12 });
  }
  box(bounds, 0.4)
    .fill(palette.board)
    .stroke({ width: 0.08 * DETAIL, color: palette['board-edge'] });
  line(
    { x: bounds.x + 0.4, y: bounds.y + 0.08 },
    { x: bounds.x + bounds.width - 0.4, y: bounds.y + 0.08 },
  );
  shape.stroke({ width: 0.07 * DETAIL, color: 0xffffff, alpha: 0.18 });

  const { channel } = board;
  if (channel) {
    box(channel, 0).fill({ color: 0, alpha: 0.28 });
    line(channel, { x: channel.x + channel.width, y: channel.y });
    shape.stroke({ width: 0.08 * DETAIL, color: 0, alpha: 0.35 });
    line(
      { x: channel.x, y: channel.y + channel.height },
      { x: channel.x + channel.width, y: channel.y + channel.height },
    );
    shape.stroke({ width: 0.06 * DETAIL, color: 0xffffff, alpha: 0.14 });
  }

  for (const { sign, from, to } of board.rails) {
    line(from, to).stroke({ width: 0.1 * DETAIL, color: sign === 'plus' ? 0xc0504d : 0x4a78b5 });
  }
  for (const { at } of board.holes) {
    const half = HOLE / 2;
    box({ x: at.x - half, y: at.y - half, width: HOLE, height: HOLE }, 0.06).fill(
      palette['board-hole'],
    );
    // The lower right edges of a hole face the light.
    line({ x: at.x - half, y: at.y + half }, { x: at.x + half, y: at.y + half });
    line({ x: at.x + half, y: at.y + half }, { x: at.x + half, y: at.y - half });
    shape.stroke({ width: 0.045 * DETAIL, color: 0xffffff, alpha: 0.2 });
  }
  view.addChild(shape);

  for (const { text, at } of board.labels) {
    const label = new Text({
      autoGenerateMipmaps: true,
      text,
      style: {
        fontFamily: '"Segoe UI", "Inter Variable", system-ui, sans-serif',
        fontSize: LABEL_PIXELS,
        fill: palette['board-ink'],
      },
      anchor: 0.5,
    });
    label.position.set(at.x, at.y);
    label.scale.set(LABEL_UNITS / LABEL_PIXELS);
    label.angle = -rotation;
    view.addChild(label);
  }
  return view;
}
