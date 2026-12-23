import { useBench } from '@livebench/module';
import { Button, Segmented, useObservable } from '@livebench/ui';
import { ArrowLeft } from 'lucide-react';
import { skills } from '../content/index.ts';
import { useCampaign } from './context.ts';
import { formatMoney } from './money.tsx';
import { Shop } from './shop.tsx';
import { SkillDetails } from './skill-details.tsx';
import { SkillTree } from './skill-tree.tsx';

/** The campaign's own page: the skill tree and the shop. */
export function CampaignScreen() {
  const bench = useBench();
  const campaign = useCampaign();
  const view = useObservable(campaign.view);
  const progress = useObservable(campaign.progress);
  const circuit = useObservable(bench.circuit);
  const lost = useObservable(campaign.lost);
  return (
    <main className="campaign">
      <header className="campaign-header">
        <Button variant="quiet" onClick={() => bench.showScreen(null)}>
          <ArrowLeft aria-hidden /> {circuit ? 'Back to the bench' : 'Start screen'}
        </Button>
        <Segmented
          label="Campaign"
          value={view}
          options={[
            { value: 'tree', label: 'Skill tree' },
            { value: 'shop', label: 'Shop' },
          ]}
          onChange={(next) => campaign.view.set(next)}
        />
        <div className="campaign-totals">
          <span>
            {progress.passed.size} of {skills.length} skills
          </span>
          <strong className="lb-reading">{formatMoney(progress.money)}</strong>
        </div>
      </header>
      {lost && (
        <p className="campaign-lost">
          Your LiveBench folder is not where it was, so your progress and circuits are missing here.
          They come back as soon as the folder is found.
          <Button onClick={() => bench.runCommand('file.folder')}>Find it…</Button>
        </p>
      )}
      {view === 'tree' ? (
        <div className="campaign-body">
          <SkillTree />
          <SkillDetails />
        </div>
      ) : (
        <Shop />
      )}
    </main>
  );
}
