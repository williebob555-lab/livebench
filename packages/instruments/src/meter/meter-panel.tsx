import { defaultParams, multimeter } from '@livebench/catalog';
import { deviceId } from '@livebench/document';
import { useBench } from '@livebench/module';
import type { ScopeScreen } from '@livebench/protocol';
import { formatQuantity, Segmented } from '@livebench/ui';
import { useEffect, useId, useRef } from 'react';
import { steady } from '../scope/readouts.ts';
import { averagesRequest, DISPLAY_WINDOW } from '../shared/averages.ts';
import { InstrumentFrame } from '../shared/instrument-frame.tsx';
import { ScopeFeed } from '../shared/scope-feed.ts';
import { type Instrument, useFrames, useReading } from '../shared/use-instrument.ts';

type Mode = 'dcVolts' | 'acVolts' | 'dcAmps' | 'acAmps';

const MODES: { value: Mode; label: string }[] = [
  { value: 'dcVolts', label: 'V ⎓' },
  { value: 'acVolts', label: 'V ∿' },
  { value: 'dcAmps', label: 'A ⎓' },
  { value: 'acAmps', label: 'A ∿' },
];
const TREND_COLUMNS = 160;

export function MeterPanel() {
  return (
    <InstrumentFrame definition={multimeter}>
      {(instrument) => <Meter key={instrument.part.id} instrument={instrument} />}
    </InstrumentFrame>
  );
}

function Meter({ instrument: { part, set } }: { instrument: Instrument }) {
  const { core } = useBench();
  const feed = ScopeFeed.of(core);
  const key = `meter:${part.id}:${useId()}`;
  const mode = (part.params.mode ?? defaultParams(multimeter).mode) as Mode;
  const isVolts = mode === 'dcVolts' || mode === 'acVolts';
  const isDc = mode === 'dcVolts' || mode === 'dcAmps';
  useEffect(() => {
    const device = deviceId(part.id, isVolts ? 'volts' : 'amps');
    const input = { kind: 'state', device, state: 'measured' } as const;
    feed.set(key, averagesRequest([input], [1], DISPLAY_WINDOW, TREND_COLUMNS));
  }, [feed, key, part.id, isVolts]);
  useEffect(() => () => feed.set(key, null), [feed, key]);

  // A real meter settles a few times a second; faster digits cannot be read.
  const screen = useReading((frame) => feed.screen(key, frame), 4);
  const m = screen?.measurements[0];
  const unit = isVolts ? 'V' : 'A';
  // Below this, a reading is the simulation's rounding.
  const settle = (value: number) => (Math.abs(value) < 1e-9 ? 0 : value);
  const value = m ? settle(isDc ? m.mean : m.acRms) : Number.NaN;

  return (
    <div className="lb-meter">
      <div className="lb-meter-display" data-theme="dark">
        <output className="lb-reading">{steady(value, unit)}</output>
        <Trend read={(frame) => feed.screen(key, frame)} />
      </div>
      <Segmented
        label="Mode"
        value={mode}
        options={MODES}
        onChange={(next) => set('Set meter mode', { mode: next })}
      />
      <p className="lb-instrument-advice" data-tone={hint(m, isDc, unit) ? 'hint' : 'fine'}>
        <span>{hint(m, isDc, unit) ?? ADVICE[mode]}</span>
      </p>
    </div>
  );
}

const ADVICE: Record<Mode, string> = {
  dcVolts:
    'Average voltage between V and COM. Touch the two sides of a part to see how much it drops.',
  acVolts: 'True RMS of the changing part, between V and COM. This is how audio levels are given.',
  dcAmps:
    'Average current into A and out of COM. The circuit has to be opened so that it flows through the meter.',
  acAmps: 'True RMS of the changing current, into A and out of COM.',
};

/** Points out a dial setting that hides most of the signal. */
function hint(m: ScopeScreen['measurements'][number] | undefined, isDc: boolean, unit: string) {
  if (!m) return null;
  const mean = Math.abs(m.mean);
  if (isDc && m.acRms > 5 * mean && m.acRms > 1e-3) {
    return `Most of this signal is changing, so its average is near zero. Switch to ${unit} ∿ to see ${formatQuantity(m.acRms, unit)}.`;
  }
  if (!isDc && mean > 5 * m.acRms && mean > 1e-3) {
    return `This is almost steady. Switch to ${unit} ⎓ to see ${formatQuantity(m.mean, unit)}.`;
  }
  return null;
}

/** The last moments of the signal, which shows at a glance if a reading is steady. */
function Trend({
  read,
}: {
  read: (frame: Parameters<Parameters<typeof useFrames>[0]>[0]) => ScopeScreen | null;
}) {
  const path = useRef<SVGPathElement>(null);
  useFrames((frame) => {
    const columns = read(frame)?.sweeps[0]?.channels[0];
    if (!path.current) return;
    if (!columns) {
      path.current.setAttribute('d', '');
      return;
    }
    let [low, high] = [Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY];
    for (const value of columns) {
      if (Number.isNaN(value)) continue;
      low = Math.min(low, value);
      high = Math.max(high, value);
    }
    // Always include zero, so that a small ripple on a large voltage looks small.
    low = Math.min(low, 0);
    high = Math.max(high, 0);
    const y = (value: number) => 38 - (36 * (value - low)) / (high - low || 1);
    let d = '';
    for (let i = 0; i < columns.length; i += 2) {
      const [min = Number.NaN, max = Number.NaN] = [columns[i], columns[i + 1]];
      // A short stroke keeps a flat line visible.
      if (!Number.isNaN(min)) d += `M${i / 2} ${y(max) - 0.6}V${y(min) + 0.6}`;
    }
    path.current.setAttribute('d', d);
  });
  return (
    <svg viewBox={`0 0 ${TREND_COLUMNS} 40`} preserveAspectRatio="none" aria-hidden="true">
      <path ref={path} />
    </svg>
  );
}
