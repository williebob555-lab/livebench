import { type BenchContext, useBench } from '@livebench/module';
import { useObservable } from '@livebench/ui';
import { useMemo } from 'react';
import type { Campaign } from '../campaign.ts';
import { lessonsOnTree, type TreeLesson } from '../model/lessons.ts';

const campaigns = new WeakMap<BenchContext, Campaign>();

export const bindCampaign = (bench: BenchContext, campaign: Campaign): void => {
  campaigns.set(bench, campaign);
};

export function campaignOf(bench: BenchContext): Campaign {
  const campaign = campaigns.get(bench);
  if (!campaign) throw new Error('The campaign has not started yet');
  return campaign;
}

export const useCampaign = (): Campaign => campaignOf(useBench());

export function useTreeLessons(): TreeLesson[] {
  const { all, reached } = useBench().lessons;
  const steps = useObservable(reached);
  return useMemo(() => lessonsOnTree(all, steps), [all, steps]);
}
