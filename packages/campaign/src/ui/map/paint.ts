import type { Point } from '@livebench/catalog';
import { paintCable } from '@livebench/looks';
import { paths, skills } from '../../content/index.ts';
import type { SkillState } from '../../model/progress.ts';
import type { PathId, Skill } from '../../model/types.ts';
import type { Camera, View } from './camera.ts';
import {
  CENTRE,
  lastStep,
  NAME_SIZE,
  namePlace,
  pictureSize,
  pointAlong,
  type Wire,
  wires,
} from './layout.ts';
import { spriteOf } from './pictures.ts';

export interface MapScene {
  /** As it should look now, which can lag behind the truth while an arrival is shown. */
  stateOf(skill: Skill): SkillState;
  selected: string;
  hovered: string | null;
  focused: string | null;
  /** Seconds. Stands still if the user prefers less motion. */
  time: number;
  /** Light on its way along wires, by wire key, as a distance from their start. */
  light: ReadonlyMap<string, number>;
  /** 0 to 1 for a part that is being put on the bench. */
  landing(skill: Skill): number;
  font: string;
}

type Pen = CanvasRenderingContext2D;

const BENCH = '#14171c';
const INK = '#e6e9ef';
const DIM = '#79818e';
const ACCENT = '#4da3ff';
const GOOD = '#6fd48a';
const WARM = '#ffe2b0';
/** The wire of the introduction. */
const PLAIN = '#c4cad3';
const WIRE = 0.1;

const colors = new Map<PathId | null, string>([
  [null, PLAIN],
  ...paths.map((path) => [path.id, path.color] as const),
]);
const colorOf = ({ from, to }: Wire): string => colors.get((to ?? from).path) ?? PLAIN;

/** A soft round light. */
function pool(
  pen: Pen,
  { x, y }: Point,
  radius: number,
  color: string,
  strength: number,
  flat = 1,
) {
  pen.save();
  pen.translate(x, y);
  pen.scale(1, flat);
  const light = pen.createRadialGradient(0, 0, 0, 0, 0, radius);
  light.addColorStop(0, color);
  light.addColorStop(0.45, `color-mix(in srgb, ${color} 42%, transparent)`);
  light.addColorStop(1, 'transparent');
  pen.globalAlpha *= strength;
  pen.globalCompositeOperation = 'lighter';
  pen.fillStyle = light;
  pen.fillRect(-radius, -radius, 2 * radius, 2 * radius);
  pen.restore();
}

/** Lets the pen draw in grid units. */
function look(pen: Pen, view: View, camera: Camera, pixelRatio: number): void {
  pen.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);
  pen.clearRect(0, 0, view.width, view.height);
  pen.translate((view.width - view.inset) / 2, view.height / 2);
  pen.scale(camera.scale, camera.scale);
  pen.translate(-camera.x, -camera.y);
  pen.lineCap = 'round';
  pen.lineJoin = 'round';
  pen.imageSmoothingQuality = 'high';
}

/**
 * The bench, the wires and the names of the paths. They only have to be painted again when the
 * camera moves or a wire comes alive.
 */
export function paintGround(
  pen: Pen,
  view: View,
  camera: Camera,
  pixelRatio: number,
  scene: MapScene,
): void {
  pen.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);
  pen.fillStyle = BENCH;
  pen.fillRect(0, 0, view.width, view.height);
  // The lamp stands at the upper left, as over the bench.
  const lamp = pen.createRadialGradient(
    view.width * 0.3,
    view.height * 0.15,
    0,
    view.width * 0.3,
    view.height * 0.15,
    Math.hypot(view.width, view.height) * 0.85,
  );
  lamp.addColorStop(0, 'rgb(255 236 205 / 0.075)');
  lamp.addColorStop(0.5, 'rgb(255 236 205 / 0.015)');
  lamp.addColorStop(1, 'rgb(0 0 0 / 0.3)');
  pen.fillStyle = lamp;
  pen.fillRect(0, 0, view.width, view.height);

  pen.translate((view.width - view.inset) / 2, view.height / 2);
  pen.scale(camera.scale, camera.scale);
  pen.translate(-camera.x, -camera.y);

  for (const path of paths) {
    const places = skills.filter((skill) => skill.path === path.id);
    const middle = {
      x: places.reduce((sum, { at }) => sum + at.x, 0) / places.length,
      y: places.reduce((sum, { at }) => sum + at.y, 0) / places.length,
    };
    pool(pen, middle, 10, path.color, 0.055);
  }

  const unit = camera.scale * pixelRatio;
  for (const wire of wires) {
    const live = scene.stateOf(wire.from) === 'passed' && !scene.light.has(wire.key);
    pen.globalAlpha = live ? 1 : 0.3;
    paintCable(pen, wire.points, live ? colorOf(wire) : '#59616e', WIRE, unit);
  }
  pen.globalAlpha = 1;

  pen.textAlign = 'center';
  pen.textBaseline = 'middle';
  for (const path of paths) {
    pen.font = `650 1.1px ${scene.font}`;
    pen.fillStyle = path.color;
    pen.fillText(path.title, path.sign.x, path.sign.y);
    pen.font = `400 0.5px ${scene.font}`;
    pen.fillStyle = '#9aa2af';
    pen.fillText(path.promise, path.sign.x, path.sign.y + 1);
  }
}

/** What the look of the ground depends on besides the camera. */
export const groundKey = (scene: MapScene): string =>
  wires
    .filter(({ from, key }) => scene.stateOf(from) === 'passed' && !scene.light.has(key))
    .map(({ key }) => key)
    .join();

/** Everything that moves or changes: currents and the skills themselves. */
export function paintLife(
  pen: Pen,
  view: View,
  camera: Camera,
  pixelRatio: number,
  scene: MapScene,
): void {
  look(pen, view, camera, pixelRatio);
  const { scale } = camera;
  const unit = scale * pixelRatio;
  for (const wire of wires) {
    if (scene.stateOf(wire.from) === 'passed') paintCurrent(pen, wire, scene);
  }
  paintSource(pen, scene, unit);

  const halfWidth = view.width / scale / 2 + 6;
  const halfHeight = view.height / scale / 2 + 4;
  for (const skill of skills) {
    const { x, y } = skill.at;
    if (Math.abs(x - camera.x) > halfWidth || Math.abs(y - camera.y) > halfHeight) continue;
    paintSkill(pen, skill, scene, unit);
  }
}

/** Light that travels along a wire, thin and quiet unless it has just arrived. */
function paintCurrent(pen: Pen, wire: Wire, { light, time }: MapScene): void {
  const color = colorOf(wire);
  const reached = light.get(wire.key);
  if (reached !== undefined) {
    if (reached <= 0) return;
    const end = Math.min(reached, wire.length);
    pen.save();
    pen.beginPath();
    for (const p of wire.points) pen.lineTo(p.x, p.y);
    pen.lineCap = 'butt';
    pen.setLineDash([end, wire.length + 1]);
    pen.strokeStyle = color;
    pen.lineWidth = 2 * WIRE;
    pen.stroke();
    pen.restore();
    if (reached >= wire.length) return;
    const head = pointAlong(wire.points, reached);
    pool(pen, head, 1.7, WARM, 0.9);
    pen.fillStyle = '#fffaf0';
    pen.beginPath();
    pen.arc(head.x, head.y, 0.13, 0, 2 * Math.PI);
    pen.fill();
    return;
  }
  const spacing = 2.4;
  pen.strokeStyle = 'rgb(255 255 255 / 0.8)';
  pen.lineWidth = 0.075;
  for (let at = (time * 0.9) % spacing; at < wire.length; at += spacing) {
    const front = pointAlong(wire.points, at);
    const back = pointAlong(wire.points, at - 0.22);
    pen.beginPath();
    pen.moveTo(back.x, back.y);
    pen.lineTo(front.x, front.y);
    pen.stroke();
  }
}

function paintSource(pen: Pen, scene: MapScene, unit: number): void {
  const on = scene.stateOf(lastStep) === 'passed' && !scene.light.has(`${lastStep.id} `);
  if (on) pool(pen, CENTRE, 4.2, WARM, 0.2, 0.8);
  const { lit, dark, width, height } = spriteOf(null, unit);
  pen.drawImage(on ? lit : dark, -width / 2, -height / 2, width, height);
}

function paintSkill(pen: Pen, skill: Skill, scene: MapScene, unit: number): void {
  const state = scene.stateOf(skill);
  const half = pictureSize(skill);
  const active = scene.hovered === skill.id || scene.selected === skill.id;
  const landing = state === 'passed' ? scene.landing(skill) : 1;
  const { lit, dark, width, height } = spriteOf(skill, unit);
  pen.save();
  pen.translate(skill.at.x, skill.at.y);

  if (state === 'open') pool(pen, CENTRE, half.x * 1.9, WARM, active ? 0.34 : 0.22, 0.78);
  else if (active) pool(pen, CENTRE, half.x * 1.8, '#9fc6ff', 0.16, 0.78);

  pen.save();
  // A part that is put down comes from a little above.
  const size = 1 + 0.35 * (1 - landing) ** 2 + (scene.hovered === skill.id ? 0.04 : 0);
  pen.scale(size, size);
  pen.drawImage(state === 'locked' ? dark : lit, -width / 2, -height / 2, width, height);
  pen.restore();
  if (state === 'passed' && Array.isArray(skill.picture)) {
    for (const { light } of skill.picture) {
      if (light) pool(pen, CENTRE, 2.3, light, 0.75 * landing);
    }
  }
  paintName(pen, skill, state, scene);
  pen.restore();
}

function paintName(pen: Pen, skill: Skill, state: SkillState, scene: MapScene): void {
  pen.font = `600 ${NAME_SIZE}px ${scene.font}`;
  pen.textAlign = 'left';
  pen.textBaseline = 'middle';
  const { x, y, align } = namePlace(skill);
  const check = state === 'passed' ? 0.64 : 0;
  const width = pen.measureText(skill.title).width + check;
  const left = align === 'left' ? x : align === 'right' ? x - width : x - width / 2;
  // Wires can pass below a name.
  pen.strokeStyle = 'rgb(20 23 28 / 0.85)';
  pen.lineWidth = 0.24;
  pen.strokeText(skill.title, left + check, y);
  pen.fillStyle = state === 'locked' ? DIM : INK;
  pen.fillText(skill.title, left + check, y);
  if (check) {
    pen.beginPath();
    pen.moveTo(left + 0.02, y);
    pen.lineTo(left + 0.16, y + 0.15);
    pen.lineTo(left + 0.42, y - 0.17);
    pen.strokeStyle = GOOD;
    pen.lineWidth = 0.1;
    pen.stroke();
  }
  if (scene.selected === skill.id) {
    pen.fillStyle = ACCENT;
    pen.beginPath();
    pen.roundRect(left, y + 0.4, width, 0.09, 0.045);
    pen.fill();
  }
  if (scene.focused === skill.id) {
    pen.strokeStyle = ACCENT;
    pen.lineWidth = 0.08;
    pen.beginPath();
    pen.roundRect(left - 0.25, y - 0.45, width + 0.5, 1, 0.15);
    pen.stroke();
  }
}
