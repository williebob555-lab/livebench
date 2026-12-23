import { effectiveParams, limitsOf, powerSupply, type SupplyLimits } from '@livebench/catalog';
import { useBench } from '@livebench/module';
import { useObservable } from '@livebench/ui';
import { useEffect, useId, useMemo } from 'react';
import { ScopeFeed } from '../shared/scope-feed.ts';
import { type Instrument, useReading } from '../shared/use-instrument.ts';
import { readSupply, type SupplyReading, type SupplySettings, supplyRequest } from './reading.ts';

export interface Supply {
  settings: SupplySettings;
  limits: SupplyLimits;
  reading: SupplyReading;
}

const settingsOf = (part: Instrument['part']) =>
  effectiveParams(powerSupply, part) as unknown as SupplySettings;

/** What a supply is set to and what it is delivering, from the running circuit. */
export function useSupply(part: Instrument['part']): Supply {
  const { core, live } = useBench();
  const circuit = useObservable(live);
  const feed = ScopeFeed.of(core);
  const key = `supply:${part.id}:${useId()}`;
  const settings = useMemo(() => settingsOf(part), [part]);
  useEffect(() => {
    feed.set(key, supplyRequest(part.id, circuit));
  }, [feed, key, part.id, circuit]);
  useEffect(() => () => feed.set(key, null), [feed, key]);
  const screen = useReading((frame) => feed.screen(key, frame));
  return {
    settings,
    limits: limitsOf('korad-u202', part.model),
    reading: readSupply(settings, screen),
  };
}

/** Moves the set voltage, for a knob. A step is never finer than the supply can set. */
export function turnVoltage({ part, turn }: Instrument, by: number): void {
  const { voltageStep, minVoltage, maxVoltage } = limitsOf('korad-u202', part.model);
  turn('Set voltage', (current) => {
    const next = settingsOf(current).voltage + stepOf(by, voltageStep);
    return { voltage: within(next, minVoltage, maxVoltage) };
  });
}

export function turnCurrentLimit({ part, turn }: Instrument, by: number): void {
  const { currentStep, minCurrentLimit, maxCurrent } = limitsOf('korad-u202', part.model);
  turn('Set current limit', (current) => {
    const next = settingsOf(current).currentLimit + stepOf(by, currentStep);
    return { currentLimit: within(next, minCurrentLimit, maxCurrent) };
  });
}

const stepOf = (by: number, least: number) => Math.sign(by) * Math.max(Math.abs(by), least);

const within = (value: number, min: number, max: number) =>
  Number(Math.min(max, Math.max(min, value)).toFixed(4));
