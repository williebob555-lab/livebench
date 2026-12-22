import type { Point } from '@livebench/catalog';
import { type FillInput, Graphics, type StrokeStyle } from 'pixi.js';
import type { Box } from '../wiring/geometry.ts';
import { DETAIL } from './polyline.ts';

/** Simple shapes in grid units, drawn finely enough to stay round at any zoom. */
export class Shapes {
  readonly graphics = new Graphics();

  constructor() {
    this.graphics.scale.set(1 / DETAIL);
  }

  clear(): this {
    this.graphics.clear();
    return this;
  }

  circle({ x, y }: Point, radius: number): this {
    this.graphics.circle(x * DETAIL, y * DETAIL, radius * DETAIL);
    return this;
  }

  box({ x, y, width, height }: Box, radius = 0): this {
    this.graphics.roundRect(
      x * DETAIL,
      y * DETAIL,
      width * DETAIL,
      height * DETAIL,
      radius * DETAIL,
    );
    return this;
  }

  line(points: readonly Point[]): this {
    points.forEach(({ x, y }, index) => {
      if (index === 0) this.graphics.moveTo(x * DETAIL, y * DETAIL);
      else this.graphics.lineTo(x * DETAIL, y * DETAIL);
    });
    return this;
  }

  fill(style: FillInput): this {
    this.graphics.fill(style);
    return this;
  }

  stroke({ width = 0, ...style }: StrokeStyle): this {
    this.graphics.stroke({ ...style, width: width * DETAIL });
    return this;
  }
}
