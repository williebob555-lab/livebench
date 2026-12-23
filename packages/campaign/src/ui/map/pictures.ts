import { catalog } from '@livebench/catalog';
import { drawPart, type Look, type Picture, packageLook, paintPart } from '@livebench/looks';
import type { PartPicture, Skill } from '../../model/types.ts';
import { buildLooks, chip } from './builds.ts';
import { pictureSize } from './layout.ts';

type Pen = CanvasRenderingContext2D;

/** The centre: where the power comes from. */
const source: PartPicture = { type: 'battery', preset: '9 V block' };
const SOURCE_SIZE = { x: 2.4, y: 1.8 };

export interface Sprite {
  /** In colour, with its shadow. */
  lit: HTMLCanvasElement;
  /** The same thing in the dark. */
  dark: HTMLCanvasElement;
  /** Size on the map, in grid units. The origin is in the middle. */
  width: number;
  height: number;
}

/** Resolutions in pixels per grid unit. Pictures are painted once for each and then scaled. */
const DETAILS = [32, 64, 128, 256];
const sprites = new Map<string, Sprite>();

export function spriteOf(skill: Skill | null, pixelsPerUnit: number): Sprite {
  const detail = DETAILS.find((d) => d >= pixelsPerUnit) ?? (DETAILS.at(-1) as number);
  const key = `${skill?.id ?? ''} ${detail}`;
  const known = sprites.get(key);
  if (known) return known;
  const half = skill ? pictureSize(skill) : SOURCE_SIZE;
  // Room for shadows, which fall to the lower right.
  const width = 2 * half.x + 1.2;
  const height = 2 * half.y + 1.2;
  const lit = canvasOf(width * detail, height * detail);
  const pen = lit.getContext('2d') as Pen;
  const { picture } = skill ?? { picture: [source] };
  const look =
    typeof picture === 'string'
      ? buildLooks[picture]
      : 'chip' in picture
        ? chipLook(picture.chip)
        : undefined;
  if (look) paintLook(pen, look, detail, { width, height, half });
  else if (Array.isArray(picture)) paintParts(pen, picture, detail, { width, height, half });
  const sprite = { lit, dark: darkened(lit), width, height };
  sprites.set(key, sprite);
  return sprite;
}

/** The bare chip, without the small board that brings out its legs on the bench. */
function chipLook(name: string): Look {
  const definition = catalog.get(name);
  const real = definition?.packageFor?.({});
  return (definition && real && packageLook(definition, real, {})) ?? chip(name);
}

function canvasOf(width: number, height: number): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = Math.ceil(width);
  canvas.height = Math.ceil(height);
  return canvas;
}

interface Place {
  width: number;
  height: number;
  half: { x: number; y: number };
}

function paintLook(pen: Pen, look: Look, detail: number, { width, height, half }: Place): void {
  const { extent } = look;
  const size = Math.min((2 * half.x) / extent.width, (2 * half.y) / extent.height);
  const { art, shadow } = paintPart(look, {}, size * detail);
  pen.save();
  pen.scale(size * detail, size * detail);
  pen.translate(width / 2 / size, height / 2 / size);
  const place = ({ canvas, extent: at }: Picture) =>
    pen.drawImage(canvas, at.x, at.y, at.width, at.height);
  place(shadow);
  place(art);
  pen.restore();
}

/** Two parts lie above each other. */
function paintParts(
  pen: Pen,
  parts: PartPicture[],
  detail: number,
  { width, height, half }: Place,
): void {
  const share = (2 * half.y) / parts.length;
  for (const [i, part] of parts.entries()) {
    const definition = catalog.get(part.type);
    if (!definition) throw new Error(`Unknown part type '${part.type}'`);
    const size = part.scale ?? 1;
    const box = { width: 2 * half.x * size * detail, height: share * 1.12 * size * detail };
    const middle = height / 2 + (i - (parts.length - 1) / 2) * share;
    pen.save();
    pen.translate((width / 2) * detail, middle * detail);
    if (part.turned) pen.rotate(Math.PI);
    pen.translate(-box.width / 2, -box.height / 2);
    drawPart(pen, definition, box, part.params, part.preset);
    pen.restore();
  }
}

/** Only a hint of the thing: its outline, a shade lighter than the bench. */
function darkened(lit: HTMLCanvasElement): HTMLCanvasElement {
  const canvas = canvasOf(lit.width, lit.height);
  const pen = canvas.getContext('2d') as Pen;
  pen.filter = 'grayscale(1) brightness(0.5)';
  pen.drawImage(lit, 0, 0);
  pen.filter = 'none';
  pen.globalCompositeOperation = 'source-atop';
  pen.fillStyle = 'rgb(38 44 54 / 0.72)';
  pen.fillRect(0, 0, canvas.width, canvas.height);
  return canvas;
}
