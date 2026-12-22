import { defaultParams, multimeter } from '@livebench/catalog';
import { deviceId } from '@livebench/document';
import { useBench } from '@livebench/module';
import type { Frame, ScopeScreen } from '@livebench/protocol';
import { formatQuantity, Tooltip } from '@livebench/ui';
import { type CSSProperties, useEffect, useId, useRef } from 'react';
import { averagesRequest, DISPLAY_WINDOW } from '../shared/averages.ts';
import { centredAt, Face } from '../shared/face.tsx';
import { useLimits } from '../shared/limits.ts';
import { ScopeFeed } from '../shared/scope-feed.ts';
import { type Instrument, useFrames, useInstrument, useReading } from '../shared/use-instrument.ts';
import { METER_SIZE, meterArt } from './meter-art.tsx';
import { meterReading } from './reading.ts';

type Mode = 'dcVolts' | 'acVolts' | 'dcAmps' | 'acAmps';

/** Positions of the dial, clockwise in degrees from the top. */
const POSITIONS: { mode: Mode | 'off'; angle: number; label: string; name: string }[] = [
  { mode: 'off', angle: -90, label: 'OFF', name: 'Off' },
  { mode: 'dcVolts', angle: -50, label: 'V⎓', name: 'Voltage, DC' },
  { mode: 'acVolts', angle: -14, label: 'V∿', name: 'Voltage, AC' },
  { mode: 'dcAmps', angle: 22, label: 'A⎓', name: 'Current, DC' },
  { mode: 'acAmps', angle: 58, label: 'A∿', name: 'Current, AC' },
];
const DIAL = { x: 380, y: 830, radius: 190, labels: 262 };
const TREND_COLUMNS = 160;

export function MeterFace({ partId }: { partId: string }) {
  const instrument = useInstrument(partId);
  return instrument && <Meter key={partId} instrument={instrument} />;
}

function Meter({ instrument: { part, set } }: { instrument: Instrument }) {
  const { core } = useBench();
  const feed = ScopeFeed.of(core);
  const key = `meter:${part.id}:${useId()}`;
  const limits = useLimits('multimeter');
  const { mode, power } = { ...defaultParams(multimeter), ...part.params } as {
    mode: Mode;
    power: boolean;
  };
  const isVolts = mode === 'dcVolts' || mode === 'acVolts';
  const isDc = mode === 'dcVolts' || mode === 'dcAmps';
  useEffect(() => {
    const device = deviceId(part.id, isVolts ? 'volts' : 'amps');
    const input = { kind: 'state', device, state: 'measured' } as const;
    feed.set(key, power ? averagesRequest([input], [1], DISPLAY_WINDOW, TREND_COLUMNS) : null);
  }, [feed, key, part.id, isVolts, power]);
  useEffect(() => () => feed.set(key, null), [feed, key]);

  // A real meter settles a few times a second; faster digits cannot be read.
  const screen = useReading((frame) => feed.screen(key, frame), 4);
  const m = screen?.measurements[0];
  const unit = isVolts ? 'V' : 'A';
  const { digits, prefix } = meterReading(
    m ? (isDc ? m.mean : m.acRms) : Number.NaN,
    limits,
    part.id,
  );
  const position = POSITIONS.find((entry) => entry.mode === (power ? mode : 'off'));
  const turnTo = (next: Mode | 'off') =>
    set('Turn the dial', next === 'off' ? { power: false } : { power: true, mode: next });
  const offered = POSITIONS.filter(({ mode: m }) => m === 'off' || limits.modes.includes(m));

  return (
    <Face label="Multimeter" className="lb-meter-face" {...METER_SIZE} art={meterArt}>
      <Tooltip title="Display" description={hint(m, isDc, unit) ?? ADVICE[mode]} side="right">
        <div className="lb-meter-lcd" style={centredAt(380, 270, 560, 270)}>
          {power && (
            <>
              <small>
                {isDc ? 'DC' : 'AC TRUE RMS'}
                {hint(m, isDc, unit) && <b> !</b>}
              </small>
              <output>
                {digits}
                <span>
                  {prefix}
                  {unit}
                </span>
              </output>
              <Trend read={(frame) => feed.screen(key, frame)} />
            </>
          )}
        </div>
      </Tooltip>

      <div className="lb-meter-dial" role="radiogroup" aria-label="Dial">
        {offered.map(({ mode: entry, angle, label, name }) => {
          const radians = ((angle - 90) * Math.PI) / 180;
          const x = DIAL.x + DIAL.labels * Math.cos(radians);
          const y = DIAL.y + DIAL.labels * Math.sin(radians);
          return (
            <Tooltip key={entry} title={name} description={entry === 'off' ? '' : ADVICE[entry]}>
              {/* biome-ignore lint/a11y/useSemanticElements: styled as print on the case */}
              <button
                type="button"
                role="radio"
                aria-checked={position?.mode === entry}
                style={centredAt(x, y, 110, 74)}
                onClick={() => turnTo(entry)}
              >
                {label}
              </button>
            </Tooltip>
          );
        })}
        <button
          type="button"
          className="lb-meter-knob"
          aria-label="Next position"
          style={
            {
              ...centredAt(DIAL.x, DIAL.y, DIAL.radius * 2),
              '--angle': `${position?.angle ?? 0}deg`,
            } as CSSProperties
          }
          onClick={() => {
            const index = offered.findIndex(({ mode: entry }) => entry === position?.mode);
            turnTo(offered[(index + 1) % offered.length]?.mode ?? 'off');
          }}
        >
          <svg viewBox="-100 -100 200 200" aria-hidden="true">
            <circle className="skirt" r="96" />
            <path className="grip" d="M-26 -92Q0 -98 26 -92L22 84Q0 92 -22 84Z" />
            <path className="mark" d="M0 -84V-52" />
          </svg>
        </button>
      </div>
    </Face>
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
    return `Most of this signal is changing, so its average is near zero. Switch to ${unit}∿ to see ${formatQuantity(m.acRms, unit)}.`;
  }
  if (!isDc && mean > 5 * m.acRms && mean > 1e-3) {
    return `This is almost steady. Switch to ${unit}⎓ to see ${formatQuantity(m.mean, unit)}.`;
  }
  return null;
}

/** The last moments of the signal, which shows at a glance if a reading is steady. */
function Trend({ read }: { read: (frame: Frame | null) => ScopeScreen | null }) {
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
