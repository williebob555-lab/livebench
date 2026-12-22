import { type BenchContext, useBench } from '@livebench/module';
import type { Campaign } from '../campaign.ts';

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
