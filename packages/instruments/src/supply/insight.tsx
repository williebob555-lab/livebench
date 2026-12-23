import { type Instrument, useInstrument } from '../shared/use-instrument.ts';
import { OperatingPoint } from './operating-point.tsx';
import { explain } from './reading.ts';
import { useSupply } from './use-supply.ts';

/** In the inspector: where on its limits the supply is working, and what that means. */
export function SupplyInsight({ partId }: { partId: string }) {
  const instrument = useInstrument(partId);
  return instrument && <Insight key={partId} part={instrument.part} />;
}

function Insight({ part }: Pick<Instrument, 'part'>) {
  const { settings, reading } = useSupply(part);
  return (
    <div className="lb-insight">
      <OperatingPoint settings={settings} reading={reading} />
      <p>{explain(settings, reading)}</p>
    </div>
  );
}
