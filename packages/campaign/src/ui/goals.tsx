import { Button, useObservable } from '@livebench/ui';
import { Check, Circle, Play, Star, X } from 'lucide-react';
import type { CheckState } from '../campaign.ts';
import { type GoalResult, goalKey } from '../model/check.ts';
import { guideOf, meaningOf, predictionsOf } from '../model/guide.ts';
import { bonusKey } from '../model/progress.ts';
import type { Challenge, Skill } from '../model/types.ts';
import { useCampaign } from './context.ts';
import { explainLoop, LoopShares } from './loop.tsx';
import { formatMoney } from './money.tsx';
import { formatMeasured, formatSetting, formatValue, keepUnits } from './text.tsx';

interface GoalListProps {
  skill: Skill;
  challenge: Challenge;
}

/** The goals and bonuses of a challenge, with what the last test measured. */
export function GoalList({ skill, challenge }: GoalListProps) {
  const campaign = useCampaign();
  const check = useObservable(campaign.check);
  const progress = useObservable(campaign.progress);
  const result = check.kind === 'done' ? check.result : null;
  const isSolved = campaign.isSolved(skill);
  // They only count once the goals are met, so until then one line is enough.
  const showBonuses = isSolved || result?.passed;
  const { bonuses } = challenge;
  return (
    <ul className="goals">
      {challenge.goals.map((goal) => (
        <GoalRow
          key={goal.id}
          text={goal.text}
          results={result ? [[result.goals[goal.id], goal.unit]] : []}
          met={result ? (result.goals[goal.id]?.met ?? null) : isSolved || null}
        />
      ))}
      {!showBonuses && bonuses.length > 0 && (
        <li data-bonus>
          <Star aria-hidden />
          <em>{bonuses.length === 1 ? 'A bonus' : `${bonuses.length} bonuses`} once it works</em>
        </li>
      )}
      {showBonuses &&
        bonuses.map((bonus) => (
          <GoalRow
            key={bonus.id}
            text={bonus.text}
            bonus={
              progress.bonuses.has(bonusKey(skill.id, bonus.id))
                ? 'bonus earned'
                : `bonus, ${formatMoney(bonus.reward)}`
            }
            results={
              result
                ? bonus.goals.map((goal) => [result.bonuses[bonus.id]?.goals[goal.id], goal.unit])
                : []
            }
            met={
              result
                ? (result.bonuses[bonus.id]?.met ?? null)
                : (isSolved && progress.bonuses.has(bonusKey(skill.id, bonus.id))) || null
            }
          />
        ))}
    </ul>
  );
}

interface MissProps {
  skill: Skill;
  challenge: Challenge;
  check: Extract<CheckState, { kind: 'done' }>;
}

/** What the first value that misses says about the circuit. One reason at a time is enough. */
export function Miss({ skill, challenge, check: { result, conditions } }: MissProps) {
  const meaning = guideOf(skill)?.meaning ?? {};
  const { worked } = useObservable(useCampaign().way);
  const candidates = result.passed
    ? challenge.bonuses.flatMap((bonus) =>
        bonus.goals.map((goal) => ({
          goal,
          text: bonus.text,
          measured: result.bonuses[bonus.id]?.goals[goal.id],
          key: goalKey(goal, bonus.id),
        })),
      )
    : challenge.goals.map((goal) => ({
        goal,
        text: goal.text,
        measured: result.goals[goal.id],
        key: goalKey(goal),
      }));
  const missed = candidates.find(({ measured }) => measured && !measured.met);
  if (!missed?.measured) return null;
  const { goal, text, measured, key } = missed;
  const { loop } = goal;
  const reason =
    (loop && explainLoop(loop, measured.loop)) ?? meaningOf(meaning[key], measured.value, goal);
  const predicted = result.passed ? undefined : predictionsOf(skill, worked).get(goal.id);
  return (
    <div className="miss">
      <h4>{keepUnits(text)}</h4>
      <p className="lb-reading">
        {readingOf(measured, goal.unit)}
        {predicted !== undefined && `. You worked out ${formatValue(predicted, goal.unit)}.`}
      </p>
      {loop && <LoopShares loop={loop} reading={measured.loop ?? null} />}
      {reason && <p>{keepUnits(reason)}</p>}
      {(conditions[goal.test] ?? []).map(({ part, param, tested, bench }) => (
        <p key={`${part} ${param.id}`} className="goal-condition">
          Here, the test sets “{param.label}” of the {part} to {formatSetting(param, tested)}. On
          your bench it is {formatSetting(param, bench)}.
        </p>
      ))}
    </div>
  );
}

/** The goals as a card in a corner of the bench, for when another panel covers the challenge. */
export function PinnedGoals() {
  const campaign = useCampaign();
  const skill = useObservable(campaign.current);
  const check = useObservable(campaign.check);
  if (!skill?.challenge) return null;
  return (
    <div
      className="pinned-goals"
      data-outdated={(check.kind === 'done' && check.outdated) || undefined}
    >
      <GoalList skill={skill} challenge={skill.challenge} />
      <TestButton />
    </div>
  );
}

/** `main` where there is nothing else to press. */
export function TestButton({ main = false }: { main?: boolean }) {
  const campaign = useCampaign();
  const isRunning = useObservable(campaign.check).kind === 'running';
  return (
    <Button
      variant={main ? 'primary' : undefined}
      disabled={isRunning}
      title="Measures your circuit and compares it with the goals"
      onClick={() => campaign.runCheck()}
    >
      <Play aria-hidden /> {isRunning ? 'Testing\u2026' : 'Test'}
    </Button>
  );
}

const readingOf = (result: GoalResult, unit: string): string =>
  result.cutShort
    ? 'Not measured, because a part broke'
    : `${result.place ?? 'Measured'}: ${formatMeasured(result.value, unit)}`;

interface GoalRowProps {
  text: string;
  bonus?: string;
  results: [GoalResult | undefined, unit: string][];
  /** Before a test, what earlier ones have shown. Null if they have not. */
  met: boolean | null;
}

function GoalRow({ text, bonus, results, met }: GoalRowProps) {
  const Icon = met === null ? (bonus ? Star : Circle) : met ? Check : X;
  return (
    <li data-met={met ?? undefined} data-bonus={bonus ? true : undefined}>
      <Icon aria-label={met === null ? 'Not tested' : met ? 'Met' : 'Not met'} />
      <div>
        <span>{keepUnits(text)}</span>
        {bonus && <em> {bonus}</em>}
        {results.map(([result, unit]) =>
          result ? (
            <p key={unit} className="lb-reading">
              {readingOf(result, unit)}
            </p>
          ) : null,
        )}
      </div>
    </li>
  );
}
