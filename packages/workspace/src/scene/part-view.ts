import type {
  BoardDefinition,
  Light,
  PartDefinition,
  Point,
  SymbolDefinition,
} from '@livebench/catalog';
import { type Part, packageOf, partToBench } from '@livebench/document';
import { type Look, packageLook, partLook, turnedExtent } from '@livebench/looks';
import type { LivePicture } from '@livebench/module';
import type { CanvasPalette } from '@livebench/ui';
import {
  Container,
  FillGradient,
  Graphics,
  GraphicsPath,
  ImageSource,
  Matrix,
  Sprite,
  Text,
  Texture,
} from 'pixi.js';
import { labelLines } from '../labels.ts';
import type { Level } from '../live/logic.ts';
import { type Box, partBox, symbolOf } from '../wiring/geometry.ts';
import {
  besideMiddle,
  gapOnRight,
  type LabelSide,
  labelSides,
  TIGHT_LINE,
  visibleBox,
} from '../wiring/label-places.ts';
import { drawBreadboard } from './breadboard.ts';
import { LIFT, type Pose } from './motion.ts';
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
const HOT_FROM = 60;
const HOT_FULL = 150;

export interface Conducting {
  ribbon: Ribbon;
  from: string;
  to: string | undefined;
  /** From where to where, in length along it, the part's case covers it. */
  covered?: [number, number] | undefined;
}

const isDark = (color: number): boolean => ((color >> 8) & 255) < 128;

/** How much of the case is left while the inside is shown. */
const GLASS = 0.13;
const BURNT = 0x5a4f49;

/** What the readings say about a part, as far as it can be seen on the bench. */
export interface PartCondition {
  temperature: number;
  damage: number;
  /** The worst rating in use, as a fraction of its limit. */
  stress: number;
  /** In the order of the symbol's lights. */
  lights: number[];
}

/** One part on the bench. Made again when the part changes in the document, unless it only moves. */
/** Light that is too weak to be seen. From there on it fades in. */
const FAINT = 0.003;
/** Radius of the red mark, in grid units. */
const WARNING_SIZE = 0.5;

export class PartView {
  #part: Part;
  /** Where it was when it was drawn. Everything in it is placed around this point. */
  readonly #origin: Point;
  readonly definition: PartDefinition;
  #box: Box;
  /** What it takes up as an object, together with its symbol. */
  #outline: Box;
  readonly look: Look | undefined;
  #conductors: Conducting[];
  readonly shadow = new Container();
  readonly #shadowArt = new Sprite();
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
  readonly heat = new Container();
  readonly #glow = new Graphics();
  /** Drawn over the wires, and added to what is behind it. */
  readonly light = new Container();
  #shines: Graphics[] = [];
  /** Upright text and marks, drawn on top. */
  readonly text = new Container();
  /** What the readings said last. */
  condition: PartCondition | null = null;
  readonly #texts: Text[] = [];
  readonly #marks: Text[] = [];
  #areTextsVisible = true;
  readonly #warning = new Graphics();
  readonly #temperature: Text;
  readonly #palette: CanvasPalette;
  #label: Text[] = [];
  #dropScreen = () => {};
  readonly #levels = new Map<string, { level: Level; view: Container }>();
  #labelSide: LabelSide | null = null;
  /** What can be seen of it, where it was at first. */
  #seen: Box;

  /** For symbols with moving parts: whether they are shown in their second position. */
  readonly isOn: boolean;

  constructor(part: Part, definition: PartDefinition, palette: CanvasPalette, isOn = false) {
    this.#part = part;
    this.#origin = part.at;
    this.shadow.addChild(this.#shadowArt);
    this.heat.addChild(this.#glow);
    this.isOn = isOn;
    this.definition = definition;
    this.#palette = palette;
    this.#box = partBox(part, definition);
    const symbol = symbolOf(definition, part);
    const real = packageOf(part, definition);
    // A board lies under the wires, and there is nothing to see inside.
    this.look = definition.board
      ? undefined
      : real
        ? packageLook(definition, real, part.params, part.preset)
        : partLook(definition, part.params, part.preset);
    this.#outline = this.box;
    this.#seen = visibleBox(part, definition);
    if (this.look) {
      const { x, y, width, height } = turnedExtent(this.look.extent, part);
      const extent = { x: part.at.x + x, y: part.at.y + y, width, height };
      this.#outline = union(this.box, extent);
      this.#seen = union(this.#seen, extent);
      const painted = new Container();
      painted.addChild(this.#art, this.#moving);
      painted.position.set(part.at.x, part.at.y);
      this.cover.addChild(painted);
      this.#appearance = appearanceOf(this.look, definition, part);
      this.#leave = this.#appearance.use(() => this.#showPictures());
      this.#showPictures();
    }

    const moving = (isOn ? symbol.states?.on : symbol.states?.off) ?? [];
    this.#conductors = [...(symbol.conductors ?? []), ...moving].map((conductor) => {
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
    // In the light theme breadboards are white, drawn in the colours of the theme.
    const isPainted = definition.board?.hasOwnLook || isDark(palette.board);
    const board = definition.board && isPainted && partLook(definition);
    if (board) {
      const painted = new Container();
      painted.addChild(this.#art);
      painted.position.set(part.at.x, part.at.y);
      this.body.addChild(painted);
      this.#appearance = appearanceOf(board, definition, part);
      this.#leave = this.#appearance.use(() => this.#showPictures());
      this.#showPictures();
    } else if (definition.board) this.#drawBoard(definition.board);
    else this.#drawBody(symbol);
    this.#drawHeat();
    this.#drawLights(symbol);

    for (const mark of symbol.marks ?? []) {
      this.#marks.push(
        this.#addText(mark.text, partToBench(part, mark.at), { color: palette['bench-ink'] }),
      );
    }
    if (definition.simulation.kind !== 'ground' && !definition.board) this.#addLabel();
    this.#temperature = this.#addText(
      '',
      { x: 0, y: 0 },
      { color: palette.caution, edge: 0x1a0d08 },
    );
    this.setLabelSide(labelSides(part, definition)[0] ?? 'above');
    this.#drawWarning();
    this.setInside(0);
  }

  /** Shows this on the part's screen from now on. */
  setScreen({ canvas, subscribe }: LivePicture): void {
    const { screen } = this.definition;
    if (!screen) return;
    const source = new ImageSource({
      resource: canvas,
      scaleMode: 'linear',
      autoGenerateMipmaps: true,
    });
    const sprite = new Sprite(new Texture({ source }));
    sprite.position.set(screen.x, screen.y);
    sprite.setSize(screen.width, screen.height);
    const { at, rotation } = this.#part;
    const view = new Container();
    view.addChild(sprite);
    view.position.set(at.x, at.y);
    view.angle = rotation;
    this.body.addChild(view);
    const unsubscribe = subscribe(() => {
      source.update();
      this.onRepaint();
    });
    this.#dropScreen = () => {
      unsubscribe();
      sprite.texture.destroy(true);
    };
  }

  get part(): Part {
    return this.#part;
  }

  get box(): Box {
    return this.#box;
  }

  get outline(): Box {
    return this.#outline;
  }

  /** The box for a frame around it, which leaves out the text beside the part. */
  get frame(): Box {
    const { x, y, width, height } = this.#seen;
    const by = { x: this.#part.at.x - this.#origin.x, y: this.#part.at.y - this.#origin.y };
    return { x: x + by.x, y: y + by.y, width, height };
  }

  /** Whether this place is on the red mark of a part that has failed. */
  isOnWarning(at: Point): boolean {
    const { x, y } = this.#warning.position;
    return this.#warning.visible && Math.hypot(at.x - x, at.y - y) <= WARNING_SIZE * 1.2;
  }

  get conductors(): readonly Conducting[] {
    return this.#conductors;
  }

  /** Takes the part from the document again after nothing but its place has changed. */
  moveTo(part: Part): void {
    const by = { x: part.at.x - this.#part.at.x, y: part.at.y - this.#part.at.y };
    const moved = <T extends Point>(point: T): T => ({
      ...point,
      x: point.x + by.x,
      y: point.y + by.y,
    });
    this.#part = part;
    this.#box = moved(this.#box);
    this.#outline = moved(this.#outline);
    this.#conductors = this.#conductors.map((conductor) => ({
      ...conductor,
      ribbon: { points: conductor.ribbon.points.map(moved) },
    }));
  }

  /** Puts its text on this side, and its temperature on the opposite one. */
  setLabelSide(side: LabelSide): void {
    if (side === this.#labelSide) return;
    this.#labelSide = side;
    // Everything is drawn where the part was at first, and moved from there.
    const { x, y, width, height } = this.#seen;
    const left = this.#box.x + this.#origin.x - this.#part.at.x;
    const middle = { x: left + this.#box.width / 2, y: y + height / 2 };
    const last = this.#label.length - 1;
    this.#label.forEach((text, index) => {
      const row = (index - last / 2) * 0.8 + besideMiddle(side, last + 1);
      switch (side) {
        case 'above':
          put(text, 0.5, middle.x, y - 0.6 - (last - index) * 0.8);
          break;
        case 'below':
          put(text, 0.5, middle.x, y + height + 0.6 + index * 0.8);
          break;
        case 'line-above':
        case 'line-below': {
          const before = this.#label.slice(0, index);
          const widthOf = (texts: readonly Text[]) =>
            texts.reduce((sum, its) => sum + its.width + 0.25, 0);
          const from = middle.x - (widthOf(this.#label) - 0.25) / 2;
          const away = TIGHT_LINE / 2;
          put(
            text,
            0,
            from + widthOf(before),
            side === 'line-above' ? y - away : y + height + away,
          );
          break;
        }
        case 'left':
        case 'left-high':
        case 'left-low':
          put(text, 1, x - 0.3, middle.y + row);
          break;
        case 'right':
        case 'right-high':
        case 'right-low':
          put(text, 0, x + width + gapOnRight(this.#part, this.definition), middle.y + row);
          break;
        case 'around-left':
          put(text, 0, left, index === 0 ? y - 0.6 : y + height + 0.6);
          break;
        case 'around-right':
          put(text, 1, left + this.#box.width, index === 0 ? y - 0.6 : y + height + 0.6);
      }
    });
    const heat = this.#temperature;
    // On the part itself, because beside it there may be a neighbour's text.
    put(heat, 0.5, x + width / 2, y + height / 2);
  }

  /** Shows 1 or 0 at every leg of a digital part. */
  setLevels(levels: ReadonlyMap<string, Level>): void {
    if (levels.size === 0 && this.#levels.size === 0) return;
    for (const { id, at, leaves } of this.definition.terminals) {
      const level = levels.get(id);
      const known = this.#levels.get(id);
      if (known?.level === level) continue;
      known?.view.destroy();
      this.#levels.delete(id);
      if (!level) continue;
      const real = packageOf(this.#part, this.definition)?.terminals[id];
      const inward = leaves === 'left' ? 0.5 : leaves === 'right' ? -0.5 : 0;
      // On the leg, or on the edge of the case where a real chip has its legs in the board.
      const place = real
        ? { x: real.x, y: real.y > 0 ? real.y - 0.68 : real.y + 0.68 }
        : { x: at.x + inward, y: at.y };
      const { x, y } = partToBench({ ...this.#part, at: this.#origin }, place);
      const view = levelMark(level, real ? 0.24 : 0.3);
      view.position.set(x, y);
      this.text.addChild(view);
      this.#levels.set(id, { level, view });
    }
  }

  /** Draws it away from its place, turned or lifted. */
  setPose(pose: Pose, opacity = 1): void {
    const { lift, flip, angle, rides } = pose;
    const { at } = this.#part;
    const size = 1 + LIFT.size * lift;
    const place = (layer: Container, shift: Point, width: number, height: number) => {
      layer.pivot.set(this.#origin.x, this.#origin.y);
      layer.position.set(at.x + pose.x + shift.x * lift, at.y + pose.y + shift.y * lift);
      layer.scale.set(width, height);
      layer.alpha = pose.shown * opacity;
    };
    for (const layer of [this.body, this.cover, this.heat, this.light]) {
      place(layer, LIFT.body, flip * size, size);
      layer.angle = angle;
    }
    // Text stays upright and readable while the part turns.
    place(this.text, LIFT.body, 1, 1);
    // On a board that is carried, the shadow still falls right beside it.
    const wide = rides ? size : 1 + LIFT.shadowSize * lift;
    place(this.shadow, rides ? LIFT.body : LIFT.shadow, flip * wide, wide);
    this.shadow.angle = angle;
    if (!rides) this.shadow.alpha *= 1 - LIFT.shadowAlpha * Math.max(0, lift);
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
    this.#glow.circle(0, 0, radius * DETAIL).fill(gradient);
    this.#glow.position.set(x + width / 2, y + height / 2);
    this.#glow.scale.set(
      1 / DETAIL,
      (0.5 + 0.5 * Math.min(1, (height + 2) / (width + 2))) / DETAIL,
    );
    this.#glow.visible = false;
  }

  #drawLights({ lights = [] }: SymbolDefinition): void {
    this.#shines = lights.map((light) => {
      const view = light.d ? this.#glowingArea(light.d, light) : pointOfLight(light);
      const at = light.d ? this.#part.at : partToBench(this.part, light.at);
      view.position.set(at.x, at.y);
      view.visible = false;
      this.light.addChild(view);
      return view;
    });
  }

  /** A lit window, with a little of its light around it. */
  #glowingArea(d: string, { color, radius }: Light): Graphics {
    const { rotation, mirrored } = this.part;
    const path = new GraphicsPath(d).transform(new Matrix().scale(DETAIL, DETAIL));
    const view = new Graphics();
    // Its own color, not added to that of the plastic.
    view.blendMode = 'normal';
    for (const share of [1, 0.6, 0.3]) {
      const width = 2 * radius * share * DETAIL;
      view.path(path).stroke({ width, color, alpha: 0.1, join: 'round' });
    }
    view.path(path).fill(color);
    view.path(path).fill({ color: 0xffffff, alpha: 0.28 });
    view.angle = rotation;
    view.scale.set((mirrored ? -1 : 1) / DETAIL, 1 / DETAIL);
    return view;
  }

  #addLabel(): void {
    const palette = this.#palette;
    const colors = [palette['bench-ink'], palette['ink-2']];
    this.#label = labelLines(this.part, this.definition).map((line, index) =>
      this.#addText(
        line,
        { x: 0, y: 0 },
        { color: colors[index] ?? palette['ink-2'], weight: index === 0 ? '650' : '400' },
      ),
    );
  }

  #addText(
    text: string,
    at: Point,
    options: { color: number; weight?: string; anchor?: Point; edge?: number },
  ): Text {
    const view = new Text({
      autoGenerateMipmaps: true,
      text,
      style: {
        fontFamily: FONT,
        fontSize: TEXT_PIXELS,
        fontWeight: (options.weight ?? '550') as '400',
        fill: options.color,
        ...(options.edge !== undefined && {
          stroke: { color: options.edge, width: 5, join: 'round' as const },
        }),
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
      .circle(0, 0, WARNING_SIZE * DETAIL)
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
    this.#areTextsVisible = visible;
    for (const text of this.#texts) text.visible = visible;
    this.#showMarks();
  }

  #showMarks(): void {
    const isShown = !this.look || this.#inside > 0;
    for (const mark of this.#marks) {
      mark.alpha = this.look ? this.#inside : 1;
      mark.visible = this.#areTextsVisible && isShown;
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
    place(this.#shadowArt, shadow);
    const { x, y } = this.#origin;
    this.#shadowArt.position.set(x + shadow.extent.x, y + shadow.extent.y);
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
    for (const child of this.cover.children) child.alpha = 1 - (1 - GLASS) * inside;
    this.#shadowArt.alpha = 1 - 0.75 * inside;
    this.body.visible = inside > 0;
    this.#showBody();
    this.#showMarks();
  }

  get inside(): number {
    return this.#inside;
  }

  #showBody(): void {
    const alpha = (this.look ? this.#inside : 1) * (this.#burnt ? 0.45 : 1);
    for (const child of this.body.children) child.alpha = alpha;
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
    this.condition = condition;
    const temperature = condition?.temperature ?? 0;
    const heat = Math.min(1, Math.max(0, (temperature - HOT_FROM) / (HOT_FULL - HOT_FROM)));
    // A lamp is meant to be this hot, and shows it with its light.
    this.#glow.visible = showHeat && heat > 0 && !this.definition.isHeater;
    this.#glow.alpha = 0.9 * heat ** 0.7;
    this.#glow.tint = heat < 0.5 ? this.#palette.danger : this.#palette.caution;
    const shown = this.#glow.visible ? `${Math.round(temperature)}\u202f°C` : '';
    if (this.#temperature.text !== shown) this.#temperature.text = shown;

    const damage = condition?.damage ?? 0;
    this.#warning.visible = damage >= 1;
    this.#burnt = damage >= 1;
    this.#art.tint = this.#burnt ? BURNT : 0xffffff;
    this.#showBody();

    this.#shines.forEach((shine, index) => {
      const light = Math.min(1, condition?.lights[index] ?? 0);
      shine.visible = light > FAINT;
      // Eyes respond roughly to the cube root of light, so a dim LED is clearly visible.
      shine.alpha = (Math.cbrt(light) - Math.cbrt(FAINT)) / (1 - Math.cbrt(FAINT));
    });
  }

  destroy(): void {
    this.shadow.destroy({ children: true });
    this.cover.destroy({ children: true });
    this.#leave?.();
    this.#dropScreen();
    this.body.destroy({ children: true });
    this.heat.destroy({ children: true });
    this.light.destroy({ children: true });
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

/** Places a text. `side` is how much of it lies to the left of that point. */
function put(text: Text, side: number, x: number, y: number): void {
  text.anchor.set(side, 0.5);
  text.position.set(x, y);
}

function pointOfLight({ radius, color }: Light): Graphics {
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
  const view = new Graphics().circle(0, 0, radius * DETAIL).fill(gradient);
  view.scale.set(1 / DETAIL);
  return view;
}

const LEVEL_COLORS = {
  H: { disc: 0xffd58a, digit: 0x3a2208 },
  L: { disc: 0x24343a, digit: 0xb9c9cc },
  '?': { disc: 0xb23a30, digit: 0xffffff },
};

/** A small disc with 1 or 0. */
function levelMark(level: Level, radius: number): Container {
  const { disc, digit } = LEVEL_COLORS[level];
  const mark = new Container();
  const drawing = new Graphics().circle(0, 0, radius * DETAIL).fill(disc);
  drawing.circle(0, 0, radius * DETAIL).stroke({ width: 0.05 * DETAIL, color: 0x0b1416 });
  drawing.scale.set(1 / DETAIL);
  const text = new Text({
    autoGenerateMipmaps: true,
    text: { H: '1', L: '0', '?': '?' }[level],
    style: { fontFamily: FONT, fontSize: TEXT_PIXELS, fontWeight: '700', fill: digit },
    anchor: 0.5,
  });
  text.scale.set((radius * 1.6) / TEXT_PIXELS);
  mark.addChild(drawing, text);
  return mark;
}
