import { paintCable } from '@livebench/looks';
import { paths, skillById, skills } from '../../content/index.ts';
import { lessonKey, type TreeLesson } from '../../model/lessons.ts';
import type { SkillState } from '../../model/progress.ts';
import type { PathId, Skill } from '../../model/types.ts';
import type { Camera, View } from './camera.ts';
import {
  lastStep,
  NAME_SIZE,
  namePlace,
  pointAlong,
  stringOf,
  TAG,
  type Wire,
  wires,
} from './layout.ts';
import { type Sprite, spriteOf } from './pictures.ts';

export interface MapScene {
  /** As it should look now, which can lag behind the truth while an arrival is shown. */
  stateOf(skill: Skill): SkillState;
  lessons: readonly TreeLesson[];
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
/** The wire of the introduction. */
const PLAIN = '#c4cad3';
const WIRE = 0.1;
const PAPER = '#ddd5c2';
const PAPER_INK = '#2b2822';
const STRING = '#a89a7d';
const TITLE_SIZE = 0.42;

const colors = new Map<PathId | null, string>([
  [null, PLAIN],
  ...paths.map((path) => [path.id, path.color] as const),
]);
const colorOf = ({ from, to }: Wire): string => colors.get((to ?? from).path) ?? PLAIN;

/** The glow of a lamp or an LED. Nothing else on the map gives light. */
function glow(pen: Pen, color: string, strength: number): void {
  const radius = 1.5;
  pen.save();
  const light = pen.createRadialGradient(0, 0, 0, 0, 0, radius);
  light.addColorStop(0, color);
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

  pen.translate((view.width - view.inset) / 2, view.height / 2);
  pen.scale(camera.scale, camera.scale);
  pen.translate(-camera.x, -camera.y);

  const unit = camera.scale * pixelRatio;
  for (const wire of wires) {
    const live = scene.stateOf(wire.from) === 'passed' && !scene.light.has(wire.key);
    pen.globalAlpha = live ? 1 : 0.3;
    paintCable(pen, wire.points, live ? colorOf(wire) : '#59616e', WIRE, unit);
  }
  pen.globalAlpha = 1;
  for (const lesson of scene.lessons) paintString(pen, lesson);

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
  for (const lesson of scene.lessons) {
    const { x, y } = lesson.at;
    if (Math.abs(x - camera.x) > halfWidth || Math.abs(y - camera.y) > halfHeight) continue;
    paintLesson(pen, lesson, scene);
  }
}

/** It hangs down a little, as string does. */
function paintString(pen: Pen, lesson: TreeLesson): void {
  const { hole, end } = stringOf(lesson);
  pen.beginPath();
  pen.moveTo(hole.x, hole.y);
  pen.quadraticCurveTo((hole.x + end.x) / 2, Math.max(hole.y, end.y) + 0.3, end.x, end.y);
  pen.strokeStyle = STRING;
  pen.lineWidth = 0.055;
  pen.stroke();
}

/** A paper tag, tied to the part whose idea it explains. */
function paintLesson(pen: Pen, lesson: TreeLesson, scene: MapScene): void {
  const key = lessonKey(lesson.id);
  const { hole } = stringOf(lesson);
  const side = Math.sign(hole.x - lesson.at.x);
  const outline = (grow: number) => {
    const [x, y, cut] = [TAG.x + grow, TAG.y + grow, 0.36];
    pen.beginPath();
    for (const [a, b] of [
      [-x, -y],
      [x - cut, -y],
      [x, cut - y],
      [x, y - cut],
      [x - cut, y],
      [-x, y],
    ] as const) {
      pen.lineTo(side * a, b);
    }
    pen.closePath();
  };
  pen.save();
  pen.translate(lesson.at.x, lesson.at.y);
  if (scene.hovered === key) pen.scale(1.04, 1.04);
  pen.save();
  pen.translate(0.06, 0.09);
  outline(0);
  pen.fillStyle = 'rgb(0 0 0 / 0.45)';
  pen.fill();
  pen.restore();
  outline(0);
  pen.fillStyle = PAPER;
  pen.fill();

  const color = colors.get(skillById.get(lesson.for[0])?.path ?? null) ?? PLAIN;
  const [holeX, back] = [hole.x - lesson.at.x, -side * TAG.x];
  pen.fillStyle = color;
  pen.fillRect(side > 0 ? back : back - 0.16, -TAG.y, 0.16, 2 * TAG.y);
  pen.fillStyle = BENCH;
  pen.beginPath();
  pen.arc(holeX, 0, 0.11, 0, 2 * Math.PI);
  pen.fill();

  pen.font = `600 ${TITLE_SIZE}px ${scene.font}`;
  pen.textAlign = 'left';
  pen.textBaseline = 'middle';
  pen.fillStyle = PAPER_INK;
  // Between the coloured edge and the mark, which is on the side of the hole.
  const left = side > 0 ? 0.36 - TAG.x : 1.02 - TAG.x;
  const room = 2 * TAG.x - 1.38;
  const lines = wrapped(pen, lesson.title, room);
  const widest = Math.max(...lines.map((line) => pen.measureText(line).width));
  const size = TITLE_SIZE * Math.min(1, room / widest);
  pen.font = `600 ${size}px ${scene.font}`;
  lines.forEach((line, i) => {
    pen.fillText(line, left, (i - (lines.length - 1) / 2) * size * 1.15);
  });
  paintDone(pen, lesson, { x: holeX - side * 0.42, y: 0 });

  if (scene.selected === key || scene.focused === key) {
    outline(0.12);
    pen.strokeStyle = ACCENT;
    pen.lineWidth = scene.selected === key ? 0.1 : 0.06;
    pen.stroke();
  }
  pen.restore();
}

/** A tick when it is done, and before that a ring that fills with its steps. */
function paintDone(pen: Pen, { done, steps }: TreeLesson, { x, y }: { x: number; y: number }) {
  pen.lineWidth = 0.1;
  if (done === steps) {
    pen.beginPath();
    pen.moveTo(x - 0.18, y);
    pen.lineTo(x - 0.05, y + 0.14);
    pen.lineTo(x + 0.2, y - 0.17);
    pen.strokeStyle = '#2f7d46';
    pen.stroke();
    return;
  }
  const ring = (share: number, color: string) => {
    pen.beginPath();
    pen.arc(x, y, 0.17, -Math.PI / 2, (2 * share - 0.5) * Math.PI);
    pen.strokeStyle = color;
    pen.stroke();
  };
  pen.lineWidth = 0.07;
  ring(1, 'rgb(43 40 34 / 0.3)');
  if (done > 0) ring(done / steps, '#2f7d46');
}

/** Lines that are as even as the words allow. */
function wrapped(pen: Pen, text: string, width: number): string[] {
  if (pen.measureText(text).width <= width) return [text];
  const words = text.split(' ');
  const ways = words.slice(1).map((_, i) => {
    const lines = [words.slice(0, i + 1).join(' '), words.slice(i + 1).join(' ')];
    return { lines, widest: Math.max(...lines.map((line) => pen.measureText(line).width)) };
  });
  return ways.toSorted((a, b) => a.widest - b.widest)[0]?.lines ?? [text];
}

/** What travels along a wire. */
function paintCurrent(pen: Pen, wire: Wire, scene: MapScene): void {
  const { light, time } = scene;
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
    pen.fillStyle = '#fffaf0';
    pen.beginPath();
    pen.arc(head.x, head.y, 0.13, 0, 2 * Math.PI);
    pen.fill();
    return;
  }
  // Current runs only to what can be done next, so that motion means something.
  if (!wire.to || scene.stateOf(wire.to) !== 'open') return;
  const spacing = 2.4;
  pen.strokeStyle = 'rgb(255 255 255 / 0.6)';
  pen.lineWidth = 0.06;
  for (let at = (time * 0.9) % spacing; at < wire.length; at += spacing) {
    const front = pointAlong(wire.points, at);
    const back = pointAlong(wire.points, at - 0.22);
    pen.beginPath();
    pen.moveTo(back.x, back.y);
    pen.lineTo(front.x, front.y);
    pen.stroke();
  }
}

/** Draws nothing as long as the picture is still being painted. */
function drawSprite(pen: Pen, sprite: Sprite | undefined, isLit: boolean): void {
  if (!sprite) return;
  const { lit, dark, width, height } = sprite;
  pen.drawImage(isLit ? lit : dark, -width / 2, -height / 2, width, height);
}

function paintSource(pen: Pen, scene: MapScene, unit: number): void {
  const on = scene.stateOf(lastStep) === 'passed' && !scene.light.has(`${lastStep.id} `);
  drawSprite(pen, spriteOf(null, unit), on);
}

function paintSkill(pen: Pen, skill: Skill, scene: MapScene, unit: number): void {
  const state = scene.stateOf(skill);
  const landing = state === 'passed' ? scene.landing(skill) : 1;
  pen.save();
  pen.translate(skill.at.x, skill.at.y);

  pen.save();
  // A part that is put down comes from a little above.
  const size = 1 + 0.35 * (1 - landing) ** 2 + (scene.hovered === skill.id ? 0.04 : 0);
  pen.scale(size, size);
  drawSprite(pen, spriteOf(skill, unit), state !== 'locked');
  pen.restore();
  if (state === 'passed' && Array.isArray(skill.picture)) {
    for (const { light } of skill.picture) {
      if (light) glow(pen, light, 0.5 * landing);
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
  const mark = state === 'passed' ? 0.64 : state === 'open' ? 0.42 : 0;
  const width = pen.measureText(skill.title).width + mark;
  const left = align === 'left' ? x : align === 'right' ? x - width : x - width / 2;
  // Wires can pass below a name.
  pen.strokeStyle = BENCH;
  pen.lineWidth = 0.24;
  pen.strokeText(skill.title, left + mark, y);
  pen.fillStyle = state === 'locked' ? DIM : INK;
  pen.fillText(skill.title, left + mark, y);
  if (state === 'open') {
    pen.fillStyle = colors.get(skill.path) ?? PLAIN;
    pen.beginPath();
    pen.arc(left + 0.13, y, 0.13, 0, 2 * Math.PI);
    pen.fill();
  } else if (state === 'passed') {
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
