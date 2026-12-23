import { faceOf, type PartDefinition } from '@livebench/catalog';
import type { ToolDisplay } from '@livebench/module';

/** Centre of a socket in the units of a drawing. The catalogue has it as fractions of the face. */
export function socketOn(
  definition: PartDefinition,
  { width, height }: { width: number; height: number },
  terminal: string,
  model?: string,
): { x: number; y: number } {
  const socket = faceOf(definition, model)?.sockets[terminal];
  if (!socket) throw new Error(`${definition.type} has no socket '${terminal}' on its face`);
  return { x: socket.at.x * width, y: socket.at.y * height };
}

/** A display given by its centre and size in the units of a drawing, as fractions of the face. */
export function displayOn(
  size: { width: number; height: number },
  [x, y, width, height]: readonly [x: number, y: number, width: number, height: number],
): ToolDisplay {
  return {
    x: (x - width / 2) / size.width,
    y: (y - height / 2) / size.height,
    width: width / size.width,
    height: height / size.height,
  };
}
