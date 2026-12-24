import { catalog } from '@livebench/catalog';
import { useBench } from '@livebench/module';
import { Button, Dialog, formatQuantity, IconButton, useObservable } from '@livebench/ui';
import { BookOpen, Flame, GraduationCap, Pin, PinOff, RotateCcw, Volume2 } from 'lucide-react';
import {
  type ReactNode,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react';
import { type CheckState, goalsCard, type Winnings } from '../campaign.ts';
import { type DestroyedPart, hasListening, type Obstacle } from '../model/check.ts';
import { guideOf, theoryOf } from '../model/guide.ts';
import type { Challenge, Debrief, Recall, Skill } from '../model/types.ts';
import { useCampaign } from './context.ts';
import { GoalList, Miss, TestButton } from './goals.tsx';
import { Again, GuideSection, isAgainOpen, useDocument, useOpenStep } from './guide.tsx';
import { formatMoney } from './money.tsx';
import { RESTART } from './reset.tsx';
import { keepUnits, Prose, partName } from './text.tsx';
import { Background } from './theory.tsx';

/** Beside the bench: what to build, whether it works, and help on the way. */
export function ChallengePanel() {
  const campaign = useCampaign();
  const skill = useObservable(campaign.current);
  if (!skill?.challenge) {
    return (
      <div className="challenge lb-paper">
        <div className="challenge-empty lb-paper">
          <p>This circuit is free of rules. Challenges are part of the campaign.</p>
          <Button onClick={() => campaign.show('tree')}>
            <GraduationCap aria-hidden /> Skill tree
          </Button>
        </div>
      </div>
    );
  }
  return <OpenChallenge key={skill.id} skill={skill} challenge={skill.challenge} />;
}

function OpenChallenge({ skill, challenge }: { skill: Skill; challenge: Challenge }) {
  const campaign = useCampaign();
  const check = useObservable(campaign.check);
  const { bonuses } = useObservable(campaign.progress);
  const guided = useObservable(campaign.guided);
  const [celebrated, setCelebrated] = useState<Winnings | null>(null);
  const [idea, setIdea] = useState(false);
  // Read, and put aside to go on.
  const [read, setRead] = useState<CheckState | null>(null);
  const winnings = check.kind === 'done' ? check.winnings : null;
  const isSolved = campaign.isSolved(skill);
  const says = check.kind !== 'idle' && check.kind !== 'running' && testId(check) !== testId(read);
  const panel = useRef<HTMLDivElement>(null);
  // While the panel is there, the card on the bench would say the same once more. A panel behind
  // another one stays mounted, so only its place on the screen tells.
  useEffect(() => {
    let uncover: (() => void) | null = null;
    const observer = new IntersectionObserver((entries) => {
      if (!entries.at(-1)?.isIntersecting) {
        uncover?.();
        uncover = null;
      } else uncover ??= campaign.coverGoals();
    });
    if (panel.current) observer.observe(panel.current);
    return () => {
      observer.disconnect();
      uncover?.();
    };
  }, [campaign]);
  return (
    <div ref={panel} className="challenge lb-paper">
      <header className="challenge-head">
        <div className="challenge-title">
          <h2>{skill.title}</h2>
          <IconButton
            title="Restart this challenge"
            description={RESTART}
            onClick={() => campaign.open(skill, { restart: true })}
          >
            <RotateCcw />
          </IconButton>
          <IconButton title="Skill tree" onClick={() => campaign.show('tree', skill.id)}>
            <GraduationCap />
          </IconButton>
        </div>
        <section
          aria-labelledby="challenge-goals"
          data-outdated={(check.kind === 'done' && check.outdated) || undefined}
        >
          <div className="goals-title">
            <h3 id="challenge-goals" className="lb-section-title">
              Goals
            </h3>
            <GoalsCardSwitch />
            <TestButton main={challenge.recall !== undefined && !says && !isSolved} />
          </div>
          <GoalList skill={skill} challenge={challenge} />
        </section>
      </header>
      <div className="challenge-scroll">
        {says ? (
          <Outcome
            skill={skill}
            challenge={challenge}
            check={check}
            onRead={() => setRead(check)}
          />
        ) : isSolved ? (
          <Solved skill={skill} challenge={challenge} />
        ) : challenge.recall ? (
          <Applied challenge={challenge} recall={challenge.recall} />
        ) : guided ? (
          <GuideSection skill={skill} challenge={challenge} onHelp={() => setIdea(true)} />
        ) : (
          <OnYourOwn skill={skill} challenge={challenge} />
        )}
        <More skill={skill} challenge={challenge} idea={idea} onIdea={setIdea} />
      </div>
      {winnings && winnings !== celebrated && (
        <Celebration
          winnings={winnings}
          again={isAgainOpen(skill, bonuses)}
          onClose={() => setCelebrated(winnings)}
        />
      )}
    </div>
  );
}

function GoalsCardSwitch() {
  const campaign = useCampaign();
  const { settings } = useBench();
  const card = useObservable(useMemo(() => settings.watch(goalsCard), [settings]));
  return (
    <IconButton
      title={card ? 'Take the goals off the bench' : 'Pin the goals to the bench'}
      description="Pinned, they show in a corner of the bench while another panel covers this one."
      aria-pressed={card !== null}
      onClick={() => campaign.wantGoalsCard(card === null)}
    >
      {card ? <PinOff /> : <Pin />}
    </IconButton>
  );
}

/** The same test stays the same when the circuit changes after it. */
const testId = (check: CheckState | null) => (check?.kind === 'done' ? check.result : check);

interface AppliedProps {
  challenge: Challenge;
  recall: Recall;
}

/** Its lesson has taught the idea. Here is the place to use it, so the text only brings it back. */
function Applied({ challenge, recall }: AppliedProps) {
  const { lessons } = useBench();
  const [first, ...more] = recall.lessons;
  return (
    <section className="guide">
      <Prose text={challenge.brief} />
      <div className="recall">
        <h3 className="lb-section-title">
          {more.length > 0 ? 'From the lessons' : 'From the lesson'}
        </h3>
        <Prose text={recall.text} />
        {more.length === 0 ? (
          <Button variant="quiet" onClick={() => lessons.open(first)}>
            <BookOpen aria-hidden /> Open the lesson
          </Button>
        ) : (
          <ul className="skill-links">
            {recall.lessons.map((id) => (
              <li key={id}>
                <Button variant="quiet" onClick={() => lessons.open(id)}>
                  <BookOpen aria-hidden /> {lessons.all.find((lesson) => lesson.id === id)?.title}
                </Button>
              </li>
            ))}
          </ul>
        )}
      </div>
      <Hints hints={challenge.hints} />
    </section>
  );
}

function OnYourOwn({ skill, challenge }: { skill: Skill; challenge: Challenge }) {
  const campaign = useCampaign();
  return (
    <section className="guide">
      <Prose text={challenge.brief} />
      <div className="now">
        <h4>
          <span className="now-label">Now</span> Build a circuit that meets the goals.
        </h4>
        <Button variant="primary" onClick={() => campaign.runCheck()}>
          Test my circuit
        </Button>
      </div>
      <Hints key={skill.id} hints={challenge.hints} />
      <Button variant="quiet" onClick={() => campaign.setGuided(true)}>
        Show me the way
      </Button>
    </section>
  );
}

function Solved({ skill, challenge }: { skill: Skill; challenge: Challenge }) {
  const campaign = useCampaign();
  useObservable(campaign.progress);
  const check = useObservable(campaign.check);
  const following = campaign.following(skill);
  return (
    <section className="guide">
      <div className="now">
        <h4>You have solved this one.</h4>
        <Button variant="primary" onClick={() => campaign.goOn(skill)}>
          {following.length === 1 ? `Next: ${following[0]?.title}` : 'Choose what’s next'}
        </Button>
      </div>
      {check.kind === 'done' && check.result.passed && (
        <Miss skill={skill} challenge={challenge} check={check} />
      )}
      <Again skill={skill} />
      <DebriefSection debrief={challenge.debrief} />
    </section>
  );
}

interface MoreProps {
  skill: Skill;
  challenge: Challenge;
  /** Whether the idea is unfolded. */
  idea: boolean;
  onIdea(open: boolean): void;
}

/** Everything that is good to know and not needed right now. */
function More({ skill, challenge, idea, onIdea }: MoreProps) {
  const campaign = useCampaign();
  const guided = useObservable(campaign.guided);
  const { at, begun } = useObservable(campaign.way);
  const step = guideOf(skill)?.steps[at];
  const about = useRef<HTMLDetailsElement>(null);
  const theory = guided && step && theoryOf(skill, step);
  return (
    <div className="more">
      {challenge.listen && <Listen />}
      {challenge.tip && (
        <details>
          <summary>How do I do that on the bench?</summary>
          <Prose text={challenge.tip} />
        </details>
      )}
      {challenge.lesson && (
        <details
          ref={about}
          open={idea}
          onToggle={(event) => {
            onIdea(event.currentTarget.open);
            if (event.currentTarget.open) about.current?.scrollIntoView({ block: 'start' });
          }}
        >
          <summary>The idea behind it</summary>
          <Prose text={challenge.lesson} />
          {theory && <Background step={theory} />}
        </details>
      )}
      {guided && begun && !challenge.recall && !campaign.isSolved(skill) && (
        <Button variant="quiet" onClick={() => campaign.setGuided(false)}>
          I’ll do it on my own
        </Button>
      )}
    </div>
  );
}

interface OutcomeProps {
  skill: Skill;
  challenge: Challenge;
  check: CheckState;
  /** On to what there is to do. */
  onRead(): void;
}

/** What the test says, and what to do about it. */
function Outcome({ skill, challenge, check, onRead }: OutcomeProps) {
  const campaign = useCampaign();
  const openStep = useOpenStep(skill);
  const document = useDocument();
  const isUntouched =
    Object.keys(challenge.solutions.goals.parts).length > 0 &&
    Object.keys(document?.parts ?? {}).every((id) => challenge.given.some((g) => g.id === id));
  const guided = useObservable(campaign.guided);
  const { at } = useObservable(campaign.way);
  const back = (
    <Button variant="quiet" onClick={onRead}>
      {guided && !challenge.recall ? 'Back to the step' : 'Back'}
    </Button>
  );
  const again = (
    <Button variant="primary" onClick={() => campaign.runCheck()}>
      Test again
    </Button>
  );
  if (check.kind === 'obstacle') {
    const isMissing = check.obstacle.kind === 'missing-given';
    return (
      <Says tone="problem" title="The test cannot start yet">
        <p>{explainObstacle(check.obstacle)}</p>
        {isMissing ? (
          <Button
            variant="primary"
            onClick={() => {
              campaign.restoreGivenParts();
              onRead();
            }}
          >
            Put them back
          </Button>
        ) : (
          again
        )}
        {back}
      </Says>
    );
  }
  if (check.kind === 'failed') {
    return (
      <Says tone="problem" title="The test did not work">
        <p>{check.message}</p>
        {again}
        {back}
      </Says>
    );
  }
  if (check.kind !== 'done') return null;
  const { result, cost, broken } = check;
  if (result.error) {
    return (
      <Says tone="problem" title="The test did not work">
        <p>{result.error.message}</p>
        {again}
        {back}
      </Says>
    );
  }
  if (result.destroyed.length > 0) {
    const advice = guideOf(skill)?.broken ?? {};
    return (
      <Says tone="danger" title="Something would burn">
        {result.destroyed.map((part) => (
          <p key={part.part}>
            <Flame aria-hidden /> {explainFailure(part, part.given ? undefined : advice[part.type])}
          </p>
        ))}
        {cost > 0 && <p>New parts cost {formatMoney(cost)}.</p>}
        {again}
        {back}
      </Says>
    );
  }
  if (result.passed) {
    return (
      <>
        {broken > 0 && <p>It works. The broken parts on your bench have been replaced.</p>}
        <Solved skill={skill} challenge={challenge} />
      </>
    );
  }
  if (isUntouched) {
    return (
      <Says tone="problem" title="Nothing to test yet">
        <p>The circuit still has only the parts that it began with.</p>
        {back}
      </Says>
    );
  }
  if (openStep !== null) {
    return (
      <Says tone="problem" title="Not finished yet">
        <p>
          A connection is still open, so the test cannot say much yet. Step {openStep + 1} asks
          where it goes.
        </p>
        <Button
          variant="primary"
          onClick={() => {
            if (at !== openStep) campaign.goTo(openStep);
            onRead();
          }}
        >
          Go to step {openStep + 1}
        </Button>
      </Says>
    );
  }
  return (
    <Says tone="problem" title="Not there yet">
      <Miss skill={skill} challenge={challenge} check={check} />
      {broken > 0 && (
        <p>
          The test used fresh parts. The bench still has broken ones, so it can show something else.
        </p>
      )}
      {again}
      {back}
    </Says>
  );
}

function Says({
  tone,
  title,
  children,
}: {
  tone: 'problem' | 'danger';
  title: string;
  children: ReactNode;
}) {
  return (
    <section className="outcome" data-tone={tone} role="status">
      <h3>{title}</h3>
      {children}
    </section>
  );
}

const list = new Intl.ListFormat('en', { type: 'conjunction' });

function explainObstacle(obstacle: Obstacle): string {
  switch (obstacle.kind) {
    case 'missing-given':
      return `The test needs parts that are gone from the bench: ${list.format(obstacle.roles)}. They come back with the wires that they had at the start.`;
    case 'locked-parts':
      return `You have not unlocked every part in this circuit yet: ${list.format(obstacle.types.map(partName))}.`;
    case 'no-ground':
      return 'Add a ground. Every voltage is measured from it.';
    case 'shorted':
      return `Wires connect the two ends of ${obstacle.name} directly. That is a short circuit: the current takes this way, and nothing is left for the other parts. Look for the wire that goes around them.`;
    case 'unpowered':
      return `${obstacle.chips
        .map(
          ({ name, type, pins }) =>
            `Nothing is connected to ${list.format(pins)} of ${name}, the ${partName(type)}.`,
        )
        .join(
          ' ',
        )} A chip needs both supply pins. Without one it can seem to work, on current that creeps in through its inputs, but you cannot rely on that.`;
  }
}

/** Kelvin per watt from the silicon to the case. Cases without a metal tab are above it. */
const SMALL_CASE = 30;
/** The power transistors that most people have. */
const STRONG_TYPES = new Set(['TIP41C', 'TIP42C', 'IRF540N']);

const causes: Record<DestroyedPart['failure']['cause'], [text: string, unit: string]> = {
  overheated: ['overheated', '°C'],
  over_voltage: ['got too much voltage', 'V'],
  reverse_voltage: ['got voltage the wrong way round', 'V'],
  over_current: ['got too much current', 'A'],
  over_travel: ['was pushed too far', 'm'],
  over_drive: ['was driven too hard', 'W'],
  blown: ['blew', 'A'],
};

/** What helps a part that gets too hot. */
function wayOut({ type, preset }: DestroyedPart): string {
  const { params = [], presets = [] } = catalog.get(type) ?? {};
  const sink = params.find(({ id }) => id === 'case_to_ambient');
  const path = params.find(({ id }) => id === 'junction_to_case');
  const ofPreset = presets.find(({ id }) => id === preset)?.params.junction_to_case;
  const strong = presets.find(({ id }) => STRONG_TYPES.has(id));
  if (strong && Number(ofPreset ?? path?.default) > SMALL_CASE) {
    return `It is a small type without a metal tab for a heat sink. Choose a power transistor under "Type", such as the ${strong.id}.`;
  }
  if (sink) return `Give it less work or a heat sink, which lowers its "${sink.label}".`;
  return params.some(({ id }) => id === 'power_rating')
    ? 'Give it less work or a higher power rating.'
    : 'Give it less work.';
}

function explainFailure(part: DestroyedPart, advice?: string): string {
  const { name, failure, later } = part;
  const [text, unit] = causes[failure.cause];
  const value = formatQuantity(failure.value, unit);
  const limit = formatQuantity(failure.limit, unit);
  if (later) {
    return failure.cause === 'overheated'
      ? `${name} would burn if the circuit stayed on. It is heading for ${value}, and it can take ${limit}. ${advice ?? wayOut(part)}`
      : `${name} would not last if the circuit stayed on: ${value}, and it can take ${limit}.${advice ? ` ${advice}` : ''}`;
  }
  const time = formatQuantity(failure.time, 's', 2);
  const allowed =
    failure.rated < failure.limit
      ? `it is rated for ${formatQuantity(failure.rated, unit)}, and ${limit} destroys it at once`
      : `it can take ${limit}`;
  const help = advice ?? (failure.cause === 'overheated' ? wayOut(part) : '');
  return `${name} ${text} after ${time}: ${value}, and ${allowed}.${help && ` ${help}`}`;
}

function DebriefSection({ debrief }: { debrief: Debrief }) {
  return (
    <section className="debrief">
      <h3 className="lb-section-title">What you have shown</h3>
      <Prose text={debrief.shown} />
      <h3 className="lb-section-title">Try next</h3>
      <ul>
        {debrief.tries.map((text) => (
          <li key={text}>{keepUnits(text)}</li>
        ))}
      </ul>
      {debrief.real && (
        <>
          <h3 className="lb-section-title">With real parts</h3>
          <Prose text={debrief.real} />
        </>
      )}
    </section>
  );
}

/** Offers a speaker output for as long as there is none on the bench. */
function Listen() {
  const campaign = useCampaign();
  const { circuit } = useBench();
  const store = useObservable(circuit);
  const subscribe = useCallback(
    (changed: () => void) => store?.subscribe(changed) ?? (() => {}),
    [store],
  );
  const listening = useSyncExternalStore(
    subscribe,
    () => store !== null && hasListening(store.get()),
  );
  return (
    <section className="listen">
      {listening ? (
        <p>Your speakers are connected. Run the circuit at real speed to hear it.</p>
      ) : (
        <Button onClick={() => campaign.listen()}>
          <Volume2 aria-hidden /> Connect my speakers
        </Button>
      )}
    </section>
  );
}

function Hints({ hints }: { hints: string[] }) {
  const [shown, setShown] = useState(0);
  return (
    <section className="hints">
      {hints.slice(0, shown).map((hint) => (
        <p key={hint}>{keepUnits(hint)}</p>
      ))}
      {shown < hints.length && (
        <Button variant="quiet" onClick={() => setShown(shown + 1)}>
          {shown === 0 ? 'Give me a hint' : 'Another hint'} ({hints.length - shown} left)
        </Button>
      )}
    </section>
  );
}

interface CelebrationProps {
  winnings: Winnings;
  /** The exercise with other numbers is still to be solved. */
  again: boolean;
  onClose(): void;
}

function Celebration({ winnings, again, onClose }: CelebrationProps) {
  const campaign = useCampaign();
  const { skill, money, parts, gift, opened } = winnings;
  const hasNext = campaign.following(skill).length === 1;
  return (
    <Dialog
      title={`Passed: ${skill.title}`}
      description={skill.challenge?.debrief.shown.split('\n\n')[0] ?? skill.summary}
      onClose={onClose}
      actions={
        <>
          {again ? (
            <Button
              onClick={() => {
                onClose();
                const again = document.getElementById('campaign-again');
                again?.setAttribute('open', '');
                again?.scrollIntoView({ block: 'start' });
              }}
            >
              Try other numbers
            </Button>
          ) : (
            <Button onClick={onClose}>Stay at the bench</Button>
          )}
          {hasNext && (
            <Button
              onClick={() => {
                onClose();
                campaign.show('tree', skill.id);
              }}
            >
              Skill tree
            </Button>
          )}
          <Button
            variant="primary"
            onClick={() => {
              onClose();
              campaign.goOn(skill);
            }}
          >
            {hasNext ? 'Next challenge' : 'Choose what’s next'}
          </Button>
        </>
      }
    >
      <ul className="winnings">
        <li>
          <strong className="lb-reading">+{formatMoney(money)}</strong>
        </li>
        {parts.length > 0 && <li>Yours to keep: {list.format(parts.map(partName))}</li>}
        {gift && <li>New equipment: {gift.name}</li>}
        {opened.length > 0 && <li>Now open: {list.format(opened.map(({ title }) => title))}</li>}
      </ul>
    </Dialog>
  );
}
