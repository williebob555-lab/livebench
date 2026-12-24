import { useBench } from '@livebench/module';
import { Button, Tooltip, useObservable } from '@livebench/ui';
import { BookOpen, Check, Circle, Gift, Lock, RotateCcw, Star } from 'lucide-react';
import type { CSSProperties } from 'react';
import { equipment, paths, rules, skillById } from '../content/index.ts';
import { AGAIN, guideOf } from '../model/guide.ts';
import { lessonKey, lessonsFor, type TreeLesson } from '../model/lessons.ts';
import { bonusKey, skillState } from '../model/progress.ts';
import type { Skill } from '../model/types.ts';
import { useCampaign, useTreeLessons } from './context.ts';
import { formatMoney } from './money.tsx';
import { RESTART } from './reset.tsx';
import { keepUnits, Prose, partName } from './text.tsx';

/** Everything about what is selected on the skill tree, and the way into it. */
export function Details() {
  const selected = useObservable(useCampaign().selected);
  const lesson = useTreeLessons().find(({ id }) => lessonKey(id) === selected);
  return lesson ? <LessonDetails lesson={lesson} /> : <SkillDetails />;
}

function LessonDetails({ lesson }: { lesson: TreeLesson }) {
  const { lessons } = useBench();
  const campaign = useCampaign();
  const helps = lesson.for.flatMap((id) => skillById.get(id) ?? []);
  return (
    <aside className="skill" key={lesson.id}>
      <div className="skill-scroll">
        <p className="skill-path">Lesson</p>
        <h2>{lesson.title}</h2>
        <p className="skill-summary">{lesson.summary}</p>
        <p>{lessonNote(lesson)}</p>
        <section>
          <h3 className="lb-section-title">Helps you with</h3>
          <ul className="skill-links">
            {helps.map((skill) => (
              <li key={skill.id}>
                <Button variant="quiet" onClick={() => campaign.selected.set(skill.id)}>
                  {skill.title}
                </Button>
              </li>
            ))}
          </ul>
        </section>
      </div>
      <footer>
        <Button variant="primary" onClick={() => lessons.open(lesson.id)}>
          <BookOpen aria-hidden />
          {lesson.done === lesson.steps
            ? 'Read it again'
            : lesson.done > 0
              ? 'Continue the lesson'
              : 'Open the lesson'}
        </Button>
      </footer>
    </aside>
  );
}

function lessonNote({ done, steps }: TreeLesson): string {
  if (done === steps) return 'You have done all of its steps.';
  if (done > 0) return `You have done ${done} of its ${steps} steps.`;
  return `It has ${steps} short steps. It is open at any time, and no challenge requires it.`;
}

/** Everything about the selected skill, and the way into its challenge. */
function SkillDetails() {
  const campaign = useCampaign();
  const progress = useObservable(campaign.progress);
  const selected = useObservable(campaign.selected);
  const skill = (selected && skillById.get(selected)) || campaign.next();
  const state = skillState(skill, progress);
  const path = paths.find(({ id }) => id === skill.path);
  const gift = equipment.find(({ id }) => id === skill.gift);
  const { challenge } = skill;
  const lessons = lessonsFor(skill, useTreeLessons());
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
        {lessons.length > 0 && (
          <section>
            <h3 className="lb-section-title">Lessons that help</h3>
            <ul className="skill-links">
              {lessons.map((lesson) => (
                <li key={lesson.id}>
                  <Button
                    variant="quiet"
                    onClick={() => campaign.selected.set(lessonKey(lesson.id))}
                  >
                    {lesson.done === lesson.steps ? (
                      <Check aria-hidden />
                    ) : (
                      <BookOpen aria-hidden />
                    )}
                    {lesson.title}
                  </Button>
                </li>
              ))}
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
