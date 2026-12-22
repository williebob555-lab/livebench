import type { PartDefinition } from '@livebench/catalog';
import { Button, Segmented } from '@livebench/ui';
import type { ReactNode } from 'react';
import { type Instrument, useAddInstrument, useInstrument } from './use-instrument.ts';

interface InstrumentFrameProps {
  definition: PartDefinition;
  children(instrument: Instrument): ReactNode;
}

/** Finds the instrument a panel is for, and offers a choice or a new one where needed. */
export function InstrumentFrame({ definition, children }: InstrumentFrameProps) {
  const instrument = useInstrument(definition);
  const add = useAddInstrument(definition);
  if (!instrument) {
    return (
      <div className="lb-instrument-empty">
        <h2>{definition.name}</h2>
        <p>{definition.explanation.summary}</p>
        {add ? (
          <Button variant="primary" onClick={add}>
            Put one on the bench
          </Button>
        ) : (
          <p>Open a circuit to use it.</p>
        )}
      </div>
    );
  }
  const { all, part, choose } = instrument;
  return (
    <div className="lb-instrument">
      {all.length > 1 && (
        <Segmented
          label="Instrument"
          value={part.id}
          options={all.map(({ id, name }) => ({ value: id, label: name }))}
          onChange={choose}
        />
      )}
      {children(instrument)}
    </div>
  );
}
