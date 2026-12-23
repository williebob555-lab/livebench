import type { BoardDefinition, PartDefinition, Point, SymbolDefinition } from '@livebench/catalog';
import { type Part, packageOf, partToBench } from '@livebench/document';
import type { CanvasPalette } from '@livebench/ui';
import { Container, FillGradient, Graphics, GraphicsPath, Matrix, Text } from 'pixi.js';
import { labelLines } from '../labels.ts';
import { type Box, partBox, symbolOf } from '../wiring/geometry.ts';
import { drawBreadboard } from './breadboard.ts';
import { DETAIL, flattenPath, roundCorners } from './polyline.ts';
import type { Ribbon } from './ribbons.ts';

const WEIGHT = { fine: 0.06, normal: 0.1, heavy: 0.17 };
/** The same faces as --font-ui, which a canvas cannot read. */
export const FONT = '"Segoe UI", "Inter Variable", system-ui, sans-serif';
/** Corner radius of a part's body, 8 px at normal size. */
const CORNER = 0.32;
/** Font size the text is laid out at, and its height in grid units. */
const TEXT_PIXELS = 16;
const TEXT_UNITS = 0.62;

/** In °C. */
const HOT_FROM = 45;
const HOT_FULL = 150;

export interface Conducting {
  ribbon: Ribbon;
  from: string;
  to: string | undefined;
}

/** What the readings say about a part, as far as it can be seen on the bench. */
export interface PartCondition {
  temperature: number;
  damage: number;
  light: number;
}

/** One part on the bench. Made again whenever the part changes in the document. */
export class PartView {
  readonly part: Part;
  readonly definition: PartDefinition;
  readonly box: Box;
  readonly conductors: Conducting[];
  /** Drawn under the wires. */
  readonly body = new Container();
  readonly heat = new Graphics();
  /** Drawn over the wires, and added to what is behind it. */
  readonly light = new Graphics();
  /** Upright text and marks, drawn on top. */
  readonly text = new Container();
  readonly #texts: Text[] = [];
  readonly #warning = new Graphics();
  readonly #temperature: Text;
  readonly #palette: CanvasPalette;

  /** For symbols with moving parts: whether they are shown in their second position. */
  readonly isOn: boolean;

  constructor(part: Part, definition: PartDefinition, palette: CanvasPalette, isOn = false) {
    this.part = part;
    this.isOn = isOn;
    this.definition = definition;
    this.#palette = palette;
    this.box = partBox(part, definition);
    const symbol = symbolOf(definition, part);

    const moving = (isOn ? symbol.states?.on : symbol.states?.off) ?? [];
    this.conductors = [...(symbol.conductors ?? []), ...moving].map((conductor) => ({
      ribbon: {
        points: roundCorners(flattenPath(conductor.d), 0.09).map((point) =>
          partToBench(part, point),
        ),
      },
      from: conductor.from,
      to: conductor.to,
    }));
    if (definition.board) this.#drawBoard(definition.board);
    else this.#drawBody(symbol);
    this.#drawHeat();
    this.#drawLight(symbol);

    for (const mark of symbol.marks ?? []) {
      this.#addText(mark.text, partToBench(part, mark.at), { color: palette['bench-ink'] });
    }
    if (definition.simulation.kind !== 'ground' && !definition.board) this.#addLabel();
    this.#temperature = this.#addText(
      '',
      { x: this.box.x + this.box.width / 2, y: this.box.y },
      {
        color: palette.caution,
        anchor: { x: 0.5, y: 2.2 },
      },
    );
    this.#drawWarning();
  }

  #drawBoard(board: BoardDefinition): void {
    const { at, rotation } = this.part;
    const view = drawBreadboard(board, this.definition.symbol.bounds, this.#palette, rotation);
    view.position.set(at.x, at.y);
    view.angle = rotation;
    this.body.addChild(view);
  }

  #drawBody(symbol: SymbolDefinition): void {
    const { at, rotation, mirrored } = this.part;
    const graphics = new Graphics();
    const palette = this.#palette;
    if (this.definition.simulation.kind !== 'ground' && !packageOf(this.part, this.definition)) {
      const { x, y, width, height } = symbol.bounds;
      const card = (grow: number, drop: number) =>
        graphics.roundRect(
          (x - grow) * DETAIL,
          (y - grow + drop) * DETAIL,
          (width + 2 * grow) * DETAIL,
          (height + 2 * grow) * DETAIL,
          (CORNER + grow) * DETAIL,
        );
      for (const grow of [0.24, 0.16, 0.08]) card(grow, 0.12).fill({ color: 0, alpha: 0.09 });
      card(0, 0)
        .fill(palette.block)
        .stroke({ width: WEIGHT.fine * DETAIL, color: palette['block-line'] });
    }
    const real = packageOf(this.part, this.definition);
    for (const pin of real ? (real.legs ?? Object.values(real.terminals)) : []) {
      graphics
        .roundRect(
          (pin.x - 0.16) * DETAIL,
          (pin.y - 0.24) * DETAIL,
          0.32 * DETAIL,
          0.48 * DETAIL,
          3,
        )
        .fill(0xb9bfc8)
        .stroke({ width: 0.04 * DETAIL, color: 0x5a6069 });
    }
    for (const stroke of symbol.strokes ?? []) {
      const path = new GraphicsPath(stroke.d).transform(new Matrix().scale(DETAIL, DETAIL));
      graphics.path(path);
      if (stroke.fill) {
        graphics.fill(stroke.fill === 'solid' ? palette['bench-ink'] : palette.block);
        graphics.path(path);
      }
      graphics.stroke({
        width: WEIGHT[stroke.weight ?? 'normal'] * DETAIL,
        color: palette['bench-ink'],
        cap: 'round',
        join: 'round',
      });
    }
    graphics.position.set(at.x, at.y);
    graphics.angle = rotation;
    graphics.scale.set((mirrored ? -1 : 1) / DETAIL, 1 / DETAIL);
    this.body.addChild(graphics);
  }

  #drawHeat(): void {
    const { x, y, width, height } = this.box;
    const radius = 1.3 + Math.max(width, height) / 2;
    const gradient = new FillGradient({
      type: 'radial',
      center: { x: 0.5, y: 0.5 },
      innerRadius: 0,
      outerCenter: { x: 0.5, y: 0.5 },
      outerRadius: 0.5,
      colorStops: [
        { offset: 0, color: 'rgba(255,255,255,0.9)' },
        { offset: 0.45, color: 'rgba(255,255,255,0.45)' },
        { offset: 1, color: 'rgba(255,255,255,0)' },
      ],
    });
    this.heat.circle(0, 0, radius * DETAIL).fill(gradient);
    this.heat.position.set(x + width / 2, y + height / 2);
    this.heat.scale.set(1 / DETAIL, (0.5 + 0.5 * Math.min(1, (height + 2) / (width + 2))) / DETAIL);
    this.heat.visible = false;
  }

  #drawLight(symbol: SymbolDefinition): void {
    this.light.visible = false;
    if (!symbol.light) return;
    const { at, radius, color } = symbol.light;
    const centre = partToBench(this.part, at);
    const gradient = new FillGradient({
      type: 'radial',
      center: { x: 0.5, y: 0.5 },
      innerRadius: 0,
      outerCenter: { x: 0.5, y: 0.5 },
      outerRadius: 0.5,
      colorStops: [
        { offset: 0, color: '#ffffff' },
        { offset: 0.16, color },
        { offset: 0.4, color: `${color}55` },
        { offset: 1, color: `${color}00` },
      ],
    });
    this.light.circle(0, 0, radius * DETAIL).fill(gradient);
    this.light.position.set(centre.x, centre.y);
    this.light.scale.set(1 / DETAIL);
  }

  #addLabel(): void {
    const { box, part, definition } = this;
    const lines = labelLines(part, definition);
    const palette = this.#palette;
    const colors = [palette['bench-ink'], palette['ink-2']];
    const isLarge = box.width >= 4 && box.height >= 4;
    const beside = !isLarge && box.height > box.width;
    lines.forEach((line, index) => {
      const middle = box.y + box.height / 2;
      const at = isLarge
        ? // Large parts have terminals above and below, near the middle or the right.
          { x: box.x, y: index === 0 ? box.y - 0.6 : box.y + box.height + 0.6 }
        : beside
          ? {
              x: box.x + box.width + 0.5,
              y: middle + (index - (lines.length - 1) / 2) * 0.8,
            }
          : { x: box.x + box.width / 2, y: box.y - 0.6 - (lines.length - 1 - index) * 0.8 };
      this.#addText(line, at, {
        color: colors[index] ?? palette['ink-2'],
        weight: index === 0 ? '650' : '400',
        anchor: { x: isLarge || beside ? 0 : 0.5, y: 0.5 },
      });
    });
  }

  #addText(
    text: string,
    at: Point,
    options: { color: number; weight?: string; anchor?: Point },
  ): Text {
    const view = new Text({
      text,
      style: {
        fontFamily: FONT,
        fontSize: TEXT_PIXELS,
        fontWeight: (options.weight ?? '550') as '400',
        fill: options.color,
      },
      anchor: options.anchor ?? { x: 0.5, y: 0.5 },
    });
    view.position.set(at.x, at.y);
    view.scale.set(TEXT_UNITS / TEXT_PIXELS);
    this.#texts.push(view);
    this.text.addChild(view);
    return view;
  }

  #drawWarning(): void {
    const { box } = this;
    const palette = this.#palette;
    this.#warning
      .circle(0, 0, 0.5 * DETAIL)
      .fill(palette.danger)
      .moveTo(-0.18 * DETAIL, -0.18 * DETAIL)
      .lineTo(0.18 * DETAIL, 0.18 * DETAIL)
      .moveTo(0.18 * DETAIL, -0.18 * DETAIL)
      .lineTo(-0.18 * DETAIL, 0.18 * DETAIL)
      .stroke({ width: 0.12 * DETAIL, color: palette.bench, cap: 'round' });
    this.#warning.position.set(box.x + box.width, box.y);
    this.#warning.scale.set(1 / DETAIL);
    this.#warning.visible = false;
    this.text.addChild(this.#warning);
  }

  /** Text is drawn as an image, so it needs more pixels when it is shown larger. */
  setResolution(resolution: number): void {
    for (const text of this.#texts) text.resolution = resolution;
  }

  setLabelsVisible(visible: boolean): void {
    for (const text of this.#texts) text.visible = visible;
  }

  setCondition(condition: PartCondition | null, showHeat: boolean): void {
    const temperature = condition?.temperature ?? 0;
    const heat = Math.min(1, Math.max(0, (temperature - HOT_FROM) / (HOT_FULL - HOT_FROM)));
    this.heat.visible = showHeat && heat > 0;
    this.heat.alpha = 0.25 + 0.65 * heat;
    this.heat.tint = heat < 0.5 ? this.#palette.danger : this.#palette.caution;
    const shown = this.heat.visible ? `${Math.round(temperature)}\u202f°C` : '';
    if (this.#temperature.text !== shown) this.#temperature.text = shown;

    const damage = condition?.damage ?? 0;
    this.#warning.visible = damage >= 1;
    this.body.alpha = damage >= 1 ? 0.45 : 1;

    const light = Math.min(1, condition?.light ?? 0);
    this.light.visible = light > 0.003;
    // Eyes respond roughly to the cube root of light, so a dim LED is clearly visible.
    this.light.alpha = Math.cbrt(light);
  }

  destroy(): void {
    this.body.destroy({ children: true });
    this.heat.destroy();
    this.light.destroy();
    this.text.destroy({ children: true });
  }
}
