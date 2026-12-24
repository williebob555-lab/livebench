import { useBench, useSetting } from '@livebench/module';
import { Button, useObservable } from '@livebench/ui';
import { ArrowLeft, ArrowRight, Check } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { isSettled, solve } from '../circuit.ts';
import { lessons } from '../content/index.ts';
import { openLesson, reachedSetting } from '../state.ts';
import type { Lesson, Line, Step, View } from '../types.ts';
import { Figure } from './figure.tsx';
import { Inline, MathText, Prose } from './math.tsx';
import { Question } from './question.tsx';

/** One lesson, over the whole window: the circuit on one side, the reasoning on the other. */
export function LessonPage({ lesson }: { lesson: Lesson }) {
  const { settings, circuit, showScreen } = useBench();
  const hasCircuit = useObservable(circuit) !== null;
  const [reached, setReached] = useSetting(settings, reachedSetting);
  const answered = Math.min(reached[lesson.id] ?? 0, lesson.steps.length);
  // A finished lesson starts at its beginning, to be read again.
  const [at, setAt] = useState(answered === lesson.steps.length ? 0 : answered);
  const step = lesson.steps[at];
  return (
    <main className="lesson">
      <header className="lesson-header">
        <Button variant="quiet" onClick={() => openLesson.set(null)}>
          <ArrowLeft aria-hidden /> All lessons
        </Button>
        {hasCircuit && (
          <Button variant="quiet" onClick={() => showScreen(null)}>
            Back to the bench
          </Button>
        )}
        <h1>{lesson.title}</h1>
        <ol className="lesson-steps" aria-label="Steps">
          {lesson.steps.map(({ id, title }, index) => (
            <li key={id}>
              <button
                type="button"
                title={title}
                aria-label={`Step ${index + 1}: ${title}`}
                aria-current={index === at ? 'step' : undefined}
                data-done={index < answered || undefined}
                disabled={index > answered}
                onClick={() => setAt(index)}
              >
                {index < answered && index !== at ? <Check aria-hidden /> : index + 1}
              </button>
            </li>
          ))}
        </ol>
      </header>
      {step ? (
        <StepPage
          key={step.id}
          step={step}
          isAnswered={at < answered}
          onAnswered={() => setReached({ ...reached, [lesson.id]: Math.max(answered, at + 1) })}
          onNext={() => setAt(at + 1)}
        />
      ) : (
        <Ending lesson={lesson} />
      )}
    </main>
  );
}

interface StepPageProps {
  step: Step;
  isAnswered: boolean;
  onAnswered(): void;
  onNext(): void;
}

function StepPage({ step, isAnswered, onAnswered, onNext }: StepPageProps) {
  const [supposed, setSupposed] = useState<View>();
  const view = isAnswered ? step.answered.view : (supposed ?? step.view);
  const lines = isAnswered ? step.answered.lines : step.lines;
  const next = useRef<HTMLButtonElement>(null);
  const [wasAnswered] = useState(isAnswered);
  useEffect(() => {
    if (!isAnswered || wasAnswered) return;
    next.current?.focus({ preventScroll: true });
    next.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }, [isAnswered, wasAnswered]);
  const heights = supposed?.kind === 'heights' && !isAnswered ? supposed : undefined;
  const canSettle = heights?.supposed && !isSettled(solve(heights));
  return (
    <div className="lesson-body">
      <section className="lesson-stage" aria-label="Circuit">
        <Figure view={view} />
        {canSettle && (
          <div className="lesson-suppose">
            <p>This is your answer. The two currents do not match, so it cannot stay like this.</p>
            <Button
              onClick={() => {
                const { supposed: _, ...free } = heights;
                setSupposed(free);
              }}
            >
              Let it go
            </Button>
          </div>
        )}
      </section>
      <article className="lesson-page lb-paper">
        <h2>{step.title}</h2>
        <Prose text={step.text} />
        {lines && <Lines lines={lines} known={step.lines?.length ?? 0} />}
        <Question
          ask={step.ask}
          isAnswered={isAnswered}
          onAnswered={onAnswered}
          onSuppose={setSupposed}
        />
        {isAnswered && (
          <footer className="lesson-insight">
            <Prose text={step.insight} />
            <Button ref={next} variant="primary" onClick={onNext}>
              Continue <ArrowRight aria-hidden />
            </Button>
          </footer>
        )}
      </article>
    </div>
  );
}

/** A calculation, one line below the other. Lines after the first `known` ones have just come. */
function Lines({ lines, known }: { lines: Line[]; known: number }) {
  return (
    <ol className="lesson-lines">
      {lines.map(({ math, why }, index) => (
        <li key={math} data-new={index >= known || undefined}>
          <MathText source={math} />
          {why && (
            <span>
              <Inline text={why} />
            </span>
          )}
        </li>
      ))}
    </ol>
  );
}

function Ending({ lesson }: { lesson: Lesson }) {
  const { circuit, showScreen } = useBench();
  const hasCircuit = useObservable(circuit) !== null;
  const following = lessons[lessons.indexOf(lesson) + 1];
  const last = lesson.steps.at(-1);
  return (
    <div className="lesson-body">
      <section className="lesson-stage" aria-label="Circuit">
        {last && <Figure view={last.answered.view} />}
      </section>
      <article className="lesson-page lb-paper">
        <h2>What you know now</h2>
        <ol className="lesson-insights">
          {lesson.steps.map(({ id, insight }) => (
            <li key={id}>
              <Prose text={insight} />
            </li>
          ))}
        </ol>
        <footer className="lesson-ways">
          {hasCircuit && (
            <Button variant="primary" onClick={() => showScreen(null)}>
              Back to the bench
            </Button>
          )}
          {following && (
            <Button
              variant={hasCircuit ? 'normal' : 'primary'}
              onClick={() => openLesson.set(following.id)}
            >
              Next: {following.title} <ArrowRight aria-hidden />
            </Button>
          )}
          <Button variant="quiet" onClick={() => openLesson.set(null)}>
            All lessons
          </Button>
        </footer>
      </article>
    </div>
  );
}
