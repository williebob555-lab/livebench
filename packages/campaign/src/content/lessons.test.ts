import { expect, test } from 'vitest';
import { lessonsOnTree } from '../model/lessons.ts';
import { NAME_SIZE, namePlace, pictureSize, TAG } from '../ui/map/layout.ts';
import { lessonPlaces, paths, skillById, skills } from './index.ts';

interface Box {
  name: string;
  left: number;
  right: number;
  top: number;
  bottom: number;
}

const around = (
  name: string,
  x: number,
  y: number,
  halfWidth: number,
  halfHeight: number,
): Box => ({
  name,
  left: x - halfWidth,
  right: x + halfWidth,
  top: y - halfHeight,
  bottom: y + halfHeight,
});

const tags = lessonPlaces.map(({ id, at }) => around(id, at.x, at.y, TAG.x, TAG.y));
const rest = [
  around('the source', 0, 0, 2.4, 1.8),
  ...skills.flatMap((skill) => {
    const { at, id, title } = skill;
    const half = pictureSize(skill);
    const name = namePlace(skill);
    // Letters are about half as wide as high.
    const width = title.length * NAME_SIZE * 0.52 + 0.64;
    const shift = { left: width / 2, right: -width / 2, center: 0 }[name.align];
    return [
      around(id, at.x, at.y, half.x, half.y),
      around(`the name of ${id}`, at.x + name.x + shift, at.y + name.y, width / 2, 0.4),
    ];
  }),
  ...paths.map(({ id, sign, promise }) =>
    around(`the sign of ${id}`, sign.x, sign.y + 0.35, promise.length * 0.135, 1.05),
  ),
];

test('the tags of all lessons, also of planned ones, have room on the map', () => {
  const overlaps = tags.flatMap((tag, i) =>
    [...rest, ...tags.slice(i + 1)]
      .filter(
        (box) =>
          tag.left < box.right &&
          tag.right > box.left &&
          tag.top < box.bottom &&
          tag.bottom > box.top,
      )
      .map((box) => `${tag.name} covers ${box.name}`),
  );
  expect(overlaps).toEqual([]);
});

test('every lesson has one place, close to the skill that it hangs on', () => {
  expect(new Set(lessonPlaces.map(({ id }) => id)).size).toBe(lessonPlaces.length);
  for (const { id, at, for: uses } of lessonPlaces) {
    for (const use of uses) expect(skillById.has(use), `${id} helps with ${use}`).toBe(true);
    const skill = skillById.get(uses[0])?.at ?? { x: 0, y: 0 };
    expect(Math.hypot(at.x - skill.x, at.y - skill.y), id).toBeLessThan(8);
  }
});

test('a lesson is on the tree once it is written, and a recalled one helps with its challenge', () => {
  const lesson = { id: 'ohms-law', title: 'Volts', summary: '', steps: 4 };
  expect(lessonsOnTree([], {})).toEqual([]);
  expect(lessonsOnTree([lesson], { 'ohms-law': 9 })).toMatchObject([{ id: 'ohms-law', done: 4 }]);
  for (const { id, challenge } of skills) {
    if (!challenge?.recall) continue;
    for (const lesson of challenge.recall.lessons) {
      expect(lessonPlaces.find((place) => place.id === lesson)?.for).toContain(id);
    }
  }
});
