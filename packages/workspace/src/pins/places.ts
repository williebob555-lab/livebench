import type { Point } from '@livebench/catalog';
import type { Corner } from '@livebench/module';
import type { Box } from '../wiring/geometry.ts';

/** The corner of the area that a point is nearest to. */
export function cornerAt(at: Point, area: Box): Corner {
  const vertical = at.y < area.y + area.height / 2 ? 'top' : 'bottom';
  const horizontal = at.x < area.x + area.width / 2 ? 'left' : 'right';
  return `${vertical}-${horizontal}`;
}

/**
 * Which card of a corner one dropped at this height comes before, or null for behind all. The first
 * card is the one at the edge of the bench, so at the bottom they are listed from below.
 */
export function placeIn(
  corner: Corner,
  y: number,
  cards: readonly { id: string; box: Box }[],
): string | null {
  const isTop = corner.startsWith('top');
  const next = cards.find(({ box }) => {
    const middle = box.y + box.height / 2;
    return isTop ? y < middle : y > middle;
  });
  return next?.id ?? null;
}

/** The corner that an arrow key leads to, if there is one that way. */
export function neighbour(corner: Corner, key: string): Corner | null {
  const [vertical, horizontal] = corner.split('-') as ['top' | 'bottom', 'left' | 'right'];
  switch (key) {
    case 'ArrowUp':
      return vertical === 'bottom' ? `top-${horizontal}` : null;
    case 'ArrowDown':
      return vertical === 'top' ? `bottom-${horizontal}` : null;
    case 'ArrowLeft':
      return horizontal === 'right' ? `${vertical}-left` : null;
    case 'ArrowRight':
      return horizontal === 'left' ? `${vertical}-right` : null;
    default:
      return null;
  }
}
