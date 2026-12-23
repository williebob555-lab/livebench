import { catalog } from '@livebench/catalog';
import {
  fit,
  type Look,
  type PartPictures,
  packageLook,
  paintLater,
  paintPart,
  partLook,
  placePart,
} from '@livebench/looks';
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
/** By skill and detail. */
const sprites = new Map<string, Map<number, Sprite>>();
/** The detail that was asked for last, by skill. */
const wanted = new Map<string, number>();

/** The picture that is painted, or is being painted, for a skill at a detail. */
const requested = new Set<string>();

/**
 * The picture of a skill, or of the source. Pictures are painted beside the page, so that zooming
 * never waits for them: until the right one is there, the closest other one is used, if any.
 */
export function spriteOf(skill: Skill | null, pixelsPerUnit: number): Sprite | undefined {
  const detail = DETAILS.find((d) => d >= pixelsPerUnit) ?? (DETAILS.at(-1) as number);
  const id = skill?.id ?? '';
  const known = sprites.get(id);
  wanted.set(id, detail);
  if (!requested.has(`${id} ${detail}`)) {
    requested.add(`${id} ${detail}`);
    wanted.set(id, detail);
    paintSprite(skill, detail, () => wanted.get(id) === detail).then((sprite) => {
      if (sprite) sprites.set(id, new Map(sprites.get(id)).set(detail, sprite));
      // Given up because another detail was wanted. It can be asked for again.
      else if (wanted.get(id) !== detail) requested.delete(`${id} ${detail}`);
    });
  }
  if (!known) return undefined;
  const closest = [...known.keys()].toSorted(
    (a, b) => Math.abs(Math.log(a / detail)) - Math.abs(Math.log(b / detail)),
  )[0] as number;
  return known.get(closest);
}

async function paintSprite(
  skill: Skill | null,
  detail: number,
  isWanted: () => boolean,
): Promise<Sprite | undefined> {
  const half = skill ? pictureSize(skill) : SOURCE_SIZE;
  // Room for shadows, which fall to the lower right.
  const width = 2 * half.x + 1.2;
  const height = 2 * half.y + 1.2;
  const lit = canvasOf(width * detail, height * detail);
  const pen = lit.getContext('2d') as Pen;
  const { picture } = skill ?? { picture: [source] };
  const place = { width, height, half };
  const painted =
    typeof picture === 'string'
      ? await paintLook(pen, buildLooks[picture], detail, place)
      : 'chip' in picture
        ? await paintChip(pen, picture.chip, detail, place, isWanted)
        : await paintParts(pen, picture, detail, place, isWanted);
  return painted ? { lit, dark: darkened(lit), width, height } : undefined;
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

type Painted = (size: number) => Promise<PartPictures | undefined> | PartPictures;

async function paintLook(
  pen: Pen,
  look: Look,
  detail: number,
  { width, height, half }: Place,
  paint: Painted = (unit) => paintPart(look, {}, unit),
): Promise<boolean> {
  const { extent } = look;
  const size = Math.min((2 * half.x) / extent.width, (2 * half.y) / extent.height);
  const pictures = await paint(size * detail);
  if (!pictures) return false;
  pen.save();
  pen.scale(size * detail, size * detail);
  pen.translate(width / 2 / size, height / 2 / size);
  for (const { canvas, extent: at } of [pictures.shadow, pictures.art]) {
    pen.drawImage(canvas, at.x, at.y, at.width, at.height);
  }
  pen.restore();
  return true;
}

/** The bare chip, without the small board that brings out its legs on the bench. */
function paintChip(
  pen: Pen,
  type: string,
  detail: number,
  place: Place,
  isWanted: () => boolean,
): Promise<boolean> {
  const definition = catalog.get(type);
  const real = definition?.packageFor?.({});
  const look = definition && real && packageLook(definition, real, {});
  if (!look) return paintLook(pen, chip(type), detail, place);
  return paintLook(pen, look, detail, place, (unit) =>
    paintLater({ type, params: {}, turn: {}, isPackage: true, unit }, { isWanted }),
  );
}

/** Two parts lie above each other. */
async function paintParts(
  pen: Pen,
  parts: PartPicture[],
  detail: number,
  { width, height, half }: Place,
  isWanted: () => boolean,
): Promise<boolean> {
  const share = (2 * half.y) / parts.length;
  const jobs = parts.map(async (part) => {
    const definition = catalog.get(part.type);
    if (!definition) throw new Error(`Unknown part type '${part.type}'`);
    const { params = {}, preset = definition.defaultPreset, scale = 1 } = part;
    const look = partLook(definition, params, preset);
    if (!look) throw new Error(`'${part.type}' has no look`);
    const box = { width: 2 * half.x * scale * detail, height: share * 1.12 * scale * detail };
    const { unit } = fit(definition, look, box);
    const pictures = await paintLater(
      { type: part.type, params, preset, turn: {}, unit },
      { isWanted },
    );
    return { part, definition, look, box, pictures };
  });
  for (const [i, { part, definition, look, box, pictures }] of (
    await Promise.all(jobs)
  ).entries()) {
    if (!pictures) return false;
    const middle = height / 2 + (i - (parts.length - 1) / 2) * share;
    pen.save();
    pen.translate((width / 2) * detail, middle * detail);
    if (part.turned) pen.rotate(Math.PI);
    pen.translate(-box.width / 2, -box.height / 2);
    placePart(pen, definition, look, box, pictures);
    pen.restore();
  }
  return true;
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
