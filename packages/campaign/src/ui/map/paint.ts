import type { Point } from '@livebench/catalog';
import { paths, skills } from '../../content/index.ts';
import type { SkillState } from '../../model/progress.ts';
import type { Skill } from '../../model/types.ts';
import type { Camera, View } from './camera.ts';
import {
  board,
  bodySize,
  CENTRE,
  isCovered,
  isMilestone,
  lastStep,
  pointAlong,
  regionShares,
  type Trace,
  traces,
} from './layout.ts';

export interface MapScene {
  /** As it should look now, which can lag behind the truth while an arrival is shown. */
  stateOf(skill: Skill): SkillState;
  selected: string;
  hovered: string | null;
  focused: string | null;
  /** Seconds. Stands still if the user prefers less motion. */
  time: number;
  /** Light on its way along traces, by trace key, as a distance from their start. */
  light: ReadonlyMap<string, number>;
  /** 0 to 1 for a part that is being put on the board. */
  landing(skill: Skill): number;
  font: string;
}

type Context = CanvasRenderingContext2D;

const GROUND = '#1c2726';
const SILK = '#eef0e6';
const COPPER = '#d08a4c';
const GOLD = '#f0c465';
const TIN = '#d9dde0';
const WARM = '#ffab3d';

const glyphs = new Map(skills.map((skill) => [skill.id, new Path2D(skill.glyph)]));

/** Where traces bend, unless a part sits there. */
const vias = traces.flatMap(({ points }) => points.slice(1, -1)).filter((p) => !isCovered(p));

const channels = (hex: string): number[] =>
  [1, 3, 5].map((i) => Number.parseInt(hex.slice(i, i + 2), 16));

let regions: HTMLCanvasElement | null = null;
/** The solder mask, small and blurry on purpose. It is stretched over the board. */
function regionImage(): HTMLCanvasElement {
  if (regions) return regions;
  const detail = 4;
  const image = document.createElement('canvas');
  image.width = Math.ceil(board.width * detail);
  image.height = Math.ceil(board.height * detail);
  const ctx = image.getContext('2d') as Context;
  const pixels = ctx.createImageData(image.width, image.height);
  const colours = new Map([
    [null, channels(GROUND)],
    ...paths.map((path) => [path.id, channels(path.mask)] as const),
  ]);
  for (let y = 0; y < image.height; y += 1) {
    for (let x = 0; x < image.width; x += 1) {
      const at = { x: board.x + (x + 0.5) / detail, y: board.y + (y + 0.5) / detail };
      const index = (y * image.width + x) * 4;
      for (const [path, share] of regionShares(at)) {
        const colour = colours.get(path) as number[];
        for (let c = 0; c < 3; c += 1) {
          pixels.data[index + c] = (pixels.data[index + c] ?? 0) + (colour[c] ?? 0) * share;
        }
      }
      pixels.data[index + 3] = 255;
    }
  }
  ctx.putImageData(pixels, 0, 0);
  regions = image;
  return image;
}

let weave: HTMLCanvasElement | null = null;
/** Glass fibre shining through the mask. */
function weaveImage(): HTMLCanvasElement {
  if (weave) return weave;
  weave = document.createElement('canvas');
  weave.width = 16;
  weave.height = 16;
  const ctx = weave.getContext('2d') as Context;
  for (let y = 0; y < 2; y += 1) {
    for (let x = 0; x < 2; x += 1) {
      ctx.fillStyle = (x + y) % 2 ? 'rgb(255 255 255 / 0.035)' : 'rgb(0 0 0 / 0.07)';
      ctx.fillRect(x * 8, y * 8, 8, 8);
    }
  }
  return weave;
}

function follow(ctx: Context, points: readonly Point[]): void {
  ctx.beginPath();
  for (const [i, p] of points.entries()) i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y);
}

const dot = (ctx: Context, { x, y }: Point, radius: number): void => {
  ctx.beginPath();
  ctx.arc(x, y, radius, 0, 2 * Math.PI);
  ctx.fill();
};

const box = (ctx: Context, x: number, y: number, w: number, h: number, r: number): void => {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
};

/** A soft round light. Much cheaper than a blurred shadow. */
function glow(ctx: Context, { x, y }: Point, radius: number, colour: string, strength: number) {
  const light = ctx.createRadialGradient(x, y, 0, x, y, radius);
  light.addColorStop(0, colour);
  light.addColorStop(1, 'transparent');
  ctx.save();
  ctx.globalAlpha *= strength;
  ctx.globalCompositeOperation = 'lighter';
  ctx.fillStyle = light;
  ctx.fillRect(x - radius, y - radius, 2 * radius, 2 * radius);
  ctx.restore();
}

/** Lets the context draw in grid units. */
function look(ctx: Context, view: View, camera: Camera, pixelRatio: number): void {
  ctx.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);
  ctx.clearRect(0, 0, view.width, view.height);
  ctx.translate((view.width - view.inset) / 2, view.height / 2);
  ctx.scale(camera.scale, camera.scale);
  ctx.translate(-camera.x, -camera.y);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
}

/** The bare board. It only has to be painted again when the camera moves. */
export function paintGround(
  ctx: Context,
  view: View,
  camera: Camera,
  pixelRatio: number,
  font: string,
): void {
  look(ctx, view, camera, pixelRatio);
  paintBoard(ctx, camera.scale, font);
  for (const trace of traces) paintCopper(ctx, trace);
  for (const via of vias) paintHole(ctx, via, 0.2, 0.09);
}

/** Everything that lives on the board: currents, the centre and the skills. */
export function paintLife(
  ctx: Context,
  view: View,
  camera: Camera,
  pixelRatio: number,
  scene: MapScene,
): void {
  look(ctx, view, camera, pixelRatio);
  const { scale } = camera;
  for (const trace of traces) {
    if (scene.stateOf(trace.from) === 'passed') paintCurrent(ctx, trace, scene);
  }
  paintCentre(ctx, scene);

  const halfWidth = view.width / scale / 2 + 6;
  const halfHeight = view.height / scale / 2 + 4;
  for (const skill of skills) {
    const { x, y } = skill.at;
    if (Math.abs(x - camera.x) > halfWidth || Math.abs(y - camera.y) > halfHeight) continue;
    paintSkill(ctx, skill, scene);
  }
}

function paintBoard(ctx: Context, scale: number, font: string): void {
  const { x, y, width, height } = board;
  ctx.save();
  ctx.shadowColor = 'rgb(0 0 0 / 0.8)';
  ctx.shadowBlur = 30;
  ctx.shadowOffsetY = 10;
  // The cut edge of the board: bare glass fibre.
  ctx.fillStyle = '#b7a26a';
  box(ctx, x - 0.12, y - 0.12, width + 0.24, height + 0.34, 1.1);
  ctx.fill();
  ctx.restore();

  ctx.save();
  box(ctx, x, y, width, height, 1);
  ctx.clip();
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(regionImage(), x, y, width, height);
  const pattern = ctx.createPattern(weaveImage(), 'repeat');
  if (pattern) {
    pattern.setTransform(new DOMMatrix().scale(0.4 / 16));
    ctx.fillStyle = pattern;
    ctx.fillRect(x, y, width, height);
  }
  // One lamp above the bench, up and to the left.
  const lamp = ctx.createRadialGradient(
    x + width * 0.35,
    y + height * 0.2,
    0,
    x + width * 0.35,
    y + height * 0.2,
    width * 0.8,
  );
  lamp.addColorStop(0, 'rgb(255 255 255 / 0.13)');
  lamp.addColorStop(0.5, 'rgb(255 255 255 / 0.02)');
  lamp.addColorStop(1, 'rgb(0 0 0 / 0.35)');
  ctx.fillStyle = lamp;
  ctx.fillRect(x, y, width, height);
  ctx.restore();

  ctx.strokeStyle = SILK;
  ctx.globalAlpha = 0.35;
  ctx.lineWidth = Math.max(0.05, 1 / scale);
  box(ctx, x + 0.6, y + 0.6, width - 1.2, height - 1.2, 0.6);
  ctx.stroke();
  ctx.globalAlpha = 1;
  for (const cornerX of [x + 1.7, x + width - 1.7]) {
    for (const cornerY of [y + 1.7, y + height - 1.7]) {
      paintHole(ctx, { x: cornerX, y: cornerY }, 0.62, 0.36);
    }
  }

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  for (const path of paths) {
    ctx.font = `800 1.25px ${font}`;
    ctx.letterSpacing = '0.06px';
    ctx.fillStyle = SILK;
    ctx.globalAlpha = 0.85;
    ctx.fillText(path.title, path.sign.x, path.sign.y);
    ctx.font = `500 0.5px ${font}`;
    ctx.letterSpacing = '0px';
    ctx.globalAlpha = 0.7;
    ctx.fillText(path.promise, path.sign.x, path.sign.y + 1.05);
  }
  ctx.globalAlpha = 1;
}

/** A gold-plated hole. */
function paintHole(ctx: Context, at: Point, outer: number, inner: number): void {
  const metal = ctx.createLinearGradient(at.x, at.y - outer, at.x, at.y + outer);
  metal.addColorStop(0, '#ffe6a6');
  metal.addColorStop(0.5, GOLD);
  metal.addColorStop(1, '#9a6b22');
  ctx.fillStyle = metal;
  dot(ctx, at, outer);
  ctx.fillStyle = '#090a0c';
  dot(ctx, at, inner);
}

/** Copper under the solder mask shows as a raised, lighter band. */
function paintCopper(ctx: Context, { points, to }: Trace): void {
  follow(ctx, points);
  const width = to === null || points[0] === CENTRE ? 0.62 : 0.44;
  ctx.strokeStyle = 'rgb(0 0 0 / 0.35)';
  ctx.lineWidth = width + 0.12;
  ctx.stroke();
  ctx.strokeStyle = 'rgb(255 255 255 / 0.13)';
  ctx.lineWidth = width;
  ctx.stroke();
}

function paintCurrent(ctx: Context, trace: Trace, { light, time }: MapScene): void {
  const reached = light.get(trace.key);
  const end = Math.min(reached ?? trace.length, trace.length);
  if (end <= 0) return;
  ctx.save();
  follow(ctx, trace.points);
  ctx.lineCap = 'butt';
  ctx.setLineDash([end, trace.length + 1]);
  ctx.globalCompositeOperation = 'lighter';
  ctx.strokeStyle = 'rgb(255 140 40 / 0.16)';
  ctx.lineWidth = 1.1;
  ctx.stroke();
  ctx.globalCompositeOperation = 'source-over';
  ctx.strokeStyle = COPPER;
  ctx.lineWidth = 0.34;
  ctx.stroke();
  ctx.strokeStyle = '#ffd9a0';
  ctx.lineWidth = 0.1;
  ctx.stroke();
  ctx.restore();

  if (reached !== undefined) {
    if (reached < trace.length) {
      const head = pointAlong(trace.points, reached);
      glow(ctx, head, 2.6, WARM, 1);
      ctx.fillStyle = '#fff6e2';
      dot(ctx, head, 0.24);
    }
    return;
  }
  const spacing = 1.6;
  ctx.fillStyle = '#fff3d6';
  for (let at = (time * 1.5) % spacing; at < trace.length; at += spacing) {
    const p = pointAlong(trace.points, at);
    glow(ctx, p, 0.45, WARM, 0.8);
    dot(ctx, p, 0.075);
  }
}

function paintCentre(ctx: Context, scene: MapScene): void {
  const on = scene.stateOf(lastStep) === 'passed';
  if (on) glow(ctx, CENTRE, 4.6, WARM, 0.42 + 0.08 * Math.sin(scene.time * 2));
  ctx.fillStyle = 'rgb(0 0 0 / 0.4)';
  dot(ctx, { x: 0, y: 0.1 }, 1.72);
  paintHole(ctx, CENTRE, 1.6, 0.5);
  ctx.strokeStyle = 'rgb(90 55 10 / 0.55)';
  ctx.lineWidth = 0.05;
  for (const radius of [0.72, 1.42]) {
    ctx.beginPath();
    ctx.arc(0, 0, radius, 0, 2 * Math.PI);
    ctx.stroke();
  }
  for (let i = 0; i < 12; i += 1) {
    const angle = (i / 12) * 2 * Math.PI;
    paintHole(ctx, { x: 1.07 * Math.cos(angle), y: 1.07 * Math.sin(angle) }, 0.13, 0.08);
  }
  if (on) glow(ctx, CENTRE, 1.1, '#ffe9b8', 0.9);
  ctx.strokeStyle = SILK;
  ctx.globalAlpha = on ? 0.9 : 0.45;
  ctx.lineWidth = 0.07;
  ctx.beginPath();
  ctx.arc(0, 0, 1.95, 0, 2 * Math.PI);
  ctx.stroke();
  ctx.globalAlpha = 1;
}

/** Centres of the legs, and whether they point sideways. */
function legs(skill: Skill): { at: Point; sideways: boolean }[] {
  const { x, y } = bodySize(skill);
  const result: { at: Point; sideways: boolean }[] = [];
  const perSide = isMilestone(skill) ? 7 : 4;
  for (let i = 0; i < perSide; i += 1) {
    const offset = (i - (perSide - 1) / 2) * (isMilestone(skill) ? 0.29 : 0.33);
    for (const side of [-1, 1]) {
      result.push({ at: { x: side * (x + 0.2), y: offset }, sideways: true });
      if (isMilestone(skill)) {
        result.push({ at: { x: offset, y: side * (y + 0.2) }, sideways: false });
      }
    }
  }
  return result;
}

function paintSkill(ctx: Context, skill: Skill, scene: MapScene): void {
  const state = scene.stateOf(skill);
  const landing = state === 'passed' ? scene.landing(skill) : 1;
  const size = bodySize(skill);
  const active = scene.hovered === skill.id;
  ctx.save();
  ctx.translate(skill.at.x, skill.at.y);

  if (state === 'open') {
    glow(ctx, CENTRE, 2.9, WARM, 0.36 + 0.12 * Math.sin(scene.time * 2.4 + skill.at.x));
  } else if (state === 'passed') {
    glow(ctx, CENTRE, 2.6, WARM, 0.2);
  }

  // A clearing in the mask, so that traces end at the pads and not under the drawing.
  ctx.fillStyle = 'rgb(14 17 18 / 0.88)';
  box(ctx, -size.x - 0.5, -size.y - 0.4, 2 * size.x + 1, 2 * size.y + 0.8, 0.22);
  ctx.fill();

  for (const { at, sideways } of legs(skill)) {
    const [w, h] = sideways ? [0.44, 0.19] : [0.19, 0.44];
    ctx.fillStyle = state === 'locked' ? '#7d5a3c' : state === 'open' ? '#ffd38a' : TIN;
    box(ctx, at.x - w / 2, at.y - h / 2, w, h, 0.04);
    ctx.fill();
  }

  ctx.strokeStyle = SILK;
  ctx.globalAlpha = state === 'locked' ? 0.5 : 0.95;
  ctx.lineWidth = 0.07;
  box(ctx, -size.x, -size.y, 2 * size.x, 2 * size.y, 0.08);
  ctx.stroke();
  ctx.globalAlpha = 1;

  if (state === 'passed') paintPackage(ctx, skill, landing);
  else paintGlyph(ctx, skill, SILK, state === 'locked' ? 0.42 : 1);

  if (active) {
    ctx.fillStyle = 'rgb(255 255 255 / 0.12)';
    box(ctx, -size.x - 0.5, -size.y - 0.4, 2 * size.x + 1, 2 * size.y + 0.8, 0.22);
    ctx.fill();
  }
  if (scene.selected === skill.id || scene.focused === skill.id) {
    paintBrackets(ctx, size, scene.focused === skill.id ? '#8cc6ff' : SILK);
  }
  paintName(ctx, skill, state, size, scene.font);
  ctx.restore();
}

/** The part itself, soldered in, with its symbol etched on top. */
function paintPackage(ctx: Context, skill: Skill, landing: number): void {
  const { x, y } = bodySize(skill);
  const settled = 1 - (1 - landing) ** 3;
  ctx.save();
  ctx.globalAlpha = Math.min(1, landing * 2);
  const lift = 1 - settled;
  ctx.scale(1 + lift * 0.7, 1 + lift * 0.7);
  ctx.fillStyle = `rgb(0 0 0 / ${0.5 - lift * 0.3})`;
  box(ctx, -x + 0.06 + lift, -y + 0.12 + lift, 2 * x, 2 * y, 0.12);
  ctx.fill();
  for (const { at, sideways } of legs(skill)) {
    const [w, h] = sideways ? [0.34, 0.12] : [0.12, 0.34];
    const metal = ctx.createLinearGradient(at.x, at.y - h / 2, at.x, at.y + h / 2);
    metal.addColorStop(0, '#ffffff');
    metal.addColorStop(1, '#878e95');
    ctx.fillStyle = metal;
    ctx.fillRect(at.x - w / 2, at.y - h / 2, w, h);
  }
  const epoxy = ctx.createLinearGradient(0, -y, 0, y);
  epoxy.addColorStop(0, '#3a3d42');
  epoxy.addColorStop(0.12, '#25272b');
  epoxy.addColorStop(1, '#131417');
  ctx.fillStyle = epoxy;
  box(ctx, -x, -y, 2 * x, 2 * y, 0.1);
  ctx.fill();
  ctx.strokeStyle = 'rgb(255 255 255 / 0.2)';
  ctx.lineWidth = 0.035;
  box(ctx, -x + 0.09, -y + 0.09, 2 * x - 0.18, 2 * y - 0.18, 0.06);
  ctx.stroke();
  ctx.fillStyle = '#08090a';
  dot(ctx, { x: -x + 0.26, y: -y + 0.26 }, 0.09);
  paintGlyph(ctx, skill, isMilestone(skill) ? GOLD : '#ffcf85', 1);
  ctx.restore();
}

function paintGlyph(ctx: Context, skill: Skill, colour: string, alpha: number): void {
  const size = isMilestone(skill) ? 1.55 : 1.1;
  ctx.save();
  ctx.globalAlpha *= alpha;
  ctx.scale(size / 24, size / 24);
  ctx.translate(-12, -12);
  ctx.strokeStyle = colour;
  ctx.lineWidth = 1.7;
  ctx.stroke(glyphs.get(skill.id) as Path2D);
  ctx.restore();
}

function paintBrackets(ctx: Context, size: Point, colour: string): void {
  const x = size.x + 0.72;
  const y = size.y + 0.62;
  const arm = 0.5;
  ctx.strokeStyle = colour;
  ctx.lineWidth = 0.11;
  ctx.beginPath();
  for (const sx of [-1, 1]) {
    for (const sy of [-1, 1]) {
      ctx.moveTo(sx * (x - arm), sy * y);
      ctx.lineTo(sx * x, sy * y);
      ctx.lineTo(sx * x, sy * (y - arm));
    }
  }
  ctx.stroke();
}

function paintName(ctx: Context, skill: Skill, state: SkillState, size: Point, font: string): void {
  ctx.font = `600 0.46px ${font}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';
  const y = size.y + 0.78;
  // Silkscreen is printed around copper. A dark outline keeps names readable above it.
  ctx.strokeStyle = 'rgb(8 10 12 / 0.75)';
  ctx.lineWidth = 0.2;
  ctx.strokeText(skill.title, 0, y);
  ctx.fillStyle = state === 'locked' ? '#b9bdb6' : SILK;
  ctx.fillText(skill.title, 0, y);
}
