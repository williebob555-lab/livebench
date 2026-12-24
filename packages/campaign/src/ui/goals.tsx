import { useBench } from '@livebench/module';
import { Button, useObservable } from '@livebench/ui';
import { Check, Circle, Play, Star, X } from 'lucide-react';
import type { ReactNode } from 'react';
import { CHALLENGE_PANEL } from '../campaign.ts';
import { type GoalResult, goalKey } from '../model/check.ts';
import type { Condition } from '../model/given.ts';
import { guideOf, meaningOf, predictionsOf } from '../model/guide.ts';
import { bonusKey } from '../model/progress.ts';
import type { Challenge, Goal, Skill } from '../model/types.ts';
import { useCampaign } from './context.ts';
import { NowOnTheWay, useOpenStep } from './guide.tsx';
import { explainLoop, LoopShares } from './loop.tsx';
import { formatMoney } from './money.tsx';
import { formatMeasured, formatSetting, formatValue, keepUnits } from './text.tsx';

interface GoalListProps {
  skill: Skill;
  challenge: Challenge;
  /** Only the goals and what was measured. Everything else is in the panel. */
  compact?: boolean;
}

/** The goals and bonuses of a challenge, with what the last test measured. */
export function GoalList({ skill, challenge, compact = false }: GoalListProps) {
  const campaign = useCampaign();
  const check = useObservable(campaign.check);
  const progress = useObservable(campaign.progress);
  const result = check.kind === 'done' ? check.result : null;
  const conditions = check.kind === 'done' ? check.conditions : {};
  const isSolved = campaign.isSolved(skill);
  const meaning = guideOf(skill)?.meaning ?? {};
  // With a connection open, the values say nothing about the parts.
  const isWhole = useOpenStep(skill) === null;
  const isUsable =
    !compact && isWhole && result !== null && result.destroyed.length === 0 && !result.error;
  const { worked } = useObservable(campaign.way);
  const predicted = predictionsOf(skill, worked);
  const explain = (goal: Goal): string | undefined => {
    const measured = isUsable ? result.goals[goal.id] : undefined;
    if (!measured || measured.met) return undefined;
    return (
      (goal.loop && explainLoop(goal.loop, measured.loop)) ??
      meaningOf(meaning[goal.id], measured.value, goal)
    );
  };
  return (
    <ul className="goals">
      {challenge.goals.map((goal) => (
        <GoalRow
          key={goal.id}
          text={goal.text}
          meaning={explain(goal)}
          shares={
            goal.loop &&
            explain(goal) && (
              <LoopShares loop={goal.loop} reading={result?.goals[goal.id]?.loop ?? null} />
            )
          }
          conditions={compact ? [] : (conditions[goal.test] ?? [])}
          predicted={compact ? undefined : predicted.get(goal.id)}
          results={result ? [[result.goals[goal.id], goal.unit]] : []}
          met={result ? (result.goals[goal.id]?.met ?? null) : isSolved || null}
        />
      ))}
      {challenge.bonuses.map((bonus) => (
        <GoalRow
          key={bonus.id}
          text={bonus.text}
          meaning={
            isUsable && result.passed
              ? bonus.goals
                  .map((goal) =>
                    meaningOf(
                      meaning[goalKey(goal, bonus.id)],
                      result.bonuses[bonus.id]?.goals[goal.id]?.value ?? null,
                      goal,
                    ),
                  )
                  .find((text) => text !== undefined)
              : undefined
          }
          conditions={
            bonus.goals.length === 1 && !compact
              ? (conditions[bonus.goals[0]?.test ?? ''] ?? [])
              : []
          }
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

/** The goals as a card in a corner of the bench. */
export function PinnedGoals() {
  const campaign = useCampaign();
  const skill = useObservable(campaign.current);
  const check = useObservable(campaign.check);
  const bench = useBench();
  if (!skill?.challenge) return null;
  return (
    <div
      className="pinned-goals"
      data-outdated={(check.kind === 'done' && check.outdated) || undefined}
    >
      <NowOnTheWay skill={skill} onOpen={() => bench.showPanel(CHALLENGE_PANEL)} />
      <GoalList skill={skill} challenge={skill.challenge} compact />
      <Button disabled={check.kind === 'running'} onClick={() => campaign.runCheck()}>
        <Play aria-hidden /> {check.kind === 'running' ? 'Testing\u2026' : 'Test'}
      </Button>
    </div>
  );
}

interface GoalRowProps {
  text: string;
  /** What a value that misses the goal says about the circuit. */
  meaning: string | undefined;
  /** Where the voltage went, for a goal that knows its loop. */
  shares?: ReactNode;
  bonus?: string;
  results: [GoalResult | undefined, unit: string][];
  /** Settings of the test that the bench does not have. */
  conditions: Condition[];
  /** What the learner has worked out for it. */
  predicted?: number | undefined;
  /** Before a test, what earlier ones have shown. Null if they have not. */
  met: boolean | null;
}

function GoalRow({
  text,
  meaning,
  shares,
  bonus,
  results,
  conditions,
  predicted,
  met,
}: GoalRowProps) {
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
              {result.cutShort
                ? 'Not measured, because a part broke'
                : `${result.place ?? 'Measured'}: ${formatMeasured(result.value, unit)}`}
              {predicted !== undefined &&
                !result.cutShort &&
                `. You worked out ${formatValue(predicted, unit)}.`}
            </p>
          ) : null,
        )}
        {shares}
        {meaning && <p className="goal-meaning">{keepUnits(meaning)}</p>}
        {conditions.map(({ part, param, tested, bench }) => (
          <p key={`${part} ${param.id}`} className="goal-condition">
            Here, the test sets “{param.label}” of the {part} to {formatSetting(param, tested)}. On
            your bench it is {formatSetting(param, bench)}.
          </p>
        ))}
      </div>
    </li>
  );
}
