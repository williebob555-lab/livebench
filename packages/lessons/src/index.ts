import type { BenchModule } from '@livebench/module';
import { BookOpen } from 'lucide-react';
import { lessons } from './content/index.ts';
import { LESSONS_SCREEN, reachedSetting } from './state.ts';
import './ui/lessons.css';
import { LessonsHome, LessonsScreen, showLesson } from './ui/shelf.tsx';

/** Pages that explain one idea each, apart from any challenge. */
export const lessonsModule: BenchModule = {
  id: 'lessons',
  lessons: {
    all: lessons.map(({ id, title, summary, steps }) => ({
      id,
      title,
      summary,
      steps: steps.length,
    })),
    reached: ({ settings }) => settings.watch(reachedSetting),
    open: showLesson,
  },
  screens: [{ id: LESSONS_SCREEN, title: 'Lessons', component: LessonsScreen }],
  home: [{ id: 'lessons.home', component: LessonsHome }],
  commands: [
    {
      id: 'lessons.browse',
      title: 'Lessons',
      description:
        'Explains how circuits work, one idea at a time, and where the formulas come from.',
      icon: BookOpen,
      keywords: ['learn', 'theory', 'formula', 'explain', 'teach', 'course'],
      menu: { name: 'Help', group: 1 },
      run: (bench) => showLesson(bench, null),
    },
    // Anything can lead to a lesson by running its command, for example 'lessons.ohms-law'.
    ...lessons.map(({ id, title, summary }) => ({
      id: `lessons.${id}`,
      title: `Lesson: ${title}`,
      description: summary,
      icon: BookOpen,
      keywords: ['learn', 'theory', 'formula'],
      run: (bench: Parameters<typeof showLesson>[0]) => showLesson(bench, id),
    })),
  ],
};
