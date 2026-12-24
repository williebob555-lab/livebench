import { formatQuantity } from '@livebench/ui';
import { ampsThrough, ledVolts } from '../circuit.ts';
import type { CurveView } from '../types.ts';
import { CopyValueInFigure } from './copy-value.tsx';

const LEFT = 92;
const RIGHT = 640;
const TOP = 40;
const BOTTOM = 420;
const MOST_VOLTS = 3;
const MOST_AMPS = 0.02;

const x = (volts: number) => LEFT + (volts / MOST_VOLTS) * (RIGHT - LEFT);
const y = (amps: number) => BOTTOM - (amps / MOST_AMPS) * (BOTTOM - TOP);

/** Current against voltage, for an LED and for a resistor that agrees with it at the first mark. */
export function Curve({ view }: { view: CurveView }) {
  const { led, marks, band, upTo = MOST_VOLTS } = view;
  const part = { kind: 'led', color: led } as const;
  const [first = 2] = marks;
  const ohms = first / ampsThrough(part, first);
  const points: string[] = [];
  for (let volts = 1; volts <= upTo + 1e-9; volts += 0.01) {
    const amps = ampsThrough(part, volts);
    if (amps > MOST_AMPS) break;
    points.push(`${x(volts).toFixed(1)} ${y(amps).toFixed(1)}`);
  }
  const lineEnd = Math.min(upTo, MOST_VOLTS);
  return (
    <svg
      className="figure"
      viewBox="0 0 720 500"
      role="img"
      aria-label={`Current against voltage. ${marks
        .map((v) => `At ${v} V, the LED carries ${formatQuantity(ampsThrough(part, v), 'A', 2)}`)
        .join('. ')}. The resistor's current is a straight line.`}
    >
      {[0, 5, 10, 15, 20].map((milliamps) => (
        <g key={milliamps}>
          <line
            className="figure-volt"
            x1={LEFT}
            x2={RIGHT}
            y1={y(milliamps / 1000)}
            y2={y(milliamps / 1000)}
          />
          <text className="figure-axis" x={LEFT - 12} y={y(milliamps / 1000) + 5} textAnchor="end">
            {milliamps ? `${milliamps}\u202fmA` : '0'}
          </text>
        </g>
      ))}
      {[0, 1, 2, 3].map((volts) => (
        <text key={volts} className="figure-axis" x={x(volts)} y={BOTTOM + 26} textAnchor="middle">
          {volts}
          {'\u202f'}V
        </text>
      ))}
      <text className="figure-axis" x={(LEFT + RIGHT) / 2} y={BOTTOM + 52} textAnchor="middle">
        voltage across the part
      </text>
      <line className="figure-axis-line" x1={LEFT} x2={RIGHT} y1={BOTTOM} y2={BOTTOM} />
      <line className="figure-axis-line" x1={LEFT} x2={LEFT} y1={TOP} y2={BOTTOM} />

      {band && (
        <g>
          <rect
            className="figure-band"
            x={x(ledVolts(led, band[0]))}
            width={x(ledVolts(led, band[1])) - x(ledVolts(led, band[0]))}
            y={TOP}
            height={BOTTOM - TOP}
          />
          <text
            className="figure-part"
            x={x(ledVolts(led, band[0])) - 12}
            y={TOP + 16}
            textAnchor="end"
          >
            {formatQuantity(ledVolts(led, band[0]), 'V', 2)} to{' '}
            {formatQuantity(ledVolts(led, band[1]), 'V', 2)}
          </text>
        </g>
      )}
      <line
        className="figure-curve"
        data-kind="resistor"
        x1={x(0)}
        y1={y(0)}
        x2={x(lineEnd)}
        y2={y(lineEnd / ohms)}
      />
      <text
        className="figure-part"
        data-kind="resistor"
        x={x(0.8)}
        y={y(0.8 / ohms) - 14}
        textAnchor="end"
      >
        resistor
      </text>
      <polyline
        className="figure-curve"
        data-kind="led"
        points={`${x(0)} ${y(0)} ${points.join(' ')}`}
      />
      <text className="figure-part" data-kind="led" x={x(1.2)} y={y(0) - 12}>
        LED
      </text>
      {marks.map((volts, i) => {
        const amps = ampsThrough(part, volts);
        // Beside the steep curve, on the side where nothing else is.
        return (
          <g key={volts}>
            <circle className="figure-mark" cx={x(volts)} cy={y(amps)} r={6} />
            <text
              className="figure-volts"
              x={x(volts) - 14}
              y={y(amps) - (i === 0 ? 10 : 2)}
              textAnchor="end"
            >
              <CopyValueInFigure text={`${volts.toFixed(1)}\u202fV`} />,{' '}
              <CopyValueInFigure text={formatQuantity(amps, 'A', 2)} />
            </text>
          </g>
        );
      })}
    </svg>
  );
}
