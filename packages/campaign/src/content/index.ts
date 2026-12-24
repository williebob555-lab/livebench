import type { Skill } from '../model/types.ts';
import { amplifiers } from './amplifiers.ts';
import { distortion } from './distortion.ts';
import { introduction } from './introduction.ts';
import { logic } from './logic.ts';
import { power } from './power.ts';
import { salvage } from './salvage.ts';
import { speakers } from './speakers.ts';
import { tone } from './tone.ts';

export { lessonPlaces } from './lessons.ts';
export { paths } from './paths.ts';
export { partPrice, rules } from './rules.ts';
export { equipment } from './shop.ts';

export const skills: Skill[] = [
  ...introduction,
  ...power,
  ...tone,
  ...amplifiers,
  ...distortion,
  ...speakers,
  ...logic,
  ...salvage,
];

export const skillById: ReadonlyMap<string, Skill> = new Map(
  skills.map((skill) => [skill.id, skill]),
);
