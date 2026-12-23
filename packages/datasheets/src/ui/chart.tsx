import { type PointerEvent, useRef, useState } from 'react';
import type { Axis, CurveView } from '../measured.ts';
import type { Measure } from './live.ts';
import { Symbols, showValue } from './text.tsx';

const WIDTH = 440;
const HEIGHT = 230;
const PLOT = { left: 54, right: 372, top: 12, bottom: 188 };

interface Scale {
  /** From a value to pixels. */
  at(value: number): number;
  /** From pixels to a value. */
  value(at: number): number;
  ticks: number[];
  low: number;
  high: number;
  isLog: boolean;
}

/** 0 to a round number just above the largest value, or whole powers of ten. */
function scaleFor(axis: Axis, values: number[], from: number, to: number): Scale {
  const largest = Math.max(...values);
  if (axis.scale === 'log') {
    const smallest = Math.min(...values.filter((value) => value > 0));
    const low = Math.floor(Math.log10(smallest) + 1e-9);
    const high = Math.ceil(Math.log10(largest) - 1e-9);
    const span = Math.max(1, high - low);
    return {
      at: (value) => from + ((Math.log10(value) - low) / span) * (to - from),
      value: (at) => 10 ** (low + ((at - from) / (to - from)) * span),
      ticks: Array.from({ length: span + 1 }, (_, index) => 10 ** (low + index)),
      low: 10 ** low,
      high: 10 ** (low + span),
      isLog: true,
    };
  }
  const rough = largest / 4;
  const ten = 10 ** Math.floor(Math.log10(rough));
  const step = ([1, 2, 2.5, 5, 10].find((nice) => nice * ten >= rough * 0.999) ?? 10) * ten;
  const count = Math.ceil(largest / step - 1e-9);
  const high = count * step;
  return {
    at: (value) => from + (value / high) * (to - from),
    value: (at) => ((at - from) / (to - from)) * high,
    ticks: Array.from({ length: count + 1 }, (_, index) => index * step),
    low: 0,
    high,
    isLog: false,
  };
}

/** Where the fine lines go: every fifth of a step, or 2 to 9 within a power of ten. */
function between({ ticks, at, isLog }: Scale): number[] {
  return ticks.slice(0, -1).flatMap((tick, index) => {
    const next = ticks[index + 1] as number;
    return isLog
      ? [2, 3, 4, 5, 6, 7, 8, 9].map((factor) => at(tick * factor))
      : [0.2, 0.4, 0.6, 0.8].map((share) => at(tick + share * (next - tick)));
  });
}

/** The value of a line at x, or undefined where it has none. */
function valueAt(points: [number, number][], x: number): number | undefined {
  const after = points.findIndex(([px]) => px >= x);
  if (after < 0) return undefined;
  const [x1, y1] = points[after] as [number, number];
  const before = points[after - 1];
  if (!before) return x1 === x ? y1 : undefined;
  const [x0, y0] = before;
  return y0 + ((y1 - y0) * (x - x0)) / (x1 - x0 || 1);
}

/** One set of curves, with the part on the bench as a dot that moves on it. */
export function Chart({
  curve,
  measure,
  name,
}: {
  curve: CurveView;
  measure: Measure;
  name?: string;
}) {
  const area = useRef<SVGSVGElement>(null);
  const [pointed, setPointed] = useState<number | null>(null);
  const { lines, held } = curve;
  const all = lines.flatMap(({ points }) => points);
  const x = scaleFor(
    curve.x,
    all.map(([value]) => value),
    PLOT.left,
    PLOT.right,
  );
  const y = scaleFor(
    curve.y,
    all.map(([, value]) => value),
    PLOT.bottom,
    PLOT.top,
  );

  const follow = (event: PointerEvent) => {
    const box = area.current?.getBoundingClientRect();
    if (!box) return;
    const at = ((event.clientX - box.left) / box.width) * WIDTH;
    setPointed(at < PLOT.left || at > PLOT.right ? null : x.value(at));
  };
  const now = curve.live && {
    x: Math.abs(measure(curve.live.x) ?? Number.NaN),
    y: Math.abs(measure(curve.live.y) ?? Number.NaN),
  };
  const isOn = now && now.x >= x.low && now.x <= x.high && now.y >= y.low && now.y <= y.high;
  const readings =
    pointed === null
      ? []
      : lines.flatMap((line) => {
          const value = valueAt(line.points, pointed);
          return value === undefined ? [] : [{ held: line.held, value }];
        });

  return (
    <figure className="ds-chart">
      <figcaption>
        <strong>{curve.title}</strong>
        <p>{curve.reading}</p>
      </figcaption>
      <div className="ds-plot">
        <svg
          ref={area}
          viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
          role="img"
          aria-label={`${curve.title}. ${curve.reading}`}
          onPointerMove={follow}
          onPointerLeave={() => setPointed(null)}
        >
          <path
            className="ds-grid-fine"
            d={[
              ...between(x).map((at) => `M${at} ${PLOT.top}V${PLOT.bottom}`),
              ...between(y).map((at) => `M${PLOT.left} ${at}H${PLOT.right}`),
            ].join('')}
          />
          {y.ticks.map((tick) => (
            <g key={tick}>
              <path className="ds-grid" d={`M${PLOT.left} ${y.at(tick)}H${PLOT.right}`} />
              <text className="ds-tick" x={PLOT.left - 6} y={y.at(tick)} data-axis="y">
                {showValue(tick, curve.y.unit)}
              </text>
            </g>
          ))}
          {x.ticks.map((tick) => (
            <text key={tick} className="ds-tick" x={x.at(tick)} y={PLOT.bottom + 14} data-axis="x">
              {showValue(tick, curve.x.unit)}
            </text>
          ))}
          <path
            className="ds-frame"
            d={`M${PLOT.left} ${PLOT.top}H${PLOT.right}V${PLOT.bottom}H${PLOT.left}Z`}
          />
          <text className="ds-axis-name" x={(PLOT.left + PLOT.right) / 2} y={HEIGHT - 8}>
            {curve.x.label}
          </text>
          {pointed !== null && (
            <path className="ds-crosshair" d={`M${x.at(pointed)} ${PLOT.top}V${PLOT.bottom}`} />
          )}
          {lines.map((line, index) => {
            const last = line.points.at(-1);
            return (
              <g key={line.held ?? 'only'}>
                <path
                  className="ds-line"
                  style={{ opacity: 0.45 + (0.55 * (index + 1)) / lines.length }}
                  d={line.points
                    .map(
                      ([px, py], i) =>
                        `${i ? 'L' : 'M'}${x.at(px).toFixed(1)} ${y.at(Math.max(py, y.low)).toFixed(1)}`,
                    )
                    .join('')}
                />
                {held && last && (
                  <text className="ds-held" x={x.at(last[0]) + 6} y={y.at(last[1])}>
                    {showValue(line.held ?? 0, held.unit)}
                    {index === lines.length - 1 && ` ${held.symbol.replace('_', '')}`}
                  </text>
                )}
              </g>
            );
          })}
          {isOn && now && (
            <g className="ds-now">
              <circle cx={x.at(now.x)} cy={y.at(now.y)} r={5} />
              <text x={x.at(now.x) + 9} y={y.at(now.y) - 8}>
                {name}
              </text>
            </g>
          )}
        </svg>
        {pointed !== null && readings.length > 0 && (
          <div
            className="ds-readout"
            style={{ left: `${(x.at(pointed) / WIDTH) * 100}%` }}
            data-side={x.at(pointed) > WIDTH / 2 ? 'left' : 'right'}
          >
            <small>
              {curve.x.label} {showValue(pointed, curve.x.unit)}
            </small>
            {[...readings].reverse().map((reading) => (
              <span key={reading.held ?? 'only'}>
                <strong>{showValue(reading.value, curve.y.unit)}</strong>
                {held && (
                  <small>
                    <Symbols text={held.symbol} /> {showValue(reading.held ?? 0, held.unit)}
                  </small>
                )}
              </span>
            ))}
          </div>
        )}
      </div>
    </figure>
  );
}
