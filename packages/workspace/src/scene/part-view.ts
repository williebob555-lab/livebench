import type { BoardDefinition, PartDefinition, Point, SymbolDefinition } from '@livebench/catalog';
import { type Part, packageOf, partToBench } from '@livebench/document';
import { type Look, partLook, turnedExtent } from '@livebench/looks';
import type { CanvasPalette } from '@livebench/ui';
import { Container, FillGradient, Graphics, GraphicsPath, Matrix, Sprite, Text } from 'pixi.js';
import { labelLines } from '../labels.ts';
import { type Box, labelLayout, partBox, symbolOf } from '../wiring/geometry.ts';
import { drawBreadboard } from './breadboard.ts';
import { type Appearance, appearanceOf, type PartTextures } from './part-textures.ts';
import { DETAIL, flattenPath, roundCorners } from './polyline.ts';
import type { Ribbon } from './ribbons.ts';

const WEIGHT = { fine: 0.06, normal: 0.1, heavy: 0.17 };
/** The same faces as --font-ui, which a canvas cannot read. */
export const FONT = '"Segoe UI", "Inter Variable", system-ui, sans-serif';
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
  /** From where to where, in length along it, the part's case covers it. */
  covered?: [number, number] | undefined;
}

/** How much of the case is left while the inside is shown. */
const GLASS = 0.13;
const BURNT = 0x5a4f49;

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
  /** What it takes up as an object, together with its symbol. */
  readonly outline: Box;
  readonly look: Look | undefined;
  readonly conductors: Conducting[];
  readonly shadow = new Sprite();
  /** Its symbol, drawn under the wires. */
  readonly body = new Container();
  /** The part itself, drawn over its symbol and the conductors inside it. */
  readonly cover = new Container();
  readonly #art = new Sprite();
  readonly #moving = new Sprite();
  readonly #appearance: Appearance | undefined;
  readonly #leave: (() => void) | undefined;
  #excursion = 0;
  /** Called when there are sharper pictures to show. */
  onRepaint: () => void = () => {};
  #inside = 0;
  #burnt = false;
  readonly heat = new Graphics();
  /** Drawn over the wires, and added to what is behind it. */
  readonly light = new Graphics();
  /** Upright text and marks, drawn on top. */
  readonly text = new Container();
  readonly #texts: Text[] = [];
  readonly #marks: Text[] = [];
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
    // Its painted look has the pins of the symbol, not those of the real package.
    this.look = packageOf(part, definition)
      ? undefined
      : partLook(definition, part.params, part.preset);
    this.outline = this.box;
    if (this.look) {
      const { x, y, width, height } = turnedExtent(this.look.extent, part);
      this.outline = union(this.box, { x: part.at.x + x, y: part.at.y + y, width, height });
      this.cover.addChild(this.#art, this.#moving);
      this.cover.position.set(part.at.x, part.at.y);
      this.#appearance = appearanceOf(this.look, definition, part);
      this.#leave = this.#appearance.use(() => this.#showPictures());
      this.#showPictures();
    }

    const moving = (isOn ? symbol.states?.on : symbol.states?.off) ?? [];
    this.conductors = [...(symbol.conductors ?? []), ...moving].map((conductor) => {
      const points = roundCorners(flattenPath(conductor.d), 0.09);
      return {
        ribbon: { points: points.map((point) => partToBench(part, point)) },
        from: conductor.from,
        to: conductor.to,
        covered: this.look?.hasLegs
          ? ([-1, Number.MAX_SAFE_INTEGER] as [number, number])
          : this.look && coveredPart(points, this.look.extent),
      };
    });
    if (definition.board) this.#drawBoard(definition.board);
    else this.#drawBody(symbol);
    this.#drawHeat();
    this.#drawLight(symbol);

    for (const mark of symbol.marks ?? []) {
      this.#marks.push(
        this.#addText(mark.text, partToBench(part, mark.at), { color: palette['bench-ink'] }),
      );
    }
    if (definition.simulation.kind !== 'ground' && !definition.board) this.#addLabel();
    this.#temperature = this.#addText(
      '',
      // On the side where its name is not.
      labelLayout(this.box) === 'beside'
        ? { x: this.outline.x - 0.4, y: this.outline.y + this.outline.height / 2 }
        : {
            x: this.outline.x + this.outline.width / 2,
            y: this.outline.y + this.outline.height + 0.55,
          },
      {
        color: palette.caution,
        anchor: { x: labelLayout(this.box) === 'beside' ? 1 : 0.5, y: 0.5 },
      },
    );
    this.#drawWarning();
    this.setInside(0);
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
        graphics.fill(stroke.fill === 'solid' ? palette['bench-ink'] : palette.bench);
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
    const { box, outline, part, definition } = this;
    const lines = labelLines(part, definition);
    const palette = this.#palette;
    const colors = [palette['bench-ink'], palette['ink-2']];
    const layout = labelLayout(box);
    const isLarge = layout === 'around';
    const beside = layout === 'beside';
    lines.forEach((line, index) => {
      const middle = box.y + box.height / 2;
      const at = isLarge
        ? // Large parts have terminals above and below, near the middle or the right.
          { x: box.x, y: index === 0 ? outline.y - 0.6 : outline.y + outline.height + 0.6 }
        : beside
          ? {
              x: outline.x + outline.width + 0.5,
              y: middle + (index - (lines.length - 1) / 2) * 0.8,
            }
          : { x: box.x + box.width / 2, y: outline.y - 0.6 - (lines.length - 1 - index) * 0.8 };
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
    const { outline } = this;
    const palette = this.#palette;
    this.#warning
      .circle(0, 0, 0.5 * DETAIL)
      .fill(palette.danger)
      .moveTo(-0.18 * DETAIL, -0.18 * DETAIL)
      .lineTo(0.18 * DETAIL, 0.18 * DETAIL)
      .moveTo(0.18 * DETAIL, -0.18 * DETAIL)
      .lineTo(-0.18 * DETAIL, 0.18 * DETAIL)
      .stroke({ width: 0.12 * DETAIL, color: palette.bench, cap: 'round' });
    this.#warning.position.set(outline.x + outline.width - 0.1, outline.y + 0.1);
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
    this.#showMarks();
  }

  #showMarks(): void {
    const isShown = !this.look || this.#inside > 0;
    for (const mark of this.#marks) {
      mark.alpha = this.look ? this.#inside : 1;
      mark.visible &&= isShown;
    }
  }

  /** Asks for pictures that are sharp at `unit` pixels per grid unit. */
  setDetail(unit: number): void {
    this.#appearance?.want(unit);
  }

  #showPictures(): void {
    if (!this.#appearance) return;
    const { art, shadow, moving } = this.#appearance.textures;
    const place = (sprite: Sprite, { texture, extent }: PartTextures['art']) => {
      sprite.texture = texture;
      sprite.position.set(extent.x, extent.y);
      sprite.setSize(extent.width, extent.height);
    };
    place(this.#art, art);
    place(this.shadow, shadow);
    this.shadow.position.set(this.part.at.x + shadow.extent.x, this.part.at.y + shadow.extent.y);
    this.#moving.visible = moving !== undefined;
    if (moving) {
      this.#moving.texture = moving.texture;
      this.#moving.anchor.set(0.5);
      this.#moving.position.set(
        moving.extent.x + moving.extent.width / 2,
        moving.extent.y + moving.extent.height / 2,
      );
      this.setExcursion(this.#excursion);
    }
    this.onRepaint();
  }

  /** 0 shows the part as an object, 1 its symbol and the current inside a case like glass. */
  setInside(inside: number): void {
    this.#inside = inside;
    if (!this.look) return;
    this.cover.alpha = 1 - (1 - GLASS) * inside;
    this.shadow.alpha = 1 - 0.75 * inside;
    this.body.visible = inside > 0;
    this.#showBody();
    for (const mark of this.#marks) mark.visible = this.#texts[0]?.visible !== false && inside > 0;
    this.#showMarks();
  }

  get inside(): number {
    return this.#inside;
  }

  #showBody(): void {
    this.body.alpha = (this.look ? this.#inside : 1) * (this.#burnt ? 0.45 : 1);
  }

  /** Moves the cone of a loudspeaker: positive is towards the viewer. */
  setExcursion(share: number): void {
    this.#excursion = share;
    const extent = this.#appearance?.textures.moving?.extent;
    if (!extent) return;
    const size = 1 + 0.07 * share;
    this.#moving.setSize(extent.width * size, extent.height * size);
    const light = Math.round(255 * Math.min(1, 0.86 + 0.14 * share));
    this.#moving.tint = (light << 16) | (light << 8) | light;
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
    this.#burnt = damage >= 1;
    this.#art.tint = this.#burnt ? BURNT : 0xffffff;
    this.#showBody();

    const light = Math.min(1, condition?.light ?? 0);
    this.light.visible = light > 0.003;
    // Eyes respond roughly to the cube root of light, so a dim LED is clearly visible.
    this.light.alpha = Math.cbrt(light);
  }

  destroy(): void {
    this.shadow.destroy();
    this.cover.destroy({ children: true });
    this.#leave?.();
    this.body.destroy({ children: true });
    this.heat.destroy();
    this.light.destroy();
    this.text.destroy({ children: true });
  }
}

function union(a: Box, b: Box): Box {
  const x = Math.min(a.x, b.x);
  const y = Math.min(a.y, b.y);
  return {
    x,
    y,
    width: Math.max(a.x + a.width, b.x + b.width) - x,
    height: Math.max(a.y + a.height, b.y + b.height) - y,
  };
}

/** The stretch of a conductor that lies inside the case. */
function coveredPart(points: readonly Point[], extent: Box): [number, number] | undefined {
  const inset = 0.12;
  const isInside = ({ x, y }: Point) =>
    x > extent.x + inset &&
    x < extent.x + extent.width - inset &&
    y > extent.y + inset &&
    y < extent.y + extent.height - inset;
  let from: number | undefined;
  let to = 0;
  let length = 0;
  const step = 0.06;
  points.forEach((point, index) => {
    const before = points[index - 1] ?? point;
    const size = Math.hypot(point.x - before.x, point.y - before.y);
    const count = Math.max(1, Math.ceil(size / step));
    for (let part = 1; part <= count; part += 1) {
      const t = part / count;
      const at = {
        x: before.x + (point.x - before.x) * t,
        y: before.y + (point.y - before.y) * t,
      };
      if (!isInside(at)) continue;
      from ??= length + size * t;
      to = length + size * t;
    }
    length += size;
  });
  return from === undefined ? undefined : [from, to];
}
