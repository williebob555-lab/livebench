import { catalog } from '@livebench/catalog';
import { useBench } from '@livebench/module';
import { Button, Dialog, formatQuantity, IconButton, useObservable } from '@livebench/ui';
import { Flame, GraduationCap, Pin, PinOff, Play, RotateCcw, Volume2 } from 'lucide-react';
import { useCallback, useMemo, useState, useSyncExternalStore } from 'react';
import { type CheckState, GOALS_PIN, type Winnings } from '../campaign.ts';
import { type DestroyedPart, hasListening, type Obstacle } from '../model/check.ts';
import { guideOf } from '../model/guide.ts';
import type { Challenge, Debrief, Skill } from '../model/types.ts';
import { useCampaign } from './context.ts';
import { GoalList } from './goals.tsx';
import { Again, GuideSection, isAgainOpen, useOpenStep } from './guide.tsx';
import { formatMoney } from './money.tsx';
import { RESTART } from './reset.tsx';
import { keepUnits, Prose, partName } from './text.tsx';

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
  const bench = useBench();
  const pinned = useObservable(useMemo(() => bench.pins.isPinned(GOALS_PIN), [bench]));
  const [celebrated, setCelebrated] = useState<Winnings | null>(null);
  const outdated = check.kind === 'done' && check.outdated;
  const winnings = check.kind === 'done' ? check.winnings : null;
  const following = campaign.following(skill);
  return (
    <div className="challenge lb-paper">
      <div className="challenge-scroll">
        <header className="challenge-title">
          <h2>{skill.title}</h2>
          <IconButton
            title="Restart this challenge"
            description={RESTART}
            onClick={() => campaign.open(skill, { restart: true })}
          >
            <RotateCcw />
          </IconButton>
        </header>
        <Prose text={challenge.brief} />
        <GuideSection skill={skill} challenge={challenge} />
        {challenge.tip && (
          <aside className="challenge-tip">
            <h3 className="lb-section-title">On the bench</h3>
            <Prose text={challenge.tip} />
          </aside>
        )}

        <section data-outdated={outdated || undefined}>
          <header className="goals-title">
            <h3 className="lb-section-title">Goals</h3>
            <IconButton
              title={pinned ? 'Take the goals off the bench' : 'Pin the goals to the bench'}
              description="Keeps them in a corner of the bench, also while another panel is open."
              aria-pressed={pinned}
              onClick={() => bench.pins.toggle(GOALS_PIN)}
            >
              {pinned ? <PinOff /> : <Pin />}
            </IconButton>
          </header>
          <GoalList skill={skill} challenge={challenge} />
        </section>

        <Outcome check={check} />
        {campaign.isSolved(skill) && (
          <>
            <Again skill={skill} />
            <DebriefSection debrief={challenge.debrief} />
            <Button onClick={() => campaign.goOn(skill)}>
              {following.length === 1 ? `Next: ${following[0]?.title}` : 'Choose what’s next'}
            </Button>
          </>
        )}
        {challenge.listen && <Listen />}
        {!guided && <Hints key={skill.id} hints={challenge.hints} />}
        <details className="challenge-lesson">
          <summary>The idea behind it</summary>
          <Prose text={challenge.lesson} />
        </details>
      </div>
      <footer>
        <Button
          variant="primary"
          disabled={check.kind === 'running'}
          onClick={() => campaign.runCheck()}
        >
          <Play aria-hidden /> {check.kind === 'running' ? 'Testing…' : 'Test my circuit'}
        </Button>
        <Button onClick={() => campaign.show('tree', skill.id)}>
          <GraduationCap aria-hidden /> Skill tree
        </Button>
      </footer>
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

function Outcome({ check }: { check: CheckState }) {
  const campaign = useCampaign();
  const skill = useObservable(campaign.current);
  const openStep = useOpenStep(skill);
  const { at } = useObservable(campaign.way);
  if (check.kind === 'obstacle') {
    return (
      <div className="outcome" data-tone="problem">
        <p>{explainObstacle(check.obstacle)}</p>
        {check.obstacle.kind === 'missing-given' && (
          <Button onClick={() => campaign.restoreGivenParts()}>Put them back</Button>
        )}
      </div>
    );
  }
  if (check.kind === 'failed') {
    return (
      <div className="outcome" data-tone="problem">
        <p>{check.message}</p>
      </div>
    );
  }
  if (check.kind !== 'done') return null;
  const { result, outdated, cost, broken } = check;
  const advice = (skill && guideOf(skill)?.broken) ?? {};
  if (outdated) {
    return <p className="outcome">You have changed the circuit since this test.</p>;
  }
  if (result.error) {
    return (
      <div className="outcome" data-tone="problem">
        <p>{result.error.message}</p>
      </div>
    );
  }
  if (result.destroyed.length > 0) {
    return (
      <div className="outcome" data-tone="danger">
        {result.destroyed.map((part) => (
          <p key={part.part}>
            <Flame aria-hidden /> {explainFailure(part, part.given ? undefined : advice[part.type])}
          </p>
        ))}
        {cost > 0 && <p>New parts cost {formatMoney(cost)}.</p>}
      </div>
    );
  }
  if (!result.passed && openStep !== null) {
    return (
      <div className="outcome" data-tone="problem">
        <p>
          A connection is still open, so the test cannot say much yet. Step {openStep + 1} asks
          where it goes.
        </p>
        {at !== openStep && (
          <Button onClick={() => campaign.goTo(openStep)}>Go to step {openStep + 1}</Button>
        )}
      </div>
    );
  }
  return result.passed ? (
    <p className="outcome" data-tone="good">
      It works. Every goal is met.
      {broken > 0 && ' The broken parts on your bench have been replaced.'}
    </p>
  ) : broken > 0 ? (
    <p className="outcome">
      The test used fresh parts. The bench still has broken ones, so it can show something else.
    </p>
  ) : null;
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
                document.getElementById('campaign-again')?.scrollIntoView({ block: 'start' });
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
