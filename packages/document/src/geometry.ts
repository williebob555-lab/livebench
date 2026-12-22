import type { Catalog } from '@livebench/catalog';
import type { CircuitDocument, Endpoint, Part, Point, Rotation } from './types.ts';

/** Turns clockwise on screen, where y points down. */
export function rotatePoint({ x, y }: Point, rotation: Rotation): Point {
  switch (rotation) {
    case 0:
      return { x, y };
    case 90:
      return { x: -y || 0, y: x };
    case 180:
      return { x: -x || 0, y: -y || 0 };
    case 270:
      return { x: y, y: -x || 0 };
  }
}

/** From the part's own coordinates to the bench: mirror first, then rotate, then move. */
export function partToBench(part: Pick<Part, 'at' | 'rotation' | 'mirrored'>, point: Point): Point {
  const local = part.mirrored ? { x: -point.x || 0, y: point.y } : point;
  const turned = rotatePoint(local, part.rotation);
  return { x: turned.x + part.at.x, y: turned.y + part.at.y };
}

/** Where an endpoint sits on the bench, or undefined if it refers to something missing. */
export function endpointPosition(
  document: CircuitDocument,
  catalog: Catalog,
  endpoint: Endpoint,
): Point | undefined {
  if ('junction' in endpoint) return document.junctions[endpoint.junction]?.at;
  const part = document.parts[endpoint.part];
  const terminal = part && catalog.terminal(part.type, endpoint.terminal);
  return part && terminal ? partToBench(part, terminal.at) : undefined;
}
