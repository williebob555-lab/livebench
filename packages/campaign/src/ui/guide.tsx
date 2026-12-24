import { catalog } from '@livebench/catalog';
import type { CircuitDocument } from '@livebench/document';
import { type PinOfPart, useBench } from '@livebench/module';
import { Button, IconButton, parseQuantity, useObservable } from '@livebench/ui';
import { Check, ChevronLeft, ChevronRight, Hand, Play } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { rules } from '../content/rules.ts';
import { type LoopReading, readLoop } from '../model/check.ts';
import {
  AGAIN,
  type FindPin,
  guideOf,
  judgeAnswer,
  judgeReading,
  readWatch,
  sumOf,
  theoryOf,
  type Verdict,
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
  Guide,
  GuideStep,
  Loop,
  Skill,
  Sum,
  Take,
  Watch,
} from '../model/types.ts';
import { useCampaign } from './context.ts';
import { FillIn } from './fill-in.tsx';
import { explainLoop, LoopShares } from './loop.tsx';
import { formatMoney } from './money.tsx';
import { formatValue, inSentence, keepUnits, Prose, partName } from './text.tsx';

interface Open {
  skill: Skill;
  challenge: Challenge;
}

/** Leads through a challenge, one thing to do at a time, for everyone who wants that. */
export function GuideSection({ skill, challenge, onHelp }: Open & { onHelp(): void }) {
  const campaign = useCampaign();
  const { at, worked } = useObservable(campaign.way);
  const [hasBegun, setBegun] = useState(at > 0 || worked.size > 0);
  const guide = guideOf(skill);
  const step = guide?.steps[at];
  if (!guide || !step) return null;
  if (!hasBegun) {
    return (
      <section className="guide" aria-label="Work it out">
        <Prose text={challenge.brief} />
        <Button variant="primary" onClick={() => setBegun(true)}>
          Show me the way
        </Button>
        <Button variant="quiet" onClick={() => campaign.setGuided(false)}>
          I’ll do it on my own
        </Button>
      </section>
    );
  }
  const { steps } = guide;
  return (
    <section className="guide" aria-label="Work it out">
      <header>
        <IconButton
          title="Step back"
          disabled={at === 0}
          onClick={() => campaign.goTo(Math.max(0, at - 1))}
        >
          <ChevronLeft />
        </IconButton>
        <span>
          Step {at + 1} of {steps.length}
        </span>
        <IconButton
          title="Skip this step"
          disabled={at === steps.length - 1}
          onClick={() => campaign.goTo(at + 1)}
        >
          <ChevronRight />
        </IconButton>
      </header>
      <StepOnTheWay
        key={`${skill.id}/${step.id}`}
        skill={skill}
        challenge={challenge}
        guide={guide}
        step={step}
        done={worked.has(step.id)}
        isLast={at === steps.length - 1}
        onHelp={onHelp}
        onNext={() => (steps[at + 1] ? campaign.goTo(at + 1) : campaign.runCheck())}
      />
    </section>
  );
}

interface StepProps extends Open {
  guide: Guide;
  step: GuideStep;
  done: boolean;
  /** It leads to the test. */
  isLast: boolean;
  onNext(): void;
  onHelp(): void;
}

/** What a step asks for, in this order. Only one of them is on show. */
type Task = 'value' | 'build' | 'wire' | 'hand' | 'look' | 'next';

function StepOnTheWay({ skill, challenge, guide, step, done, isLast, onNext, onHelp }: StepProps) {
  const campaign = useCampaign();
  const { runCommand } = useBench();
  const document = useDocument();
  const { title, why, take = [], change, act, watch, byHand } = step;
  const [isKnown, setKnown] = useState(done);
  const [isHandled, setHandled] = useState(false);
  const theory = theoryOf(skill, step);
  const sum = sumOf(skill, step);
  const help = useMemo(
    () => (document ? helpWith(document, challenge, guide, step, catalog) : null),
    [document, challenge, guide, step],
  );
  const naming: Naming = useCallback(
    (text) => nameParts(text, guide, help, document),
    [guide, help, document],
  );
  const hasWork = [take[0], change, watch, step.yours].some((each) => each !== undefined);
  const canHelp = hasWork && !byHand && help !== null && !isDone(help);
  // Other values may be the learner's own choice. All else has to be done to go on.
  const isOpen = canHelp && (help.waits || !isDone({ ...help, changes: [] }));
  const isYours = (help?.yours?.open.length ?? 0) > 0;
  const wasYours = useRef(isYours);
  useEffect(() => {
    // Laying it is answered by the bench.
    if (wasYours.current && !isYours) campaign.tryOut(step);
    wasYours.current = isYours;
  }, [isYours, campaign, step]);
  // A value is only asked for where it goes onto the bench, and is not there yet.
  const asksValue =
    sum?.choose !== undefined &&
    !isKnown &&
    help !== null &&
    (help.waits || take.some(({ part }) => !help.present.get(part)?.isRight));
  const isBuilt = help !== null && isDone({ ...help, changes: [] }) && !help.waits && !isYours;
  const reading = useReading(watch, help?.find, challenge.goals, isBuilt);
  // Some steps are nothing but wires to lay. Others only ask to turn a knob.
  const [hadWork] = useState(!isBuilt);
  const isByHand = byHand ? !isBuilt || !watch : act !== undefined && !hasWork;
  const task: Task = asksValue
    ? 'value'
    : isOpen
      ? 'build'
      : isYours && hasWork
        ? 'wire'
        : isByHand && !isHandled && !done
          ? 'hand'
          : watch && reading.verdict !== 'good' && reading.verdict !== 'near'
            ? 'look'
            : 'next';
  useEffect(() => {
    if (task === 'next' && !done) campaign.work(step);
  }, [task, done, campaign, step]);
  const now = useRef<HTMLDivElement>(null);
  const shown = task;
  const seen = useRef(shown);
  useEffect(() => {
    if (seen.current === shown) return;
    seen.current = shown;
    now.current?.scrollIntoView({ block: 'nearest' });
  }, [shown]);
  const instruction = {
    value: sum?.question ?? '',
    build: help ? orderFor(help, take, document) : '',
    wire: 'Lay the last wire yourself.',
    hand: 'Do this on the bench.',
    look: reading.isRunning
      ? byHand && !hadWork
        ? 'Do this on the bench.'
        : 'Compare it with what you expected.'
      : 'Switch it on and look.',
    next: isLast ? 'Everything is in place. See if it holds.' : '',
  }[task];
  return (
    <div className="guide-step">
      <h3>{title}</h3>
      <Prose text={naming(why)} />
      {help?.yours && !isYours && document && task !== 'value' && task !== 'build' && (
        <p className="your-wire" data-done role="status">
          <Check aria-hidden /> <Prose text={naming(help.yours.because)} />
        </p>
      )}
      {task === 'next' && watch && <Watching watch={watch} reading={reading} naming={naming} />}
      <div ref={now} className="now" data-task={task}>
        {instruction && (
          <h4>
            <span className="now-label">Now</span> {keepUnits(naming(instruction))}
          </h4>
        )}
        {task === 'value' && sum && (
          <ValueTask
            sum={sum}
            exact={calculate(theory ?? step, sum)}
            onKnown={() => {
              setKnown(true);
              campaign.work(step);
            }}
            onHelp={onHelp}
          />
        )}
        {task === 'build' && help && (
          <>
            {sum?.choose !== undefined && (
              <Nearest
                value={calculate(theory ?? step, sum)}
                unit={sum.gives[1]}
                choose={sum.choose}
              />
            )}
            {help.bridge && document && (
              <p className="guide-bridge" role="status">
                A wire connects <strong>{pinText(help.bridge.from, document)}</strong> with{' '}
                <strong>{pinText(help.bridge.to, document)}</strong>. In this circuit, they stay
                apart.
              </p>
            )}
            {take.length > 0 && (
              <Takes
                takes={take}
                challenge={challenge}
                present={help.present}
                document={document}
              />
            )}
            {act && <Prose text={naming(act)} />}
            <Button variant="primary" onClick={() => campaign.build(step)}>
              {helpLabel(help)}
            </Button>
          </>
        )}
        {task === 'wire' && help?.yours && document && (
          <YourWire
            key={help.yours.ask}
            yours={{ ...help.yours, ask: naming(help.yours.ask) }}
            document={document}
          />
        )}
        {task === 'hand' && (
          <>
            {take.length > 0 && (
              <Takes
                takes={take}
                challenge={challenge}
                present={help?.present ?? new Map()}
                document={document}
              />
            )}
            {act && <Prose text={naming(act)} />}
            <Button variant="primary" onClick={() => setHandled(true)}>
              Done
            </Button>
          </>
        )}
        {task === 'look' && watch && (
          <>
            {byHand && !hadWork && act && <Prose text={naming(act)} />}
            <Watching watch={watch} reading={reading} naming={naming} />
            {!reading.isRunning && (
              <Button variant="primary" onClick={() => runCommand('transport.toggle')}>
                <Play aria-hidden /> Run and measure
              </Button>
            )}
            {canHelp && (
              <Button onClick={() => campaign.build(step)}>
                {help.changes.length > 0 ? 'Use the worked-out value' : helpLabel(help)}
              </Button>
            )}
          </>
        )}
        {task === 'next' && (
          <Button variant="primary" onClick={onNext}>
            {isLast ? 'Test my circuit' : 'Next step'}
          </Button>
        )}
      </div>
    </div>
  );
}

/** The most that an instruction names one by one. */
const FEW = 2;

/** What there is to do on the bench, in one sentence. */
function orderFor(
  { assembly, bridge, changes, present }: Help,
  takes: Take[],
  document: CircuitDocument | null,
): string {
  if (bridge) return 'One wire is in the wrong place. Take it out.';
  const { parts } = assembly;
  if (parts.length > FEW) return `Put these ${parts.length} parts on the bench.`;
  const [first, second] = parts.map((part) => valueText(part));
  if (first && first === second) return `Put two ${first}s on the bench.`;
  if (parts.length > 0) {
    return `Put ${parts.map((part) => `a ${valueText(part)}`).join(' and ')} on the bench.`;
  }
  if (assembly.wires.length > 0) return 'Lay the wires.';
  const [change] = changes;
  const part = document?.parts[change?.id ?? ''];
  if (!change || !part) return 'Change the values.';
  const name = takes.length > 0 || present.size > 0 ? part.name : 'it';
  return `Change ${name} to ${valueText({ type: part.type, params: change.params, ...(change.preset !== undefined && { preset: change.preset }) }, true)}.`;
}

type Naming = (text: string) => string;

/** Puts in for '{r1}' how this part is called on the learner's bench. */
function nameParts(
  text: string,
  guide: Guide,
  help: Help | null,
  document: CircuitDocument | null,
): string {
  return text.replace(/\{(\w+)\}/g, (_, id: string) => {
    const name = document?.parts[help?.present.get(id)?.id ?? '']?.name;
    const take = guide.steps.flatMap((step) => step.take ?? []).find(({ part }) => part === id);
    return name || `the ${take?.as ?? id}`;
  });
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
function YourWire({ yours: { ask, open }, document }: YourWireProps) {
  const [isShown, setShown] = useState(false);
  return (
    <div className="your-wire">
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

interface ValueTaskProps {
  sum: Sum;
  exact: number;
  onKnown(): void;
  /** Shows how to work it out. */
  onHelp(): void;
}

/** Asks for the value that a part has to have. */
function ValueTask({ sum, exact, onKnown, onHelp }: ValueTaskProps) {
  const [advice, setAdvice] = useState<string | null>(null);
  const [, unit] = sum.gives;
  return (
    <form
      className="value-task"
      onSubmit={(event) => {
        event.preventDefault();
        const text = String(new FormData(event.currentTarget).get('value') ?? '');
        const value = parseQuantity(text, unit);
        if (value === null || value <= 0) {
          setAdvice(`Type a value with its unit, such as ${formatValue(470, unit)}.`);
          return;
        }
        const { isRight, says } = judgeAnswer(sum, exact, value);
        if (isRight) return onKnown();
        setAdvice(says ?? `${formatValue(value, unit)} does not fit yet.`);
      }}
    >
      <div>
        <input name="value" type="text" aria-label="Your value" placeholder="Your value" />
        <Button variant="primary" type="submit">
          Check
        </Button>
      </div>
      {advice && <p role="status">{keepUnits(advice)}</p>}
      <Button variant="quiet" onClick={onHelp}>
        How do I work that out?
      </Button>
      {advice && (
        <Button variant="quiet" onClick={onKnown}>
          Give me the value
        </Button>
      )}
    </form>
  );
}

/** The result as a part that can be bought. */
interface NearestProps {
  value: number;
  unit: string;
  choose: number;
}

function Nearest({ value, unit, choose }: NearestProps) {
  if (Math.abs(value / choose - 1) < 0.005) return null;
  return (
    <p>
      Exactly, it would be {formatValue(value, unit)}. The nearest that you can buy is{' '}
      <strong>{formatValue(choose, unit)}</strong>.
    </p>
  );
}

/** A value that shows on the part, such as '680 Ω'. */
function valueText(
  { type, preset, params }: Pick<Handout, 'type' | 'preset' | 'params'>,
  isBare = false,
): string {
  const units: Record<string, string> = { resistance: 'Ω', capacitance: 'F', inductance: 'H' };
  // An inductor also has a resistance, which is not what it is named after.
  const main = params?.inductance === undefined ? params : { inductance: params.inductance };
  const values = Object.entries(main ?? {}).flatMap(([name, value]) =>
    units[name] ? [formatValue(Number(value), units[name])] : [],
  );
  const value = values.join(', ') || preset;
  if (isBare && value) return value;
  return [value, inSentence(partName(type))].filter(Boolean).join(' ');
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

interface Reading {
  value: number | undefined;
  /** Undefined as long as there is nothing to judge. */
  verdict: Verdict | undefined;
  shares: LoopReading | null;
  loop: Loop | undefined;
  isRunning: boolean;
}

/** Follows what the running bench shows at the place of a watch. */
function useReading(
  watch: Watch | undefined,
  find: FindPin | undefined,
  goals: readonly Goal[],
  /** Whether everything that the step asks for is on the bench. Until then nothing is judged. */
  ready: boolean,
): Reading {
  const { core, live } = useBench();
  const [value, setValue] = useState<number | undefined>();
  const [shares, setShares] = useState<LoopReading | null>(null);
  const [isRunning, setRunning] = useState(false);
  /** Whether it has settled, as nobody should be told off while a capacitor still charges. */
  const [isSteady, setSteady] = useState(false);
  const loop = watch?.loop ?? goals.find(({ id }) => id === watch?.goal)?.loop;
  useEffect(() => {
    if (!watch || !find) return;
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
  const judged = watch && ready && value !== undefined ? judgeReading(watch, value, goals) : null;
  const verdict = judged === 'good' || isSteady ? (judged ?? undefined) : undefined;
  return { value, verdict, shares, loop, isRunning };
}

/** What the running bench shows, beside what the learner worked out. */
interface WatchingProps {
  watch: Watch;
  reading: Reading;
  naming: Naming;
}

function Watching({ watch, reading, naming }: WatchingProps) {
  const { value, verdict, shares, loop } = reading;
  const { about, expect } = watch;
  const unit = watch.signal.kind === 'voltage' ? 'V' : 'A';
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
      {verdict && loop && <LoopShares loop={loop} reading={shares} />}
      {isOff && watch.near && <p>{keepUnits(watch.near)}</p>}
      {verdict === 'far' && (
        <p role="status">
          That does not match.{' '}
          {keepUnits(
            (loop && explainLoop(loop, shares)) ??
              (watch.far && naming(watch.far)) ??
              'Follow the wires and compare them with the text above.',
          )}
        </p>
      )}
    </dl>
  );
}

/** Less than anyone can measure is nothing. */
const tidy = (value: number) => (Math.abs(value) < 1e-6 ? 0 : value);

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
    <details className="again" id="campaign-again" open={!wasSolved || undefined}>
      <summary>
        Try it with other numbers {!wasSolved && <em>{formatMoney(rules.again)}</em>}
      </summary>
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
    </details>
  );
}
