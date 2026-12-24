import { Button, useObservable } from '@livebench/ui';
import { Check, Circle, Play, Star, X } from 'lucide-react';
import type { GoalResult } from '../model/check.ts';
import { bonusKey } from '../model/progress.ts';
import type { Challenge, Skill } from '../model/types.ts';
import { useCampaign } from './context.ts';
import { formatMoney } from './money.tsx';
import { formatMeasured, keepUnits } from './text.tsx';

/** The goals and bonuses of a challenge, with what the last test measured. */
export function GoalList({ skill, challenge }: { skill: Skill; challenge: Challenge }) {
  const campaign = useCampaign();
  const check = useObservable(campaign.check);
  const progress = useObservable(campaign.progress);
  const result = check.kind === 'done' ? check.result : null;
  const isSolved = campaign.isSolved(skill);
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
      {challenge.bonuses.map((bonus) => (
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

/** The goals as a card in a corner of the bench. */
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
      <Button disabled={check.kind === 'running'} onClick={() => campaign.runCheck()}>
        <Play aria-hidden /> {check.kind === 'running' ? 'Testing\u2026' : 'Test'}
      </Button>
    </div>
  );
}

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
              {result.cutShort
                ? 'Not measured, because a part broke'
                : `${result.place ?? 'Measured'}: ${formatMeasured(result.value, unit)}`}
            </p>
          ) : null,
        )}
      </div>
    </li>
  );
}
