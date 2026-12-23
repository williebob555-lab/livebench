import type { PartDefinition } from '@livebench/catalog';
import { type Part, packageOf } from '@livebench/document';
import {
  type Extent,
  type Look,
  type PartPictures,
  type Picture,
  paintLater,
  paintPart,
  solderLook,
  wireEndLook,
} from '@livebench/looks';
import { ImageSource, Texture } from 'pixi.js';
import { paintedAt } from './scaling.ts';

export interface Placed {
  texture: Texture;
  extent: Extent;
}

export interface PartTextures {
  art: Placed;
  shadow: Placed;
  moving?: Placed;
}

/** Pixels per grid unit that parts are painted at, at least and at most. */
const COARSEST = 10;
const FINEST = 200;
/** Painted at once when nothing else is there yet. Takes a few milliseconds. */
const QUICK = 18;

/** Between two steps parts are only scaled. */
export const detailFor = (pixels: number): number => paintedAt(pixels, COARSEST, FINEST);

/** Appearances that no part has at the moment are kept for a while, because views are often remade. */
const SPARE = 60;

/** One appearance of a part. Parts that look the same share it. */
export class Appearance {
  textures: PartTextures;
  /** Pixels per grid unit of the present textures. */
  unit: number;
  users = 0;
  readonly #part: Part;
  readonly #listeners = new Set<() => void>();
  readonly #isPackage: boolean;
  readonly #finest: number;
  #wanted: number;

  constructor(look: Look, part: Part, isPackage: boolean) {
    this.#part = part;
    this.#isPackage = isPackage;
    this.unit = look.quick ?? QUICK;
    this.#wanted = this.unit;
    this.#finest = look.finest ?? Number.POSITIVE_INFINITY;
    this.textures = upload(paintPart(look, turnOf(part), this.unit));
  }

  /** Has finer textures painted in the background. The present ones stay until those are there. */
  want(needed: number): void {
    const unit = Math.min(needed, this.#finest);
    if (unit === this.#wanted) return;
    this.#wanted = unit;
    const { type, params, preset } = this.#part;
    paintLater(
      { type, params, preset, turn: turnOf(this.#part), unit, isPackage: this.#isPackage },
      { isUrgent: true, isWanted: () => this.#wanted === unit },
    ).then((pictures) => {
      if (!pictures || this.#wanted !== unit) return;
      const old = this.textures;
      this.textures = upload(pictures);
      this.unit = unit;
      for (const listener of this.#listeners) listener();
      release(old);
    });
  }

  /** Calls back whenever there are new textures. Returns how to stop. */
  use(listener: () => void): () => void {
    this.users += 1;
    this.#listeners.add(listener);
    return () => {
      if (!this.#listeners.delete(listener)) return;
      this.users -= 1;
      trim();
    };
  }

  destroy(): void {
    this.#wanted = -1;
    release(this.textures);
  }
}

const appearances = new Map<string, Appearance>();

export function appearanceOf(look: Look, definition: PartDefinition, part: Part): Appearance {
  const { params, preset, rotation, mirrored } = part;
  const isPackage = packageOf(part, definition) !== undefined;
  const key = JSON.stringify([definition.type, preset, params, rotation, mirrored, isPackage]);
  const appearance = appearances.get(key) ?? new Appearance(look, part, isPackage);
  // The most recently used ones are at the end.
  appearances.delete(key);
  appearances.set(key, appearance);
  return appearance;
}

function trim(): void {
  let spare = 0;
  for (const { users } of appearances.values()) if (users === 0) spare += 1;
  for (const [key, appearance] of appearances) {
    if (spare <= SPARE) return;
    if (appearance.users > 0) continue;
    appearance.destroy();
    appearances.delete(key);
    spare -= 1;
  }
}

const turnOf = ({ rotation, mirrored }: Part) => ({ rotation, mirrored });

const upload = ({ art, shadow, moving }: PartPictures): PartTextures => ({
  art: toTexture(art),
  shadow: toTexture(shadow),
  ...(moving && { moving: toTexture(moving) }),
});

const toTexture = ({ canvas, extent }: Picture): Placed => ({
  texture: new Texture({
    // Mipmaps keep fine lines from flickering while the picture is shown smaller than painted.
    source: new ImageSource({
      resource: canvas,
      scaleMode: 'linear',
      autoGenerateMipmaps: true,
    }),
  }),
  extent,
});

function release({ art, shadow, moving }: PartTextures): void {
  for (const placed of [art, shadow, moving]) placed?.texture.destroy(true);
}

const wireEnds = new Map<number, Placed>();

/** The bare end of a wire in a hole, for a wire that arrives in this direction, in degrees. */
export function wireEnd(rotation: number): Placed {
  let end = wireEnds.get(rotation);
  if (!end) {
    end = toTexture(paintPart(wireEndLook, { rotation }, 120).art);
    wireEnds.set(rotation, end);
  }
  return end;
}

const JOINTS = 5;
let joints: Placed[] | null = null;

/** Drops of solder. No two next to each other look the same. */
export function solderJoint(seed: number): Placed {
  joints ??= Array.from({ length: JOINTS }, (_, index) =>
    toTexture(paintPart(solderLook(index), {}, 90).art),
  );
  return joints[Math.abs(seed) % JOINTS] as Placed;
}
