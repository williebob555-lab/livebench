import { GLYPHS } from './font.ts';

export const COLUMNS = 128;
export const ROWS = 64;
/** Of a letter. */
export const LETTER = { width: 8, height: 16 };

/** The dots of a small graphic display. Everything outside of it is left out. */
export class Lcd {
  readonly #dots = new Uint8Array(COLUMNS * ROWS);

  isOn = (x: number, y: number): boolean => this.#dots[y * COLUMNS + x] === 1;

  dot(x: number, y: number): void {
    const [column, row] = [Math.round(x), Math.round(y)];
    if (column < 0 || column >= COLUMNS || row < 0 || row >= ROWS) return;
    this.#dots[row * COLUMNS + column] = 1;
  }

  /** Writes with its upper left corner here. `size` makes every dot of a letter that much larger. */
  text(text: string, x: number, y: number, size = 1): void {
    [...text].forEach((letter, index) => {
      const glyph = GLYPHS.get(letter);
      if (!glyph) return;
      const left = x + index * LETTER.width * size;
      for (let row = 0; row < LETTER.height; row += 1) {
        const bits = Number.parseInt(glyph.slice(2 * row, 2 * row + 2), 16);
        for (let column = 0; column < LETTER.width; column += 1) {
          if (!(bits & (128 >> column))) continue;
          this.box(left + column * size, y + row * size, size, size);
        }
      }
    });
  }

  box(x: number, y: number, width: number, height: number): void {
    for (let row = 0; row < height; row += 1) {
      for (let column = 0; column < width; column += 1) this.dot(x + column, y + row);
    }
  }

  frame(x: number, y: number, width: number, height: number): void {
    this.box(x, y, width, 1);
    this.box(x, y + height - 1, width, 1);
    this.box(x, y, 1, height);
    this.box(x + width - 1, y, 1, height);
  }

  line(x0: number, y0: number, x1: number, y1: number): void {
    const steps = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0), 1);
    for (let step = 0; step <= steps; step += 1) {
      this.dot(x0 + ((x1 - x0) * step) / steps, y0 + ((y1 - y0) * step) / steps);
    }
  }

  /** A filled triangle that points from (x, y) by (dx, dy). */
  arrow(x: number, y: number, dx: number, dy: number, half: number): void {
    const length = Math.hypot(dx, dy);
    const [ux, uy] = [dx / length, dy / length];
    // In half steps, so that slanted ones have no gaps.
    for (let along = 0; along <= length; along += 0.5) {
      const wide = half * (1 - along / length);
      for (let across = -wide; across <= wide; across += 0.5) {
        this.dot(x + ux * along - uy * across, y + uy * along + ux * across);
      }
    }
  }
}

/** Pixels of the picture per dot. */
const DOT = 5;
/** Glass around the dots, in dots. */
const MARGIN = { x: 4.7, y: 7.6 };
export const PICTURE = {
  width: Math.round((COLUMNS + 2 * MARGIN.x) * DOT),
  height: Math.round((ROWS + 2 * MARGIN.y) * DOT),
};

/** Paints the display, or without one the glass while it is off. */
export function paintLcd(pen: CanvasRenderingContext2D, lcd: Lcd | null): void {
  const { width, height } = PICTURE;
  pen.fillStyle = lcd ? '#a5cf35' : '#56602a';
  pen.fillRect(0, 0, width, height);
  if (!lcd) return;
  const dots = (isOn: boolean, color: string) => {
    pen.fillStyle = color;
    for (let row = 0; row < ROWS; row += 1) {
      for (let column = 0; column < COLUMNS; column += 1) {
        if (lcd.isOn(column, row) !== isOn) continue;
        pen.fillRect((MARGIN.x + column) * DOT, (MARGIN.y + row) * DOT, DOT - 0.6, DOT - 0.6);
      }
    }
  };
  dots(false, '#9fc832');
  dots(true, '#1b260c');
}
