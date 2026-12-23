import { effectiveParams, limitsOf, type MeterLimits, multimeter } from '@livebench/catalog';
import { deviceId } from '@livebench/document';
import { useBench } from '@livebench/module';
import type { Frame, ScopeScreen } from '@livebench/protocol';
import { formatQuantity, useObservable } from '@livebench/ui';
import { useCallback, useEffect, useId, useMemo } from 'react';
import { averagesRequest, DISPLAY_WINDOW } from '../shared/averages.ts';
import { ScopeFeed } from '../shared/scope-feed.ts';
import { type Instrument, useReading } from '../shared/use-instrument.ts';
import {
  explainOhms,
  isConnected,
  type OhmsReading,
  ohmsRequest,
  readOhms,
  sourcesNear,
} from './ohms.ts';
import type { MeterUnit } from './reading.ts';

export type Mode = 'dcVolts' | 'acVolts' | 'dcAmps' | 'acAmps' | 'ohms' | 'continuity';

const UNITS: Record<Mode, MeterUnit> = {
  dcVolts: 'V',
  acVolts: 'V',
  dcAmps: 'A',
  acAmps: 'A',
  ohms: 'Ω',
  continuity: 'Ω',
};
export const TREND_COLUMNS = 160;
/** Probing for a connection should feel immediate. */
const CONTINUITY_WINDOW = 0.05;

export interface Meter {
  mode: Mode;
  power: boolean;
  unit: MeterUnit;
  isDc: boolean;
  limits: MeterLimits;
  /** In the unit, or NaN before the first answer. */
  value: number;
  /** In Ω and continuity only. */
  resistance: OhmsReading | null;
  /** What is wrong with the setting or the reading, if anything. */
  warning: string | null;
  /** The reading in words. */
  text: string;
  /** For drawing the last moments of a voltage or current. */
  readScreen(frame: Frame | null): ScopeScreen | null;
}

/** What a multimeter is set to and what it reads. */
export function useMeter(part: Instrument['part']): Meter {
  const { core, live } = useBench();
  const circuit = useObservable(live);
  const feed = ScopeFeed.of(core);
  const key = `meter:${part.id}:${useId()}`;
  const limits = limitsOf('multimeter', part.model);
  const { mode, power } = effectiveParams(multimeter, part) as { mode: Mode; power: boolean };
  const unit = UNITS[mode];
  const sources = useMemo(
    () => (unit === 'Ω' ? sourcesNear(part.id, circuit) : []),
    [unit, part.id, circuit],
  );
  // Until the circuit has the test current, there is nothing to ask for.
  const isReady =
    unit !== 'Ω' ||
    circuit?.compiled.netlist.devices.some(({ id }) => id === deviceId(part.id, 'test'));

  useEffect(() => {
    if (!power || !isReady) {
      feed.set(key, null);
    } else if (unit === 'Ω') {
      const window = mode === 'continuity' ? CONTINUITY_WINDOW : DISPLAY_WINDOW;
      feed.set(key, ohmsRequest(part.id, sources, window));
    } else {
      const device = deviceId(part.id, unit === 'V' ? 'volts' : 'amps');
      const input = { kind: 'state', device, state: 'measured' } as const;
      feed.set(key, averagesRequest([input], [1], DISPLAY_WINDOW, TREND_COLUMNS));
    }
  }, [feed, key, part.id, mode, unit, power, sources, isReady]);
  useEffect(() => () => feed.set(key, null), [feed, key]);

  const readScreen = useCallback((frame: Frame | null) => feed.screen(key, frame), [feed, key]);
  // A real meter settles a few times a second; faster digits cannot be read.
  const screen = useReading(readScreen, mode === 'continuity' ? 10 : 4);
  const isDc = mode === 'dcVolts' || mode === 'dcAmps';
  const common = { mode, power, unit, isDc, limits, readScreen };

  if (unit === 'Ω') {
    // An answer from before the dial was turned has only one input.
    const resistance = readOhms(screen, sources);
    const nameOf = (id: string) => circuit?.document.parts[id]?.name;
    const text = explainOhms(resistance, nameOf, limits.maxOhms);
    const warning = resistance.powered ? text : null;
    return { ...common, value: resistance.ohms, resistance, warning, text };
  }
  const m = screen?.measurements[0];
  const warning = hiddenSignal(m, isDc, unit);
  return {
    ...common,
    value: m ? (isDc ? m.mean : m.acRms) : Number.NaN,
    resistance: null,
    warning,
    text: warning ?? ADVICE[mode],
  };
}

export const ADVICE: Record<Mode, string> = {
  dcVolts:
    'Average voltage between V and COM. Touch the two sides of a part to see how much it drops.',
  acVolts: 'True RMS of the changing part, between V and COM. This is how audio levels are given.',
  dcAmps:
    'Average current into A and out of COM. The circuit has to be opened so that it flows through the meter.',
  acAmps: 'True RMS of the changing current, into A and out of COM.',
  ohms: 'Resistance between V and COM. Switch the circuit off first: the meter uses a current of its own.',
  continuity:
    'Beeps when V and COM are connected. For finding broken wires and wrong connections, with the circuit switched off.',
};

/** Points out a dial setting that hides most of the signal. */
function hiddenSignal(
  m: ScopeScreen['measurements'][number] | undefined,
  isDc: boolean,
  unit: MeterUnit,
): string | null {
  if (!m) return null;
  const mean = Math.abs(m.mean);
  if (isDc && m.acRms > 5 * mean && m.acRms > 1e-3) {
    return `Most of this signal is changing, so its average is near zero. Switch to ${unit}∿ to see ${formatQuantity(m.acRms, unit)}.`;
  }
  if (!isDc && mean > 5 * m.acRms && mean > 1e-3) {
    return `This is almost steady. Switch to ${unit}⎓ to see ${formatQuantity(m.mean, unit)}.`;
  }
  return null;
}

/** Whether each meter has found a connection, however many panels show it. */
const connected = new Map<string, boolean>();

/** Beeps once for every connection that the meter finds. */
export function useBeep(partId: string, { mode, power, resistance }: Meter): void {
  const { cues } = useBench();
  const isListening = power && mode === 'continuity';
  const found = isListening && resistance !== null && isConnected(resistance);
  useEffect(() => {
    if (connected.get(partId) === found) return;
    connected.set(partId, found);
    if (found) cues.give('continuity');
  }, [cues, partId, found]);
}
