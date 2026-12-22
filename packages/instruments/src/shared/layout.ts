import type { PartDefinition } from '@livebench/catalog';

/** Centre of a socket in the units of a drawing. The catalogue has it as fractions of the face. */
export function socketOn(
  { face, type }: PartDefinition,
  { width, height }: { width: number; height: number },
  terminal: string,
): { x: number; y: number } {
  const socket = face?.sockets[terminal];
  if (!socket) throw new Error(`${type} has no socket '${terminal}' on its face`);
  return { x: socket.at.x * width, y: socket.at.y * height };
}
