import { formatQuantity } from '@livebench/ui';
import type { BlocksView } from '../types.ts';
import { FigureValue } from './copy-value.tsx';
import { useGliding } from './gliding.ts';

const TOP = 60;
const BOTTOM = 430;
const LEFT = 90;
const RIGHT = 770;

/** Power as volts times amps, or charge as volts times farads: the area of a block. */
export function Blocks({ view, isSmall = false }: { view: BlocksView; isSmall?: boolean }) {
  const { of, items } = view;
  const most = Math.max(...items.map(({ volts }) => volts));
  const scale = view.upTo ?? (most <= 3 ? 3 : most <= 5 ? 5 : 10);
  const lines = Array.from({ length: scale + 1 }, (_, i) => i);
  const widest = items.reduce((sum, { width }) => sum + width, 0);
  const space = (RIGHT - LEFT) / items.length;
  // The blocks of one picture share a scale, and a single one leaves room at its sides.
  const perUnit = Math.min(
    (space - 40) / Math.max(...items.map(({ width }) => width)),
    ((RIGHT - LEFT) * 0.9) / widest,
  );
  const goal = items.map(({ volts, isVoltsAsked }) => (isVoltsAsked ? 0 : volts));
  const heights = useGliding(goal);
  const y = (volts: number) => BOTTOM - (volts / scale) * (BOTTOM - TOP);
  return (
    <svg
      className="figure"
      viewBox={isSmall ? '90 50 680 390' : '0 0 800 500'}
      role="img"
      aria-label={describe(view)}
      aria-hidden={isSmall || undefined}
      data-small={isSmall || undefined}
    >
      {lines.map((volts) => (
        <g key={volts}>
          <line
            className={volts === 0 ? 'figure-zero' : 'figure-volt'}
            x1={LEFT}
            x2={RIGHT}
            y1={y(volts)}
            y2={y(volts)}
          />
          <text className="figure-axis" x={LEFT - 12} y={y(volts) + 5} textAnchor="end">
            {volts}
            {'\u202f'}V
          </text>
        </g>
      ))}
      {items.map(({ volts, width: size, label, isVoltsAsked, isAreaAsked }, i) => {
        const width = size * perUnit;
        const middle = LEFT + (i + 0.5) * space;
        const x = middle - width / 2;
        const level = y(heights[i] ?? volts);
        const area = label ?? (isAreaAsked ? '?' : formatQuantity(volts * size, 'W', 3));
        return (
          <g key={i}>
            <rect className="figure-block" x={x} width={width} y={level} height={BOTTOM - level} />
            {of === 'charge' && (
              <path
                className="figure-tank"
                d={`M${x} ${TOP - 14}V${BOTTOM}H${x + width}V${TOP - 14}`}
              />
            )}
            <text className="figure-level" x={middle} y={level - 12} textAnchor="middle">
              <FigureValue
                text={isVoltsAsked ? '? V' : `${volts}\u202fV`}
                isCopyable={!isSmall && heights[i] === goal[i]}
              />
            </text>
            <text
              className="figure-area"
              x={middle}
              y={(level + BOTTOM) / 2 + 6}
              textAnchor="middle"
            >
              {of === 'power' ? (
                <FigureValue text={area} isCopyable={!isSmall} />
              ) : (
                !isVoltsAsked && area
              )}
            </text>
            <text className="figure-part" x={middle} y={BOTTOM + 30} textAnchor="middle">
              <FigureValue
                text={
                  of === 'power'
                    ? `${Number((size * 1000).toPrecision(3))}\u202fmA`
                    : formatQuantity(size, 'F')
                }
                isCopyable={!isSmall}
              />
            </text>
            {of === 'charge' && isVoltsAsked && (
              <text className="figure-amps" x={middle} y={BOTTOM + 54} textAnchor="middle">
                {area}
              </text>
            )}
          </g>
        );
      })}
    </svg>
  );
}

function describe({ of, items }: BlocksView): string {
  const parts = items.map(({ volts, width, isVoltsAsked }) => {
    const height = isVoltsAsked ? 'an unknown voltage' : `${volts} V`;
    return of === 'power'
      ? `${height} times ${Number((width * 1000).toPrecision(3))} mA`
      : `${formatQuantity(width, 'F')} filled to ${height}`;
  });
  return `${of === 'power' ? 'Power as the area of a block' : 'Capacitors as tanks'}: ${parts.join(', and ')}.`;
}
