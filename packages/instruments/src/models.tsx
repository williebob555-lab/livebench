import {
  type LimitedPart,
  limitsOf,
  logicAnalyzer,
  type MeterModel,
  multimeter,
  oscilloscope,
  powerSupply,
  type ScopeModel,
  type SupplyModel,
} from '@livebench/catalog';
import type { BenchModule, ToolDisplay } from '@livebench/module';
import type { ComponentType } from 'react';
import { ANALYZER_DISPLAY, LogicAnalyzer } from './logic/analyzer-face.tsx';
import { Multimeter } from './meter/meter-face.tsx';
import { METER_LOOKS } from './meter/meter-looks.tsx';
import { HANTEK_DISPLAY, Hantek } from './scope/hantek-face.tsx';
import { POCKET_DISPLAY, PocketScope } from './scope/pocket-face.tsx';
import { TWO_CHANNEL_DISPLAY, TwoChannelScope } from './scope/two-channel-face.tsx';
import { displayOn } from './shared/layout.ts';
import { type Instrument, useInstrument } from './shared/use-instrument.ts';
import { Adapter } from './supply/adapter-face.tsx';
import { ADJUSTABLE_DISPLAY, AdjustableSupply } from './supply/adjustable-face.tsx';
import { KORAD_DISPLAY, Korad } from './supply/korad-face.tsx';

/** The display of each model, with the frame around it. */
const scopeDisplays: Record<ScopeModel, ToolDisplay> = {
  pocket: POCKET_DISPLAY,
  twoChannel: TWO_CHANNEL_DISPLAY,
  hantek: HANTEK_DISPLAY,
};
const supplyDisplays: Record<SupplyModel, ToolDisplay | undefined> = {
  // It only has a lamp.
  adapter: undefined,
  adjustable: ADJUSTABLE_DISPLAY,
  korad: KORAD_DISPLAY,
};

export const displays: BenchModule['displays'] = {
  [oscilloscope.type]: (model) => scopeDisplays[limitsOf('hantek-dso2d15', model).model],
  [powerSupply.type]: (model) => supplyDisplays[limitsOf('korad-u202', model).model],
  [multimeter.type]: (model) => {
    const { display, size } = METER_LOOKS[limitsOf('multimeter', model).model];
    return displayOn(size, display);
  },
  [logicAnalyzer.type]: () => ANALYZER_DISPLAY,
};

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
