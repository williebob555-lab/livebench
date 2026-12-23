import type { PartDefinition } from '@livebench/catalog';
import type { Part } from '@livebench/document';
import { type Extent, type Look, type Picture, paintPart } from '@livebench/looks';
import { CanvasSource, Texture } from 'pixi.js';

export interface Placed {
  texture: Texture;
  extent: Extent;
}

export interface PartTextures {
  art: Placed;
  shadow: Placed;
  moving?: Placed;
}

export interface Shared<T> {
  value: T;
  release(): void;
}

/** Pixels per grid unit that parts are painted at. Between two steps they are only scaled. */
const STEPS = [12, 18, 27, 40, 60, 90, 135, 200];

export const detailFor = (pixels: number): number =>
  STEPS.find((step) => step >= pixels) ?? (STEPS.at(-1) as number);

/** Pictures that no part uses at the moment are kept for a while, because views are often remade. */
const SPARE = 80;

interface Entry {
  textures: PartTextures;
  users: number;
}

const entries = new Map<string, Entry>();

/** The pictures of a part. Parts that look the same share them. */
export function partTextures(
  look: Look,
  definition: PartDefinition,
  { params, preset, rotation, mirrored }: Part,
  unit: number,
): Shared<PartTextures> {
  const key = JSON.stringify([definition.type, preset, params, rotation, mirrored, unit]);
  let entry = entries.get(key);
  if (entry) {
    // The most recently used ones are at the end.
    entries.delete(key);
  } else {
    const { art, shadow, moving } = paintPart(look, { rotation, mirrored }, unit);
    entry = {
      textures: {
        art: upload(art),
        shadow: upload(shadow),
        ...(moving && { moving: upload(moving) }),
      },
      users: 0,
    };
  }
  entries.set(key, entry);
  entry.users += 1;
  const used = entry;
  let isReleased = false;
  return {
    value: used.textures,
    release() {
      if (isReleased) return;
      isReleased = true;
      used.users -= 1;
      trim();
    },
  };
}

function trim(): void {
  let spare = 0;
  for (const { users } of entries.values()) if (users === 0) spare += 1;
  for (const [key, { users, textures }] of entries) {
    if (spare <= SPARE) return;
    if (users > 0) continue;
    for (const { texture } of [textures.art, textures.shadow, textures.moving ?? []].flat()) {
      texture.destroy(true);
    }
    entries.delete(key);
    spare -= 1;
  }
}

const upload = ({ canvas, extent }: Picture): Placed => ({
  texture: new Texture({ source: new CanvasSource({ resource: canvas, scaleMode: 'linear' }) }),
  extent,
});
