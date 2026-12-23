import type { Point } from '@livebench/catalog';
import { Container, Sprite, Texture } from 'pixi.js';

const MOST = 140;
/** Seconds a puff lasts. */
const LIFE = 2.6;
const PIXELS = 64;
/** Seconds that the spark lasts with which a part breaks. */
const SPARK = 0.28;

interface Puff {
  sprite: Sprite;
  age: number;
  from: Point;
  drift: number;
  rise: number;
  size: number;
  strength: number;
}

/**
 * Smoke from parts that burn. It follows the time of the simulation: it stands still while that is
 * stopped, and goes back into the part when time runs backwards.
 */
export class SmokeLayer {
  readonly container = new Container();
  readonly #puffs: Puff[] = [];
  readonly #texture = puffTexture();
  readonly #sparks: { sprite: Sprite; age: number }[] = [];
  readonly #owed = new Map<string, number>();
  #tint = 0xc4c8ce;

  setTheme(dark: boolean): void {
    this.#tint = dark ? 0xc4c8ce : 0x555a63;
  }

  /** Lets a part smoke, with so many puffs a second. */
  smoulder(id: string, at: Point, rate: number, seconds: number): void {
    const owed = (this.#owed.get(id) ?? 0) + rate * seconds;
    const count = Math.floor(owed);
    this.#owed.set(id, owed - count);
    for (let index = 0; index < count; index += 1) this.#puff(at, 0.75);
  }

  /** The cloud at the moment a part breaks. */
  burst(at: Point): void {
    const sprite = new Sprite({ texture: this.#texture, anchor: 0.5, tint: 0xffb765 });
    sprite.position.set(at.x, at.y);
    sprite.blendMode = 'add';
    this.container.addChild(sprite);
    this.#sparks.push({ sprite, age: 0 });
    for (let index = 0; index < 22; index += 1) this.#puff(at, 1);
  }

  #puff(at: Point, strength: number): void {
    if (this.#puffs.length >= MOST) return;
    const sprite = new Sprite(this.#texture);
    sprite.anchor.set(0.5);
    sprite.tint = this.#tint;
    sprite.rotation = Math.random() * 2 * Math.PI;
    this.container.addChild(sprite);
    const away = Math.random() - 0.5;
    this.#puffs.push({
      sprite,
      age: Math.random() * 0.1,
      from: { x: at.x + away * 1.1, y: at.y + (Math.random() - 0.5) * 0.4 },
      drift: away * 1.6 + 0.3,
      rise: (2.4 + Math.random() * 2) * (0.7 + 0.5 * strength),
      size: (1.1 + Math.random() * 0.8) * (0.7 + 0.5 * strength),
      strength: strength * (0.6 + 0.4 * Math.random()),
    });
  }

  /** Moves on by some seconds, or back by negative ones. */
  update(seconds: number): void {
    for (let index = this.#puffs.length - 1; index >= 0; index -= 1) {
      const puff = this.#puffs[index] as Puff;
      puff.age += seconds;
      const t = puff.age / LIFE;
      if (t >= 1 || t < 0) {
        puff.sprite.destroy();
        this.#puffs.splice(index, 1);
        continue;
      }
      // Hot air rises fast at first, then the smoke spreads and thins out.
      const height = puff.rise * (1 - (1 - t) ** 1.8);
      const sway = 0.22 * Math.sin(3.2 * puff.age + puff.drift * 9) * t;
      puff.sprite.position.set(puff.from.x + puff.drift * t + sway, puff.from.y - height);
      puff.sprite.scale.set((puff.size * (0.45 + 1.5 * t)) / PIXELS);
      puff.sprite.alpha = 0.6 * puff.strength * Math.min(1, t * 9) * (1 - t) ** 1.4;
    }
    for (let index = this.#sparks.length - 1; index >= 0; index -= 1) {
      const spark = this.#sparks[index] as { sprite: Sprite; age: number };
      spark.age += seconds;
      const t = spark.age / SPARK;
      if (t >= 1 || t < 0) {
        spark.sprite.destroy();
        this.#sparks.splice(index, 1);
        continue;
      }
      spark.sprite.scale.set((3 + 2.5 * t) / PIXELS);
      spark.sprite.alpha = (1 - t) ** 2;
    }
  }

  clear(): void {
    for (const { sprite } of this.#sparks) sprite.destroy();
    this.#sparks.length = 0;
    for (const { sprite } of this.#puffs) sprite.destroy();
    this.#puffs.length = 0;
    this.#owed.clear();
  }

  get isEmpty(): boolean {
    return this.#puffs.length + this.#sparks.length === 0;
  }
}

/** A soft, slightly uneven ball. */
function puffTexture(): Texture {
  const canvas = document.createElement('canvas');
  canvas.width = PIXELS;
  canvas.height = PIXELS;
  const pen = canvas.getContext('2d');
  if (!pen) return Texture.WHITE;
  const lumps = [
    [32, 32, 30, 0.55],
    [24, 27, 17, 0.35],
    [41, 29, 15, 0.3],
    [34, 42, 16, 0.3],
  ] as const;
  for (const [x, y, radius, alpha] of lumps) {
    const gradient = pen.createRadialGradient(x, y, 0, x, y, radius);
    gradient.addColorStop(0, `rgba(255,255,255,${alpha})`);
    gradient.addColorStop(0.5, `rgba(255,255,255,${alpha * 0.45})`);
    gradient.addColorStop(1, 'rgba(255,255,255,0)');
    pen.fillStyle = gradient;
    pen.fillRect(0, 0, PIXELS, PIXELS);
  }
  return Texture.from(canvas);
}
