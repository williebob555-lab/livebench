import type { BenchModule } from '@livebench/module';
import { GraduationCap, RotateCcw, Store } from 'lucide-react';
import { Campaign, CHALLENGE_PANEL, GOALS_PIN, TREE_SCREEN } from './campaign.ts';
import './ui/campaign.css';
import { ChallengePanel } from './ui/challenge-panel.tsx';
import { bindCampaign, campaignOf } from './ui/context.ts';
import { PinnedGoals } from './ui/goals.tsx';
import { HomeSection } from './ui/home-section.tsx';
import { MoneyStatus } from './ui/money.tsx';
import { CampaignScreen } from './ui/screen.tsx';

export const campaign: BenchModule = {
  id: 'campaign',
  screens: [{ id: TREE_SCREEN, title: 'Campaign', component: CampaignScreen }],
  home: [{ id: 'campaign.home', component: HomeSection }],
  panels: [
    {
      id: CHALLENGE_PANEL,
      title: 'Challenge',
      component: ChallengePanel,
      placement: 'right',
      size: 340,
      minimumWidth: 300,
      suits: (circuit) => circuit.campaign !== undefined,
    },
  ],
  pins: [{ id: GOALS_PIN, title: 'Goals', component: PinnedGoals, corner: 'top-left' }],
  status: [{ id: 'campaign.money', side: 'right', component: MoneyStatus }],
  commands: [
    {
      id: 'campaign.tree',
      title: 'Skill tree',
      description: 'Shows the campaign: what you have learned, and what you can try next.',
      icon: GraduationCap,
      keywords: ['campaign', 'learn', 'challenge', 'lesson', 'curriculum'],
      menu: { name: 'View', group: 2 },
      run: (bench) => campaignOf(bench).show('tree'),
    },
    {
      id: 'campaign.shop',
      title: 'Equipment shop',
      description: 'Spend what you earned on better instruments.',
      icon: Store,
      keywords: ['campaign', 'buy', 'money', 'upgrade'],
      menu: { name: 'View', group: 2 },
      run: (bench) => campaignOf(bench).show('shop'),
    },
    {
      id: 'campaign.reset',
      title: 'Reset campaign progress…',
      description: 'Begins the campaign again from nothing. Circuits of your own stay.',
      icon: RotateCcw,
      keywords: ['restart', 'start over', 'clear', 'delete', 'skills'],
      run: (bench) => {
        const running = campaignOf(bench);
        running.show('tree');
        running.askingReset.set(true);
      },
    },
  ],
  start: (bench) => {
    const running = new Campaign(bench);
    bindCampaign(bench, running);
    return running.start();
  },
};
