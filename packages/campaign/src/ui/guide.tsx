import { catalog, nearestStandard, standardValues } from '@livebench/catalog';
import type { CircuitDocument } from '@livebench/document';
import { DraggedValueGhost, type PinOfPart, useBench, useValueDrag } from '@livebench/module';
import { Button, useObservable } from '@livebench/ui';
import { Check, Hand, Play, X } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { rules } from '../content/rules.ts';
import { type LoopReading, readLoop } from '../model/check.ts';
import {
  AGAIN,
  type FindPin,
  guideOf,
  judgeReading,
  readWatch,
  sumOf,
  theoryOf,
} from '../model/guide.ts';
import {
  type Handout,
  type Help,
  handoutOf,
  helpWith,
  isDone,
  type YoursOnBench,
} from '../model/helping.ts';
import { bonusKey } from '../model/progress.ts';
import { calculate, formulaOf } from '../model/theory.ts';
import type {
  Challenge,
  Exercise,
  Goal,
  Guess,
  Guide,
  GuideStep,
  Skill,
  Take,
  Watch,
} from '../model/types.ts';
import { useCampaign } from './context.ts';
import { FillIn } from './fill-in.tsx';
import { explainLoop, LoopShares } from './loop.tsx';
import { formatMoney } from './money.tsx';
import { formatValue, inSentence, keepUnits, Prose, partName } from './text.tsx';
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
        </ol>
        <Button variant="quiet" onClick={() => campaign.setGuided(false)}>
          On my own
        </Button>
      </header>
      {step && (
        <StepOnTheWay
          key={`${skill.id}/${step.id}`}
          skill={skill}
          challenge={challenge}
          guide={guide}
          step={step}
          done={worked.has(step.id)}
          next={steps[at + 1]?.title}
          onNext={() => (steps[at + 1] ? campaign.goTo(at + 1) : campaign.runCheck())}
        />
      )}
    </section>
  );
}

interface StepProps extends Open {
  guide: Guide;
  step: GuideStep;
  done: boolean;
  /** Undefined for the last one, which leads to the test. */
  next: string | undefined;
  onNext(): void;
}

function StepOnTheWay({ skill, challenge, guide, step, done, next, onNext }: StepProps) {
  const campaign = useCampaign();
  const document = useDocument();
  const { title, why, guess, take = [], change, act, watch, byHand } = step;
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
  const end = useRef<HTMLDivElement>(null);
  const stage = `${isGuessed} ${isSolved}`;
  const seen = useRef(stage);
  useEffect(() => {
    if (seen.current === stage) return;
    seen.current = stage;
    end.current?.scrollIntoView({ block: 'nearest' });
  }, [stage]);
  const help = useMemo(
    () => (document ? helpWith(document, challenge, guide, step, catalog) : null),
    [document, challenge, guide, step],
  );
  const hasWork = take.length > 0 || change !== undefined || watch !== undefined;
  const canHelp = hasWork && !byHand && help !== null && !isDone(help);
  // Other values may be the learner's own choice. All else has to be done to go on.
  const isOpen = canHelp && (help.waits || !isDone({ ...help, changes: [] }));
  const isYours = help?.yours ? help.yours.open.length > 0 : false;
  const wasYours = useRef(isYours);
  useEffect(() => {
    // Laying it is answered by the bench.
    if (wasYours.current && !isYours && showBench) campaign.tryOut(step);
    wasYours.current = isYours;
  }, [isYours, showBench, campaign, step]);
  const nextLabel = next ? `Next: ${next}` : 'Test it';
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
              isTaken={take.some((each) =>
                Object.values(handoutOf(challenge, each).params ?? {}).includes(sum.choose ?? ''),
              )}
            />
          )}
        </>
      )}
      {showBench && (
        <>
          {take.length > 0 && help && (
            <Takes takes={take} challenge={challenge} present={help.present} document={document} />
          )}
          {act && <Prose text={act} />}
          {canHelp && help.bridge && document && (
            <p className="guide-bridge" role="status">
              A wire connects <strong>{pinText(help.bridge.from, document)}</strong> with{' '}
              <strong>{pinText(help.bridge.to, document)}</strong>. In this circuit, they stay
              apart.
            </p>
          )}
          {canHelp && (
            <Button variant={isOpen ? 'primary' : 'quiet'} onClick={() => campaign.build(step)}>
              {helpLabel(help)}
            </Button>
          )}
          {help?.yours && document && (
            <YourWire key={help.yours.ask} yours={help.yours} document={document} />
          )}
          {watch && help && (
            <Watching
              find={help.find}
              watch={watch}
              goals={challenge.goals}
              ready={
                help.assembly.parts.length === 0 &&
                !help.waits &&
                !isYours &&
                (!canHelp || !help.bridge)
              }
            />
          )}
          <Button variant={isOpen || isYours ? 'quiet' : 'primary'} onClick={onNext}>
            {nextLabel}
          </Button>
        </>
      )}
      {theory && showBench && <Background step={theory} />}
      {!isGuessed && <div className="fill-help">{skip}</div>}
      <div ref={end} />
    </div>
  );
}

/** The step whose connection is still open, though its parts are there. */
export function useOpenStep(skill: Skill | null): number | null {
  const campaign = useCampaign();
  const guided = useObservable(campaign.guided);
  const { at } = useObservable(campaign.way);
  const document = useDocument();
  return useMemo(() => {
    const guide = skill && guideOf(skill);
    const step = guide?.steps[at];
    if (!guided || !step || !skill?.challenge || !document) return null;
    const { yours } = helpWith(document, skill.challenge, guide, step, catalog);
    if (!yours || yours.open.length === 0) return null;
    return guide.steps.findIndex((each) => each.yours?.ask === yours.ask);
  }, [skill, guided, at, document]);
}

interface YourWireProps {
  yours: YoursOnBench;
  document: CircuitDocument;
}

/** The one connection that takes the idea. It is named on request, and laid by the learner. */
function YourWire({ yours: { ask, because, open }, document }: YourWireProps) {
  const [isShown, setShown] = useState(false);
  if (open.length === 0) {
    return (
      <p className="your-wire" data-done role="status">
        <Check aria-hidden /> <Prose text={because} />
      </p>
    );
  }
  return (
    <div className="your-wire">
      <h4>{open.length > 1 ? 'These wires are yours' : 'This wire is yours'}</h4>
      <Prose text={ask} />
      {isShown ? (
        <ul>
          {open.map(([from, to]) => (
            <li key={`${from.part} ${from.terminal} ${to.part} ${to.terminal}`}>
              <strong>{pinText(from, document)}</strong> to <strong>{pinText(to, document)}</strong>
            </li>
          ))}
        </ul>
      ) : (
        <Button variant="quiet" onClick={() => setShown(true)}>
          Tell me where
        </Button>
      )}
    </div>
  );
}

function helpLabel({ assembly, bridge }: Help): string {
  if (bridge) return 'Put it right for me';
  if (assembly.parts.length > 1) return 'Put them in for me';
  if (assembly.parts.length === 1) return 'Put it in for me';
  return assembly.wires.length > 0 ? 'Connect it for me' : 'Change it for me';
}

/** Such as 'U1 (V+)'. Parts whose two ends are alike are named alone. */
function pinText({ part, terminal }: PinOfPart, document: CircuitDocument): string {
  const { name = '', type = '' } = document.parts[part] ?? {};
  const terminals = catalog.get(type)?.terminals ?? [];
  const label = terminals.find(({ id }) => id === terminal)?.label ?? terminal;
  const isEven = terminals.length === 2 && (terminal === 'a' || terminal === 'b');
  return terminals.length < 2 || isEven ? name : `${name} (${label})`;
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
          // Once it is answered, only the answer and what was picked are worth the room.
          if (picked !== null && index !== picked && index !== guess.right) return null;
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
function valueText({ type, preset, params }: Pick<Handout, 'type' | 'preset' | 'params'>): string {
  const units: Record<string, string> = { resistance: 'Ω', capacitance: 'F', inductance: 'H' };
  // An inductor also has a resistance, which is not what it is named after.
  const main = params?.inductance === undefined ? params : { inductance: params.inductance };
  const values = Object.entries(main ?? {}).flatMap(([name, value]) =>
    units[name] ? [formatValue(Number(value), units[name])] : [],
  );
  return [values.join(', ') || preset, inSentence(partName(type))].filter(Boolean).join(' ');
}

/** The open circuit as it is now. */
function useDocument(): CircuitDocument | null {
  const store = useObservable(useBench().circuit);
  const subscribe = useCallback(
    (changed: () => void) => store?.subscribe(changed) ?? (() => {}),
    [store],
  );
  return useSyncExternalStore(subscribe, () => store?.get() ?? null);
}

interface TakesProps {
  takes: Take[];
  challenge: Challenge;
  /** Those that are on the bench already. */
  present: Help['present'];
  document: CircuitDocument | null;
}

/** A longer list would push the rest of the step away once it is done. */
const MOST_LISTED = 4;

function Takes({ takes, challenge, present, document }: TakesProps) {
  const campaign = useCampaign();
  if (takes.length > MOST_LISTED && takes.every(({ part }) => present.get(part)?.isRight)) {
    return (
      <p className="takes-done">
        <Check aria-hidden /> All {takes.length} parts are on the bench.
      </p>
    );
  }
  return (
    <ul className="takes">
      {takes.map((take) => {
        const handout = handoutOf(challenge, take);
        const player = present.get(take.part);
        const isThere = player?.isRight ?? false;
        const own = document?.parts[player?.id ?? ''];
        return (
          <li key={take.part}>
            <button
              type="button"
              data-there={isThere || undefined}
              title="Drag it onto the bench"
              onPointerDown={(event) => {
                if (event.button !== 0) return;
                // Without capture the pointer reaches the bench.
                event.currentTarget.releasePointerCapture?.(event.pointerId);
                campaign.take(handout, true);
              }}
              onDragStart={(event) => event.preventDefault()}
              onKeyDown={(event) => {
                if (event.key !== 'Enter' && event.key !== ' ') return;
                event.preventDefault();
                campaign.take(handout, false);
              }}
            >
              {isThere ? <Check aria-label="On the bench" /> : <Hand aria-hidden />}
              <strong>{valueText(handout)}</strong>
              <span>
                {keepUnits(take.name ? `${take.name}, ${take.as}` : take.as)}
                {own && !isThere && <em>Yours: {valueText(own)}</em>}
                {own && isThere && take.name && own.name !== take.name && (
                  <em>{own.name} on your bench</em>
                )}
              </span>
            </button>
          </li>
        );
      })}
    </ul>
  );
}

/** Two seconds without a change count as settled. */
const STEADY_READS = 8;

const isStill = (values: (number | undefined)[]): boolean => {
  const known = values.filter((value) => value !== undefined);
  const [low, high] = [Math.min(...known), Math.max(...known)];
  return known.length === values.length && high - low <= 0.01 * Math.max(high, -low);
};

/** Often enough to follow a knob, and slow enough to read. */
const REFRESH = 250;
interface WatchingProps {
  watch: Watch;
  find: FindPin;
  goals: readonly Goal[];
  /** Whether everything that the step asks for is on the bench. Until then nothing is judged. */
  ready: boolean;
}

/** What the running bench shows, beside what the learner worked out. */
function Watching({ watch, find, goals, ready }: WatchingProps) {
  const { core, live, runCommand } = useBench();
  const [value, setValue] = useState<number | undefined>();
  const [shares, setShares] = useState<LoopReading | null>(null);
  const [isRunning, setRunning] = useState(false);
  /** Whether it has settled, as nobody should be told off while a capacitor still charges. */
  const [isSteady, setSteady] = useState(false);
  const loop = watch.loop ?? goals.find(({ id }) => id === watch.goal)?.loop;
  useEffect(() => {
    const recent: (number | undefined)[] = [];
    const read = () => {
      const [circuit, frame] = [live.get(), core.frame.get()];
      const started = frame !== null && frame.time > 0;
      setRunning(started);
      const now = circuit && started ? readWatch(watch, circuit, frame, find) : undefined;
      setValue(now);
      setShares(
        loop && circuit && started
          ? readLoop(loop, (signal) => readWatch({ about: '', signal }, circuit, frame, find))
          : null,
      );
      recent.push(now);
      if (recent.length > STEADY_READS) recent.shift();
      setSteady(recent.length === STEADY_READS && isStill(recent));
    };
    read();
    const timer = setInterval(read, REFRESH);
    return () => clearInterval(timer);
  }, [core, live, watch, find, loop]);
  const { about, expect } = watch;
  const unit = watch.signal.kind === 'voltage' ? 'V' : 'A';
  const judged = ready && value !== undefined ? judgeReading(watch, value, goals) : undefined;
  const verdict = judged === 'good' || isSteady ? judged : undefined;
  // Nobody wonders about a last digit, but a difference that shows needs a word.
  const isOff =
    verdict === 'near' ||
    (verdict === 'good' && !watch.goal && !!expect && Math.abs((value ?? 0) / expect) < 0.99);
  return (
    <dl className="watching" data-tone={verdict === 'near' ? undefined : verdict}>
      <div>
        <dt>{about}</dt>
        <dd className="lb-reading">
          {value === undefined ? '–' : formatValue(expect ? Math.abs(value) : tidy(value), unit)}
          {verdict === 'good' && <Check aria-label="As expected" />}
        </dd>
      </div>
      {expect !== undefined && (
        <div>
          <dt>Expected</dt>
          <dd>{formatValue(Number(expect.toPrecision(3)), unit)}</dd>
        </div>
      )}
      {ready && loop && <LoopShares loop={loop} reading={shares} />}
      {!isRunning && (
        <Button onClick={() => runCommand('transport.toggle')}>
          <Play aria-hidden /> Run and measure
        </Button>
      )}
      {isOff && watch.near && <p>{keepUnits(watch.near)}</p>}
      {verdict === 'far' && (
        <p role="status">
          That does not match.{' '}
          {keepUnits(
            (loop && explainLoop(loop, shares)) ??
              watch.far ??
              'Follow the wires and compare them with the text above.',
          )}
        </p>
      )}
    </dl>
  );
}

/** Less than anyone can measure is nothing. */
const tidy = (value: number) => (Math.abs(value) < 1e-6 ? 0 : value);

/** One line for the card on the bench: where the learner is. Leads back to the step. */
export function NowOnTheWay({ skill, onOpen }: { skill: Skill; onOpen(): void }) {
  const campaign = useCampaign();
  const guided = useObservable(campaign.guided);
  const { at } = useObservable(campaign.way);
  const steps = guideOf(skill)?.steps ?? [];
  if (!guided || steps.length === 0 || campaign.isSolved(skill)) return null;
  return (
    <button type="button" className="guide-now" onClick={onOpen}>
      <span>
        Step {at + 1} of {steps.length}
      </span>
      <strong>{steps[at]?.title}</strong>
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
