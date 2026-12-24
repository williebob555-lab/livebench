import type { Setting } from '@livebench/module';
import { Observable } from '@livebench/ui';

export const LESSONS_SCREEN = 'lessons.screen';

/** The lesson on the page, or null for the list of all. */
export const openLesson = new Observable<string | null>(null);

/** The screen that the lessons were opened from, or null for the bench or the start screen. */
export const openedFrom = new Observable<{ id: string; title: string } | null>(null);

/** How many steps of each lesson have been answered. */
export const reachedSetting: Setting<Readonly<Record<string, number>>> = {
  key: 'lessons.reached',
  default: {},
  accepts: (value): value is Record<string, number> =>
    typeof value === 'object' &&
    value !== null &&
    Object.values(value).every((count) => typeof count === 'number'),
};
