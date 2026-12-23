import type { Frame, ScopeScreen } from '@livebench/protocol';
import { Tooltip } from '@livebench/ui';
import { type CSSProperties, useRef } from 'react';
import { centredAt, Face } from '../shared/face.tsx';
import { type Instrument, useFrames } from '../shared/use-instrument.ts';
import { METER_LOOKS } from './meter-looks.tsx';
import { isConnected } from './ohms.ts';
import { meterReading, meterResolution } from './reading.ts';
import { ADVICE, type Mode, TREND_COLUMNS, useBeep, useMeter } from './use-meter.ts';

/** Positions of the dial, clockwise in degrees from the top. */
const POSITIONS: { mode: Mode | 'off'; angle: number; label: string; name: string }[] = [
  { mode: 'off', angle: -90, label: 'OFF', name: 'Off' },
  { mode: 'dcVolts', angle: -50, label: 'V⎓', name: 'Voltage, DC' },
  { mode: 'acVolts', angle: -14, label: 'V∿', name: 'Voltage, AC' },
  { mode: 'dcAmps', angle: 22, label: 'A⎓', name: 'Current, DC' },
  { mode: 'acAmps', angle: 58, label: 'A∿', name: 'Current, AC' },
  { mode: 'ohms', angle: 94, label: 'Ω', name: 'Resistance' },
  { mode: 'continuity', angle: 130, label: '•)))', name: 'Continuity' },
];

/** A multimeter. The models differ in looks and precision, but work the same. */
export function Multimeter({ instrument: { part, set } }: { instrument: Instrument }) {
  const meter = useMeter(part);
  useBeep(part.id, meter);
  const { mode, power, unit, isDc, limits, value, resistance, warning, readScreen } = meter;
  const look = METER_LOOKS[limits.model];
  const { dial } = look;
  const { digits, prefix } = meterReading(value, limits, part.id, unit);
  const position = POSITIONS.find((entry) => entry.mode === (power ? mode : 'off'));
  const turnTo = (next: Mode | 'off') =>
    set('Turn the dial', next === 'off' ? { power: false } : { power: true, mode: next });
  const offered = POSITIONS.filter(({ mode: m }) => m === 'off' || limits.modes.includes(m));

  return (
    <Face
      label={look.name}
      className={`lb-meter-face ${look.className}`}
      {...look.size}
      art={look.art}
    >
      <Tooltip title="Display" description={meter.text} side="right">
        <div className="lb-meter-lcd" style={centredAt(...look.display)}>
          {power && (
            <>
              <small>
                <span>
                  {resistance
                    ? mode === 'continuity' && !resistance.powered && !Number.isNaN(value)
                      ? isConnected(resistance)
                        ? '•))) CONNECTED'
                        : 'NOT CONNECTED'
                      : 'Ω'
                    : isDc
                      ? 'DC'
                      : look.trend
                        ? 'AC TRUE RMS'
                        : 'AC'}
                </span>
                {warning && !resistance && <b>!</b>}
              </small>
              <output>
                {digits}
                <span>
                  {prefix}
                  {unit}
                </span>
              </output>
              {warning && resistance && <strong>POWER IS ON</strong>}
              {look.trend && !resistance && (
                <Trend read={readScreen} smallest={50 * meterResolution(limits, unit)} />
              )}
            </>
          )}
        </div>
      </Tooltip>

      <div className="lb-meter-dial" role="radiogroup" aria-label="Dial">
        {offered.map(({ mode: entry, angle, label, name }) => {
          const radians = ((angle - 90) * Math.PI) / 180;
          const x = dial.x + dial.labels * Math.cos(radians);
          const y = dial.y + dial.labels * Math.sin(radians);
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
              ...centredAt(dial.x, dial.y, dial.radius * 2),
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

/** The last moments of the signal, which shows at a glance if a reading is steady. */
function Trend({
  read,
  smallest,
}: {
  read: (frame: Frame | null) => ScopeScreen | null;
  /** The strip never spans less, so that noise too small to read stays a flat line. */
  smallest: number;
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
    if (high - low < smallest) high = low + smallest;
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
