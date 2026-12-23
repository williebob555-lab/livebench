import { useObservable } from '@livebench/ui';
import { useCampaign } from './context.ts';

const format = new Intl.NumberFormat('en-US', {
  style: 'currency',
  currency: 'USD',
  trailingZeroDisplay: 'stripIfInteger',
});

export const formatMoney = (amount: number): string => format.format(amount);

/** In the status bar, while a campaign circuit is open. */
export function MoneyStatus() {
  const campaign = useCampaign();
  const current = useObservable(campaign.current);
  const { money } = useObservable(campaign.progress);
  return current && <span className="lb-reading">Campaign: {formatMoney(money)}</span>;
}
