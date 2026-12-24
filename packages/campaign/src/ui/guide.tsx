import { nearestStandard, standardValues } from '@livebench/catalog';
import { DraggedValueGhost, useBench, useValueDrag } from '@livebench/module';
import { Button, useObservable } from '@livebench/ui';
import { Check, Flag, Hand, X } from 'lucide-react';
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { rules } from '../content/rules.ts';
import type { GoalResult } from '../model/check.ts';
import { AGAIN, guideOf, isOnBench, readWatch, sumOf, theoryOf } from '../model/guide.ts';
import { bonusKey } from '../model/progress.ts';
import { calculate, formulaOf, goalOf } from '../model/theory.ts';
import type {
  Challenge,
  Exercise,
  Guess,
  Guide,
  GuideStep,
  Skill,
  Take,
  Watch,
} from '../model/types.ts';
import { useCampaign } from './context.ts';
import { FillIn } from './fill-in.tsx';
import { formatMoney } from './money.tsx';
import { formatMeasured, formatValue, keepUnits, Prose, partName } from './text.tsx';
import { Background } from './theory.tsx';

interface Open {
  skill: Skill;
  challenge: Challenge;
}

/** Leads through a challenge, one short step at a time, for everyone who wants that. */
export function GuideSection({ skill, challenge }: Open) {
  const campaign = useCampaign();
  const guided = useObservable(campaign.guided);
  const { at, worked } = useObservable(campaign.way);
  const top = useRef<HTMLElement>(null);
  const shownAt = useRef(at);
  useEffect(() => {
    if (shownAt.current === at) return;
    shownAt.current = at;
    top.current?.scrollIntoView({ block: 'start' });
  }, [at]);
  const guide = guideOf(skill);
  if (!guide) return null;
  if (!guided) {
    return (
      <section className="guide-off">
        <Button onClick={() => campaign.setGuided(true)}>Work it out with me</Button>
      </section>
    );
  }
  const { steps } = guide;
  const step = steps[at];
  return (
    <section ref={top} className="guide" aria-label="Work it out">
      <header>
        <ol>
          {steps.map((each, index) => (
            <li key={each.id}>
              <button
                type="button"
                aria-current={index === at ? 'step' : undefined}
                aria-label={`Step ${index + 1}: ${each.title}`}
                title={each.title}
                data-done={worked.has(each.id) || undefined}
                onClick={() => campaign.goTo(index)}
              >
                {worked.has(each.id) && index !== at ? <Check aria-hidden /> : index + 1}
              </button>
            </li>
          ))}
          <li>
            <button
              type="button"
              aria-current={step ? undefined : 'step'}
              aria-label="Test"
              title="Test"
              onClick={() => campaign.goTo(steps.length)}
            >
              <Flag aria-hidden />
            </button>
          </li>
        </ol>
        <Button variant="quiet" onClick={() => campaign.setGuided(false)}>
          On my own
        </Button>
      </header>
      {step ? (
        <StepOnTheWay
          key={`${skill.id}/${step.id}`}
          skill={skill}
          challenge={challenge}
          step={step}
          done={worked.has(step.id)}
          next={steps[at + 1]?.title ?? 'Test it'}
          onNext={() => campaign.goTo(at + 1)}
        />
      ) : (
        <TestStep skill={skill} challenge={challenge} guide={guide} />
      )}
    </section>
  );
}

interface StepProps extends Open {
  step: GuideStep;
  done: boolean;
  next: string;
  onNext(): void;
}

function StepOnTheWay({ skill, challenge, step, done, next, onNext }: StepProps) {
  const campaign = useCampaign();
  const { title, why, guess, take = [], act, watch } = step;
  const [isGuessed, setGuessed] = useState(done || !guess);
  const [isSolved, setSolved] = useState(done);
  const theory = theoryOf(skill, step);
  const sum = sumOf(skill, step);
  // One thing at a time: what comes later would give away what is asked first.
  const showSum = sum && isGuessed;
  const showBench = isGuessed && (!sum || isSolved);
  useEffect(() => {
    if (showBench && !done) campaign.work(step);
  }, [showBench, done, campaign, step]);
  const skip = (
    <Button variant="quiet" onClick={onNext}>
      Skip this step
    </Button>
  );
  return (
    <div className="guide-step">
      <h3>{title}</h3>
      <Prose text={why} />
      {guess && <GuessCard guess={guess} done={done} onGuessed={() => setGuessed(true)} />}
      {showSum && (
        <>
          <h4>{keepUnits(sum.question)}</h4>
          <FillIn
            sum={sum}
            formula={formulaOf(theory ?? step, sum)}
            solved={isSolved}
            onSolved={() => setSolved(true)}
          >
            {skip}
          </FillIn>
          {isSolved && sum.choose !== undefined && (
            <Nearest
              value={calculate(theory ?? step, sum)}
              unit={sum.gives[1]}
              choose={sum.choose}
              isTaken={take.some(({ params = {} }) =>
                Object.values(params).includes(sum.choose ?? ''),
              )}
            />
          )}
        </>
      )}
      {showBench && (
        <>
          {take.length > 0 && <Takes takes={take} challenge={challenge} />}
          {act && <Prose text={act} />}
          {watch && <Watching watch={watch} />}
          <Button variant="primary" onClick={onNext}>
            Next: {next}
          </Button>
        </>
      )}
      {theory && showBench && <Background step={theory} />}
      {!isGuessed && <div className="fill-help">{skip}</div>}
    </div>
  );
}

interface GuessCardProps {
  guess: Guess;
  done: boolean;
  onGuessed(): void;
}

/** Nothing depends on the answer. Having thought of one is what counts. */
function GuessCard({ guess, done, onGuessed }: GuessCardProps) {
  const [picked, setPicked] = useState<number | null>(done ? guess.right : null);
  return (
    <div className="guess">
      <h4>{keepUnits(guess.question)}</h4>
      <ul>
        {guess.options.map((option, index) => {
          const isRight = picked !== null && index === guess.right;
          const isWrong = picked === index && !isRight;
          return (
            <li key={option}>
              <button
                type="button"
                disabled={picked !== null}
                data-tone={isRight ? 'right' : isWrong ? 'wrong' : undefined}
                onClick={() => {
                  setPicked(index);
                  onGuessed();
                }}
              >
                {isRight && <Check aria-label="Right" />}
                {isWrong && <X aria-label="Not quite" />}
                {keepUnits(option)}
              </button>
            </li>
          );
        })}
      </ul>
      {picked !== null && (
        <div role="status">
          <Prose text={guess.because} />
        </div>
      )}
    </div>
  );
}

/** The result as a part that can be bought. */
interface NearestProps {
  value: number;
  unit: string;
  choose: number;
  /** The step hands it out as a part, so there is no need to drag the value. */
  isTaken: boolean;
}

function Nearest({ value, unit, choose, isTaken }: NearestProps) {
  const { valueInHand } = useBench();
  const text = formatValue(choose, unit);
  const { dragged, onPointerDown } = useValueDrag(valueInHand, text.replace('\u202f', ' '));
  const isExact = Math.abs(value / choose - 1) < 0.005;
  const isStandard = nearestStandard(choose, standardValues('E24')) === choose;
  if (isTaken) {
    return isExact ? null : (
      <p>
        The nearest that you can buy is <strong>{text}</strong>.
      </p>
    );
  }
  return (
    <p className="guide-choice">
      {isExact ? 'Take' : isStandard ? 'The nearest that you can buy' : 'Take about'}{' '}
      <button
        type="button"
        className="fill-token"
        title="Drag it onto a part to change its value"
        onPointerDown={onPointerDown}
      >
        {text}
      </button>
      {dragged && <DraggedValueGhost text={text} {...dragged} />}
    </p>
  );
}

/** A value that shows on the part, such as '680 Ω'. */
function valueText({ type, preset, params }: Take): string {
  const units: Record<string, string> = { resistance: 'Ω', capacitance: 'F', inductance: 'H' };
  const values = Object.entries(params ?? {}).flatMap(([name, value]) =>
    units[name] ? [formatValue(Number(value), units[name])] : [],
  );
  return [values.join(', ') || preset, partName(type).toLowerCase()].filter(Boolean).join(' ');
}

function Takes({ takes, challenge }: { takes: Take[]; challenge: Challenge }) {
  const campaign = useCampaign();
  const store = useObservable(useBench().circuit);
  const subscribe = useCallback(
    (changed: () => void) => store?.subscribe(changed) ?? (() => {}),
    [store],
  );
  const document = useSyncExternalStore(subscribe, () => store?.get() ?? null);
  const given = new Set(challenge.given.map(({ id }) => id));
  return (
    <ul className="takes">
      {takes.map((take) => {
        const isThere = document !== null && isOnBench(document, take, given);
        return (
          <li key={take.as}>
            <button
              type="button"
              data-there={isThere || undefined}
              title="Drag it onto the bench"
              onPointerDown={(event) => {
                if (event.button !== 0) return;
                // Without capture the pointer reaches the bench.
                event.currentTarget.releasePointerCapture?.(event.pointerId);
                campaign.take(take, true);
              }}
              onDragStart={(event) => event.preventDefault()}
              onKeyDown={(event) => {
                if (event.key !== 'Enter' && event.key !== ' ') return;
                event.preventDefault();
                campaign.take(take, false);
              }}
            >
              {isThere ? <Check aria-label="On the bench" /> : <Hand aria-hidden />}
              <strong>{valueText(take)}</strong>
              <span>{keepUnits(take.as)}</span>
            </button>
          </li>
        );
      })}
    </ul>
  );
}

/** Often enough to follow a knob, and slow enough to read. */
const REFRESH = 250;
/** Models are a little more exact than a formula, so a small difference is no mistake. */
const CLOSE = 0.1;

/** What the running bench shows, beside what the learner worked out. */
function Watching({ watch }: { watch: Watch }) {
  const { core, live } = useBench();
  const [value, setValue] = useState<number | undefined>();
  const [isRunning, setRunning] = useState(false);
  useEffect(() => {
    const read = () => {
      const [circuit, frame] = [live.get(), core.frame.get()];
      const started = frame !== null && frame.time > 0;
      setRunning(started);
      setValue(circuit && started ? readWatch(watch, circuit, frame) : undefined);
    };
    read();
    const timer = setInterval(read, REFRESH);
    return () => clearInterval(timer);
  }, [core, live, watch]);
  const { about, expect } = watch;
  const unit = watch.signal.kind === 'voltage' ? 'V' : 'A';
  const isClose =
    value !== undefined &&
    expect !== undefined &&
    (expect === 0 ? Math.abs(value) < 0.03 : Math.abs(Math.abs(value) / expect - 1) < CLOSE);
  return (
    <dl className="watching" data-tone={isClose ? 'good' : undefined}>
      <div>
        <dt>{about}</dt>
        <dd className="lb-reading">
          {value === undefined ? '–' : formatValue(expect ? Math.abs(value) : tidy(value), unit)}
          {isClose && <Check aria-label="As expected" />}
        </dd>
      </div>
      {expect !== undefined && (
        <div>
          <dt>Expected</dt>
          <dd>{formatValue(Number(expect.toPrecision(3)), unit)}</dd>
        </div>
      )}
      {!isRunning && <p>Press Run to see what your bench says.</p>}
    </dl>
  );
}

/** Less than anyone can measure is nothing. */
const tidy = (value: number) => (Math.abs(value) < 1e-6 ? 0 : value);

function TestStep({ skill, challenge, guide }: Open & { guide: Guide }) {
  const campaign = useCampaign();
  const check = useObservable(campaign.check);
  const result = check.kind === 'done' && !check.outdated ? check.result : null;
  const predictions = guide.steps.flatMap((step) => {
    const sum = sumOf(skill, step);
    const { measuredBy } = sum ?? {};
    if (!sum || !measuredBy || measuredBy.bonus) return [];
    const measured: GoalResult | undefined = result?.goals[measuredBy.goal];
    const text = challenge.goals.find(({ id }) => id === measuredBy.goal)?.text ?? '';
    return [
      {
        key: step.id,
        text,
        unit: goalOf(challenge, measuredBy)?.unit ?? '',
        predicted: calculate(theoryOf(skill, step) ?? step, sum),
        measured: measured?.value ?? null,
      },
    ];
  });
  return (
    <div className="guide-step">
      <h3>Test it</h3>
      {predictions.map(({ key, text, unit, predicted, measured }) => (
        <dl key={key} className="watching">
          <p>{keepUnits(text)}</p>
          <div>
            <dt>You worked out</dt>
            <dd>{formatValue(predicted, unit)}</dd>
          </div>
          <div>
            <dt>The test measured</dt>
            <dd className="lb-reading">
              {measured === null ? '–' : formatMeasured(measured, unit)}
            </dd>
          </div>
        </dl>
      ))}
      {!result?.passed && (
        <p>
          Press <strong>Test my circuit</strong> below. It runs your circuit and measures every
          goal, as often as you like.
        </p>
      )}
    </div>
  );
}

/** One line for the card on the bench: where the learner is. Leads back to the step. */
export function NowOnTheWay({ skill, onOpen }: { skill: Skill; onOpen(): void }) {
  const campaign = useCampaign();
  const guided = useObservable(campaign.guided);
  const { at } = useObservable(campaign.way);
  const steps = guideOf(skill)?.steps ?? [];
  if (!guided || steps.length === 0 || campaign.isSolved(skill)) return null;
  return (
    <button type="button" className="guide-now" onClick={onOpen}>
      <span>{at < steps.length ? `Step ${at + 1} of ${steps.length}` : 'Last step'}</span>
      <strong>{steps[at]?.title ?? 'Test it'}</strong>
    </button>
  );
}

/** After the challenge: the same idea with other numbers. */
export function Again({ skill }: { skill: Skill }) {
  const guide = guideOf(skill);
  return guide ? <ExerciseCard key={skill.id} skill={skill} exercise={guide.again} /> : null;
}

export const isAgainOpen = (skill: Skill, bonuses: ReadonlySet<string>): boolean =>
  guideOf(skill) !== undefined && !bonuses.has(bonusKey(skill.id, AGAIN));

function ExerciseCard({ skill, exercise }: { skill: Skill; exercise: Exercise }) {
  const campaign = useCampaign();
  const { bonuses } = useObservable(campaign.progress);
  const wasSolved = bonuses.has(bonusKey(skill.id, AGAIN));
  const [isSolved, setSolved] = useState(wasSolved);
  const { story, sum, decoys, because } = exercise;
  return (
    <section className="again" id="campaign-again">
      <h3 className="lb-section-title">
        Now with other numbers {!wasSolved && <em>{formatMoney(rules.again)}</em>}
      </h3>
      <Prose text={story} />
      <FillIn
        sum={sum}
        formula={formulaOf({ id: AGAIN }, sum)}
        decoys={decoys}
        solved={isSolved}
        onSolved={() => {
          setSolved(true);
          campaign.understand(skill);
        }}
      />
      {isSolved && (
        <div role="status">
          <Prose text={because} />
        </div>
      )}
    </section>
  );
}
