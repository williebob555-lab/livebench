import { Button, useObservable } from '@livebench/ui';
import { GraduationCap } from 'lucide-react';
import { skills } from '../content/index.ts';
import { useCampaign } from './context.ts';
import { formatMoney } from './money.tsx';

/** The way into the campaign from the start screen. */
export function HomeSection() {
  const campaign = useCampaign();
  const progress = useObservable(campaign.progress);
  const next = campaign.next();
  const started = progress.passed.size > 0;
  const finished = skills.every(({ id }) => progress.passed.has(id));
  // The start screen says what to do about it.
  if (useObservable(campaign.lost)) return null;
  return (
    <section>
      <h2 className="lb-section-title">Campaign</h2>
      <div className="campaign-home lb-paper">
        <div>
          <strong>
            {finished
              ? 'You have passed every challenge'
              : started
                ? `Next: ${next.title}`
                : 'Learn by building'}
          </strong>
          <p>
            {started
              ? `${progress.passed.size} of ${skills.length} skills, ${formatMoney(progress.money)} to spend`
              : 'Solve challenges to unlock parts and earn better equipment. After four short steps, you choose the path.'}
          </p>
        </div>
        <Button onClick={() => campaign.show('tree')}>
          <GraduationCap aria-hidden /> {finished ? 'Skill tree' : started ? 'Continue' : 'Start'}
        </Button>
      </div>
    </section>
  );
}
