import { type BenchContext, useBench, useSetting } from '@livebench/module';
import { Button, useObservable } from '@livebench/ui';
import { ArrowLeft, Check } from 'lucide-react';
import type { HeightsView } from '../circuit.ts';
import { lessons } from '../content/index.ts';
import { LESSONS_SCREEN, openedFrom, openLesson, reachedSetting } from '../state.ts';
import type { Lesson } from '../types.ts';
import { Heights } from './heights.tsx';
import { LessonPage } from './lesson.tsx';
import { useWayBack } from './way-back.ts';

export function showLesson(bench: BenchContext, id: string | null): void {
  const screen = bench.screen.get();
  if (screen?.id !== LESSONS_SCREEN) openedFrom.set(screen);
  openLesson.set(id);
  bench.showScreen(LESSONS_SCREEN);
}

export function LessonsScreen() {
  const open = useObservable(openLesson);
  const lesson = lessons.find(({ id }) => id === open);
  return lesson ? <LessonPage key={lesson.id} lesson={lesson} /> : <Shelf />;
}

function Shelf() {
  const back = useWayBack();
  return (
    <main className="lessons">
      <header>
        <Button variant="quiet" onClick={back.go}>
          <ArrowLeft aria-hidden /> {back.title}
        </Button>
      </header>
      <div className="lessons-column">
        <h1>Lessons</h1>
        <p className="lessons-lead">
          Each one takes an idea apart in small steps. You answer first, and then the circuit shows
          the reason.
        </p>
        <div className="lessons-row">
          {lessons.map((lesson) => (
            <Card key={lesson.id} lesson={lesson} onOpen={() => openLesson.set(lesson.id)} />
          ))}
        </div>
      </div>
    </main>
  );
}

/** On the start screen. */
export function LessonsHome() {
  const bench = useBench();
  return (
    <section>
      <h2 className="lb-section-title">Lessons</h2>
      <div className="lessons-row lessons-first">
        {lessons.map((lesson) => (
          <Card key={lesson.id} lesson={lesson} onOpen={() => showLesson(bench, lesson.id)} />
        ))}
      </div>
    </section>
  );
}

function Card({ lesson, onOpen }: { lesson: Lesson; onOpen(): void }) {
  const { settings } = useBench();
  const [reached] = useSetting(settings, reachedSetting);
  const done = Math.min(reached[lesson.id] ?? 0, lesson.steps.length);
  const count = lesson.steps.length;
  return (
    <button type="button" className="lesson-card" onClick={onOpen}>
      <span className="lesson-card-picture">
        <Heights view={coverOf(lesson)} isSmall />
      </span>
      <strong>{lesson.title}</strong>
      <span>{lesson.summary}</span>
      <span className="lesson-card-state">
        {done === count ? (
          <>
            <Check aria-hidden /> Done
          </>
        ) : done > 0 ? (
          `Step ${done + 1} of ${count}`
        ) : (
          `${count} steps`
        )}
      </span>
    </button>
  );
}

/** The first complete circuit of the lesson. */
function coverOf({ steps }: Lesson): HeightsView {
  for (const { answered } of steps) {
    if (answered.view.kind === 'heights') return answered.view;
  }
  throw new Error('A lesson needs a circuit');
}
