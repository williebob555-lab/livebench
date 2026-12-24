import { Button, Dialog, useObservable } from '@livebench/ui';
import { useCampaign } from './context.ts';
import { formatMoney } from './money.tsx';

export const RESTART =
  'Puts only the starting parts on the bench. Your present circuit is kept in "Older versions".';

/** Asks once before the campaign begins again, and says what that means. */
export function ResetQuestion() {
  const campaign = useCampaign();
  const { passed, money } = useObservable(campaign.progress);
  const close = () => campaign.askingReset.set(false);
  return (
    <Dialog
      title="Reset your campaign progress?"
      description="The campaign begins again with the first challenge. This cannot be undone."
      onClose={close}
      actions={
        <>
          <Button variant="quiet" autoFocus onClick={close}>
            Cancel
          </Button>
          <Button
            variant="primary"
            onClick={() => {
              close();
              campaign.reset();
            }}
          >
            Reset progress
          </Button>
        </>
      }
    >
      <ul className="reset-effects">
        <li>
          <strong>Cleared:</strong> {passed.size === 1 ? '1 skill' : `${passed.size} skills`},{' '}
          {formatMoney(money)}, your equipment, and the parts you unlocked.
        </li>
        <li>
          <strong>Put away:</strong> the circuits of challenges. They move to the "Older versions"
          folder.
        </li>
        <li>
          <strong>Kept:</strong> every circuit of your own.
        </li>
      </ul>
      <p>If you sync your LiveBench folder, this resets your other computers too.</p>
    </Dialog>
  );
}
