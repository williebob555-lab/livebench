import { faceOf, type PartDefinition } from '@livebench/catalog';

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
