import { type Instrument, useInstrument } from '../shared/use-instrument.ts';
import { useMeter } from './use-meter.ts';

/** In the inspector: what the reading means, and whether it can be trusted. */
export function MeterInsight({ partId }: { partId: string }) {
  const instrument = useInstrument(partId);
  return instrument && <Insight key={partId} part={instrument.part} />;
}

function Insight({ part }: Pick<Instrument, 'part'>) {
  const { power, text, warning } = useMeter(part);
  return (
    <div className="lb-insight">
      <p data-tone={power && warning ? 'problem' : undefined}>
        {power ? text : 'The meter is switched off. Turn the dial to choose what to measure.'}
      </p>
    </div>
  );
}
