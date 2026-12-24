import { useBench } from '@livebench/module';
import { Button, useObservable } from '@livebench/ui';
import { Check, Circle, Play, Star, X } from 'lucide-react';
import { CHALLENGE_PANEL } from '../campaign.ts';
import { type GoalResult, goalKey } from '../model/check.ts';
import type { Condition } from '../model/given.ts';
import { guideOf, meaningOf } from '../model/guide.ts';
import { bonusKey } from '../model/progress.ts';
import type { Challenge, Skill } from '../model/types.ts';
import { useCampaign } from './context.ts';
import { NowOnTheWay } from './guide.tsx';
import { formatMoney } from './money.tsx';
import { formatMeasured, formatSetting, inSentence, keepUnits } from './text.tsx';

/** The goals and bonuses of a challenge, with what the last test measured. */
export function GoalList({ skill, challenge }: { skill: Skill; challenge: Challenge }) {
  const campaign = useCampaign();
  const check = useObservable(campaign.check);
  const progress = useObservable(campaign.progress);
  const result = check.kind === 'done' ? check.result : null;
  const conditions = check.kind === 'done' ? check.conditions : {};
  const isSolved = campaign.isSolved(skill);
  const meaning = guideOf(skill)?.meaning ?? {};
  const isUsable = result !== null && result.destroyed.length === 0 && !result.error;
  return (
    <ul className="goals">
      {challenge.goals.map((goal) => (
        <GoalRow
          key={goal.id}
          text={goal.text}
          meaning={
            isUsable
              ? meaningOf(meaning[goal.id], result.goals[goal.id]?.value ?? null, goal)
              : undefined
          }
          conditions={conditions[goal.test] ?? []}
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
            bonus.goals.length === 1 ? (conditions[bonus.goals[0]?.test ?? ''] ?? []) : []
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
      <GoalList skill={skill} challenge={skill.challenge} />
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
  bonus?: string;
  results: [GoalResult | undefined, unit: string][];
  /** Settings of the test that the bench does not have. */
  conditions: Condition[];
  /** Before a test, what earlier ones have shown. Null if they have not. */
  met: boolean | null;
}

function GoalRow({ text, meaning, bonus, results, conditions, met }: GoalRowProps) {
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
            </p>
          ) : null,
        )}
        {meaning && <p className="goal-meaning">{keepUnits(meaning)}</p>}
        {conditions.map(({ part, param, tested, bench }) => (
          <p key={`${part} ${param.id}`} className="goal-condition">
            Tested with {part}: {inSentence(param.label)} {formatSetting(param, tested)}. Your bench
            has {formatSetting(param, bench)}.
          </p>
        ))}
      </div>
    </li>
  );
}
