import { formatQuantity } from '@livebench/ui';
import type { FigurePart } from '../circuit.ts';
import type { FilterView } from '../types.ts';
import { FigureValue } from './copy-value.tsx';
import { PartPicture, subjectOf } from './part-picture.tsx';

const LEFT = 356;
const RIGHT = 776;
const TOP = 60;
const BOTTOM = 420;
const DECADES = [10, 100, 1000, 10_000, 100_000];
const WIRE = 84;
const OUT = 240;

const x = (hertz: number) => LEFT + (Math.log10(hertz / 10) / 4) * (RIGHT - LEFT);
const y = (share: number) => BOTTOM - share * (BOTTOM - TOP);

/** Which share of a note is left across the lower part. */
export function shareLeft({ upper, ohms, farads }: FilterView, hertz: number): number {
  const reactance = 1 / (2 * Math.PI * hertz * farads);
  return (upper === 'capacitor' ? ohms : reactance) / Math.hypot(ohms, reactance);
}

/** The two parts on the left, and on the right how much of each note is left between them. */
export function Filter({ view, isSmall = false }: { view: FilterView; isSmall?: boolean }) {
  const { upper, ohms, farads, isCapacitorAsked, isCurveHidden, marks = [] } = view;
  const resistor: FigurePart = { kind: 'resistor', ohms };
  const capacitor: FigurePart = { kind: 'capacitor', volts: 0, farads };
  const parts = upper === 'capacitor' ? [capacitor, resistor] : [resistor, capacitor];
  const curve = Array.from({ length: 121 }, (_, i) => {
    const hertz = 10 * 10 ** (i / 30);
    return `${x(hertz).toFixed(1)} ${y(shareLeft(view, hertz)).toFixed(1)}`;
  });
  return (
    <svg
      className="figure"
      viewBox={isSmall ? '20 40 770 400' : '0 0 810 490'}
      role="img"
      aria-label={describe(view)}
      aria-hidden={isSmall || undefined}
      data-small={isSmall || undefined}
    >
      <path className="figure-wire figure-plain" d={`M${WIRE - 50} ${TOP}H${WIRE}V${BOTTOM}`} />
      <path className="figure-wire figure-plain" d={`M${WIRE} ${OUT}H${WIRE + 90}`} />
      <path className="figure-wire figure-plain" d={`M${WIRE - 30} ${BOTTOM}h60`} />
      <circle className="figure-joint" cx={WIRE} cy={OUT} r={7} />
      {parts.map((part, i) => {
        const at = i === 0 ? (TOP + OUT) / 2 : (OUT + BOTTOM) / 2;
        const value =
          part.kind === 'capacitor'
            ? isCapacitorAsked
              ? '? µF'
              : formatQuantity(farads, 'F')
            : formatQuantity(ohms, 'Ω');
        return (
          <g key={part.kind}>
            <g transform={`translate(${WIRE} ${at}) rotate(90)`}>
              {/* What is printed on the capacitor would give away what is asked for. */}
              {part.kind === 'capacitor' && isCapacitorAsked ? (
                <path className="figure-tank" d="M-8 -22V22M8 -22V22M-30 0H-8M8 0H30" />
              ) : (
                <PartPicture subject={subjectOf(part)} unit={isSmall ? 40 : 30} />
              )}
            </g>
            <text className="figure-part" x={WIRE + 44} y={at + 6}>
              <FigureValue text={value} isCopyable={!isSmall} />
            </text>
          </g>
        );
      })}
      <text className="figure-part" x={WIRE - 56} y={TOP - 16}>
        notes in
      </text>
      <text className="figure-part" x={WIRE + 100} y={OUT + 6}>
        output
      </text>
      <text className="figure-level" x={WIRE} y={BOTTOM + 28} textAnchor="middle">
        0{'\u202f'}V
      </text>

      {[0, 0.25, 0.5, 0.75, 1].map((share) => (
        <g key={share}>
          <line
            className={share === 0 ? 'figure-zero' : 'figure-volt'}
            x1={LEFT}
            x2={RIGHT}
            y1={y(share)}
            y2={y(share)}
          />
          <text className="figure-axis" x={LEFT - 10} y={y(share) + 5} textAnchor="end">
            {share * 100}
            {'\u202f'}%
          </text>
        </g>
      ))}
      {DECADES.map((hertz) => (
        <g key={hertz}>
          <line className="figure-volt" x1={x(hertz)} x2={x(hertz)} y1={TOP} y2={BOTTOM} />
          <text className="figure-axis" x={x(hertz)} y={BOTTOM + 24} textAnchor="middle">
            {formatQuantity(hertz, 'Hz')}
          </text>
        </g>
      ))}
      <text className="figure-axis" x={(LEFT + RIGHT) / 2} y={BOTTOM + 50} textAnchor="middle">
        how much of each note is left
      </text>
      {isCurveHidden ? (
        <text
          className="figure-asked"
          x={(LEFT + RIGHT) / 2}
          y={(TOP + BOTTOM) / 2 + 20}
          textAnchor="middle"
        >
          ?
        </text>
      ) : (
        <path className="figure-trace" data-channel={1} d={`M${curve.join('L')}`} />
      )}
      {marks.map((hertz) => {
        const share = shareLeft(view, hertz);
        const isLeft = hertz > 3000;
        return (
          <g key={hertz}>
            <circle className="figure-mark" cx={x(hertz)} cy={y(share)} r={6} />
            <text
              className="figure-level"
              x={x(hertz) + (isLeft ? -14 : 16)}
              y={y(share) + (upper === 'resistor' ? 24 : 18)}
              textAnchor={isLeft ? 'end' : 'start'}
            >
              <FigureValue text={formatQuantity(hertz, 'Hz')} isCopyable={!isSmall} />:{' '}
              {Math.round(share * 100)}
              {'\u202f'}%
            </text>
          </g>
        );
      })}
    </svg>
  );
}

function describe(view: FilterView): string {
  const { upper, ohms, farads, isCapacitorAsked, isCurveHidden } = view;
  const capacitor = isCapacitorAsked ? 'a capacitor' : `${formatQuantity(farads, 'F')}`;
  const resistor = formatQuantity(ohms, 'Ω');
  const parts = upper === 'capacitor' ? [capacitor, resistor] : [resistor, capacitor];
  const kept = upper === 'capacitor' ? 'high' : 'low';
  return `${parts.join(' above ')}, with the output between them.${isCurveHidden ? '' : ` The ${kept} notes are left.`}`;
}
