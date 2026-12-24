import type { LessonInfo } from '@livebench/module';
import { lessonPlaces } from '../content/index.ts';
import type { LessonPlace, Skill } from './types.ts';

/** A lesson that can be opened, with its place on the skill tree. */
export interface TreeLesson extends LessonInfo, LessonPlace {
  /** How many of its steps are done. */
  done: number;
}

/** What `campaign.selected` holds while a lesson is selected on the tree. */
export const lessonKey = (id: string): string => `lesson:${id}`;

/** Leaves out the places of lessons that are not written yet. */
export function lessonsOnTree(
  all: readonly LessonInfo[],
  reached: Readonly<Record<string, number>>,
): TreeLesson[] {
  return all.flatMap((lesson) => {
    const place = lessonPlaces.find(({ id }) => id === lesson.id);
    if (!place) return [];
    return [{ ...lesson, ...place, done: Math.min(reached[lesson.id] ?? 0, lesson.steps) }];
  });
}

export const lessonsFor = (skill: Skill, lessons: readonly TreeLesson[]): TreeLesson[] =>
  lessons.filter((lesson) => lesson.for.includes(skill.id));

export const lessonState = ({ done, steps }: TreeLesson): string =>
  done === steps ? 'done' : done > 0 ? `step ${done + 1} of ${steps}` : `${steps} steps`;
