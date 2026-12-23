import { isLimited, limitsOf } from '@livebench/catalog';
import { useBench } from '@livebench/module';
import { Button, useObservable } from '@livebench/ui';
import { equipment, skills } from '../content/index.ts';
import { bestGrade } from '../model/access.ts';
import { ownedEquipment } from '../model/progress.ts';
import type { Equipment, InstrumentType } from '../model/types.ts';
import { useCampaign } from './context.ts';
import { formatMoney } from './money.tsx';
import { instrumentName } from './text.tsx';

const instruments = [...new Set(equipment.map((item) => item.instrument))];

/** Empty for an instrument that comes in one kind only. */
const bestModel = (instrument: InstrumentType): string =>
  isLimited(instrument) ? limitsOf(instrument).model : '';

/** Better instruments for money. Parts are never sold, because they are earned by learning. */
export function Shop() {
  const campaign = useCampaign();
  const progress = useObservable(campaign.progress);
  const owned = ownedEquipment(progress, skills, equipment);
  return (
    <div className="shop">
      <div className="shop-column">
        <p className="shop-lead">
          Challenges pay for instruments. No challenge needs an expensive one, but a better view
          makes them easier.
        </p>
        {instruments.map((instrument) => (
          <section key={instrument}>
            <h2 className="lb-section-title">{instrumentName(instrument)}</h2>
            <div className="shop-row">
              {equipment
                .filter((item) => item.instrument === instrument)
                .toSorted((a, b) => a.grade - b.grade)
                .map((item) => (
                  <Offer
                    key={item.id}
                    item={item}
                    owned={owned.includes(item)}
                    inUse={bestGrade(owned, instrument) === item}
                    outclassed={(bestGrade(owned, instrument)?.grade ?? 0) > item.grade}
                    money={progress.money}
                  />
                ))}
            </div>
          </section>
        ))}
      </div>
    </div>
  );
}

interface OfferProps {
  item: Equipment;
  owned: boolean;
  inUse: boolean;
  /** Something better is already on the bench. */
  outclassed: boolean;
  money: number;
}

function Offer({ item, owned, inUse, outclassed, money }: OfferProps) {
  const campaign = useCampaign();
  const Picture = useBench().pictures[item.instrument];
  const model = item.limits?.model ?? bestModel(item.instrument);
  const missing = item.price - money;
  return (
    <article className="offer" data-in-use={inUse || undefined}>
      <div className="offer-picture" data-instrument={item.instrument}>
        {Picture && <Picture model={model} />}
      </div>
      <h3>{item.name}</h3>
      <p>{item.summary}</p>
      <dl>
        {item.specs.map(([label, value]) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd className="lb-reading">{value}</dd>
          </div>
        ))}
      </dl>
      <footer>
        {inUse ? (
          <span className="offer-state">On your bench</span>
        ) : owned ? (
          <span className="offer-state">In the drawer</span>
        ) : (
          <>
            <strong className="lb-reading">{formatMoney(item.price)}</strong>
            {missing > 0 && !outclassed && (
              <span className="offer-missing">{formatMoney(missing)} to go</span>
            )}
            <Button
              variant={missing <= 0 && !outclassed ? 'primary' : 'normal'}
              disabled={missing > 0 || outclassed}
              onClick={() => campaign.buy(item)}
            >
              Buy
            </Button>
          </>
        )}
      </footer>
    </article>
  );
}
