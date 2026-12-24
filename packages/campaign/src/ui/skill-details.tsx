import { Button, Tooltip, useObservable } from '@livebench/ui';
import { Check, Circle, Gift, Lock, RotateCcw, Star } from 'lucide-react';
import type { CSSProperties } from 'react';
import { equipment, paths, rules, skillById } from '../content/index.ts';
import { AGAIN, guideOf } from '../model/guide.ts';
import { bonusKey, skillState } from '../model/progress.ts';
import type { Skill } from '../model/types.ts';
import { useCampaign } from './context.ts';
import { formatMoney } from './money.tsx';
import { RESTART } from './reset.tsx';
import { keepUnits, Prose, partName } from './text.tsx';

/** Everything about the selected skill, and the way into its challenge. */
export function SkillDetails() {
  const campaign = useCampaign();
  const progress = useObservable(campaign.progress);
  const selected = useObservable(campaign.selected);
  const skill = (selected && skillById.get(selected)) || campaign.next();
  const state = skillState(skill, progress);
  const path = paths.find(({ id }) => id === skill.path);
  const gift = equipment.find(({ id }) => id === skill.gift);
  const { challenge } = skill;
  return (
    <aside
      className="skill"
      key={skill.id}
      style={path && ({ '--path': path.color } as CSSProperties)}
    >
      <div className="skill-scroll">
        <p className="skill-path">{path ? path.title : 'Introduction'}</p>
        <h2>{skill.title}</h2>
        <p className="skill-summary">{skill.summary}</p>

        {challenge && <Prose text={challenge.brief} />}
        {challenge && (
          <section>
            <h3 className="lb-section-title">To pass</h3>
            <ul className="skill-goals">
              {challenge.goals.map((goal) => (
                <li key={goal.id}>
                  {state === 'passed' ? <Check aria-hidden data-done /> : <Circle aria-hidden />}
                  <span>{keepUnits(goal.text)}</span>
                </li>
              ))}
              {challenge.bonuses.map((bonus) => (
                <li key={bonus.id}>
                  <Star
                    aria-hidden
                    data-done={progress.bonuses.has(bonusKey(skill.id, bonus.id)) || undefined}
                  />
                  <span>
                    {keepUnits(bonus.text)} <em>bonus, {formatMoney(bonus.reward)}</em>
                  </span>
                </li>
              ))}
              {guideOf(skill)?.again && (
                <li>
                  <Star
                    aria-hidden
                    data-done={progress.bonuses.has(bonusKey(skill.id, AGAIN)) || undefined}
                  />
                  <span>
                    Once more with other numbers <em>bonus, {formatMoney(rules.again)}</em>
                  </span>
                </li>
              )}
            </ul>
          </section>
        )}
        {(skill.parts.length > 0 || gift || challenge) && (
          <section>
            <h3 className="lb-section-title">{state === 'passed' ? 'You earned' : 'You get'}</h3>
            <ul className="skill-rewards">
              {challenge && <li className="lb-reading">{formatMoney(challenge.reward)}</li>}
              {skill.parts.map((part) => (
                <li key={part}>{partName(part)}</li>
              ))}
              {gift && (
                <li>
                  <Gift aria-hidden /> {gift.name}
                </li>
              )}
            </ul>
            {state !== 'passed' && skill.parts.length > 0 && challenge && (
              <p className="skill-note">The parts are on loan while you work on it.</p>
            )}
          </section>
        )}
      </div>
      <footer>
        <Entrance skill={skill} />
      </footer>
    </aside>
  );
}

function Entrance({ skill }: { skill: Skill }) {
  const campaign = useCampaign();
  const progress = useObservable(campaign.progress);
  const state = skillState(skill, progress);
  if (state === 'locked') {
    const names = skill.after.flatMap((id) => skillById.get(id)?.title ?? []);
    return (
      <p className="skill-locked">
        <Lock aria-hidden /> Pass {names.map((name) => `"${name}"`).join(' or ')} first.
      </p>
    );
  }
  if (!skill.challenge) {
    return <p className="skill-locked">This challenge is still being written.</p>;
  }
  if (!campaign.wasBegun(skill)) {
    return (
      <Button variant="primary" onClick={() => campaign.open(skill)}>
        Go to the bench
      </Button>
    );
  }
  return (
    <>
      <Tooltip title="Restart" description={RESTART}>
        <Button onClick={() => campaign.open(skill, { restart: true })}>
          <RotateCcw aria-hidden /> Restart
        </Button>
      </Tooltip>
      <Button variant="primary" onClick={() => campaign.open(skill)}>
        Continue
      </Button>
    </>
  );
}
