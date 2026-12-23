import {
  type LimitedPart,
  limitsOf,
  type MeterModel,
  type ScopeModel,
  type SupplyModel,
} from '@livebench/catalog';
import type { ComponentType } from 'react';
import { LogicAnalyzer } from './logic/analyzer-face.tsx';
import { Multimeter } from './meter/meter-face.tsx';
import { Hantek } from './scope/hantek-face.tsx';
import { PocketScope } from './scope/pocket-face.tsx';
import { TwoChannelScope } from './scope/two-channel-face.tsx';
import { type Instrument, useInstrument } from './shared/use-instrument.ts';
import { Adapter } from './supply/adapter-face.tsx';
import { AdjustableSupply } from './supply/adjustable-face.tsx';
import { Korad } from './supply/korad-face.tsx';

type InstrumentFace = ComponentType<{ instrument: Instrument }>;

const scopes: Record<ScopeModel, InstrumentFace> = {
  pocket: PocketScope,
  twoChannel: TwoChannelScope,
  hantek: Hantek,
};
const supplies: Record<SupplyModel, InstrumentFace> = {
  adapter: Adapter,
  adjustable: AdjustableSupply,
  korad: Korad,
};
const meters: Record<MeterModel, InstrumentFace> = {
  bargain: Multimeter,
  handheld: Multimeter,
  bench: Multimeter,
};

/** The front panel that fits the model of an instrument on the bench. */
function face<T extends LimitedPart>(type: T, faces: Record<string, InstrumentFace>) {
  return function InstrumentOnBench({ partId }: { partId: string }) {
    const instrument = useInstrument(partId);
    if (!instrument) return null;
    const { model } = limitsOf(type, instrument.part.model);
    const Panel = faces[model];
    return Panel ? <Panel key={`${partId} ${model}`} instrument={instrument} /> : null;
  };
}

export const ScopeFace = face('hantek-dso2d15', scopes);
export const SupplyFace = face('korad-u202', supplies);
export const MeterFace = face('multimeter', meters);

/** It comes in one model. */
export function LogicAnalyzerFace({ partId }: { partId: string }) {
  const instrument = useInstrument(partId);
  return instrument && <LogicAnalyzer key={partId} instrument={instrument} />;
}
