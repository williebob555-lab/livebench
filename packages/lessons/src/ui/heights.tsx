import { formatQuantity } from '@livebench/ui';
import { type ReactNode, useEffect, useMemo, useRef, useState } from 'react';
import { type FigurePart, type HeightsView, isSettled, solve } from '../circuit.ts';
import { CopyValueInFigure } from './copy-value.tsx';
import { type Spot, type Stream, useFlow } from './flow.ts';
import { PartPicture, subjectOf } from './part-picture.tsx';

const TOP = 62;
const BOTTOM = 492;
const HEIGHT = 556;
const BATTERY = 104;
const FIRST = 214;

const volts = (value: number) => formatQuantity(value, 'V', 2).replace(/^(\d+)\u202fmV$/, tenths);
/** As everybody says it: 0.7 V and not 700 mV. */
const tenths = (_: string, thousandths: string) => `${Number(thousandths) / 1000}\u202fV`;
/** Always in milliamps, so that currents can be compared at a glance. */
const amps = (value: number) => `${Number((value * 1000).toPrecision(2))}\u202fmA`;

/** Follows its goal within a moment, so that a change can be watched. */
function useGliding(goal: number[]): number[] {
  const [shown, setShown] = useState(goal);
  const latest = useRef(shown);
  const key = goal.join();
  useEffect(() => {
    const to = key.split(',').map(Number);
    const from = latest.current;
    const show = (values: number[]) => {
      latest.current = values;
      setShown(values);
    };
    if (from.length !== to.length || matchMedia('(prefers-reduced-motion: reduce)').matches) {
      show(to);
      return;
    }
    const start = performance.now();
    let frame = requestAnimationFrame(function step(now) {
      const time = Math.min(1, Math.max(0, now - start) / 900);
      const share = 1 - (1 - time) ** 3;
      show(to.map((value, i) => (from[i] ?? value) + (value - (from[i] ?? value)) * share));
      if (time < 1) frame = requestAnimationFrame(step);
    });
    return () => cancelAnimationFrame(frame);
  }, [key]);
  return shown.length === goal.length ? shown : goal;
}

/** What a view says, in words. */
export function describe(view: HeightsView): string {
  const { levels } = solve(view);
  const parts = view.chain.map((part, i) => {
    const across = (levels[i] ?? 0) - (levels[i + 1] ?? 0);
    return `${nameOf(part)}${view.hidden?.includes('levels') ? '' : ` with ${volts(across)} across it`}`;
  });
  const beside = view.beside
    ? `, and beside the ${view.beside.which} part a ${nameOf(view.beside.part)}`
    : '';
  return `A ${view.supply} V supply, then ${parts.join(', then ')}${beside}. Height shows voltage.`;
}

function nameOf(part: FigurePart): string {
  if (part.kind === 'led') return 'LED';
  if (part.kind === 'sensor') return 'light sensor';
  return part.unknown ? 'resistor' : `${formatQuantity(part.ohms, 'Ω')} resistor`;
}

/** A circuit whose points are as high as their voltages. */
export function Heights({ view, isSmall = false }: { view: HeightsView; isSmall?: boolean }) {
  const solved = useMemo(() => solve(view), [view]);
  const { supply, chain, beside, hidden } = view;
  const isLevelHidden = hidden?.includes('levels') ?? false;
  const goal = isLevelHidden
    ? Array.from({ length: chain.length + 1 }, (_, i) => supply * (1 - i / chain.length))
    : solved.levels;
  const levels = useGliding(goal);
  const y = (level: number) => BOTTOM - (level / supply) * (BOTTOM - TOP);

  const width = chain.length === 1 ? 210 : chain.length > 2 || beside ? 124 : 150;
  const gap = chain.length > 2 || beside ? 90 : 116;
  const column = (index: number) => FIRST + index * (width + gap);
  const total = column(chain.length + (beside ? 1 : 0)) + 10;
  const level = (index: number) => y(levels[index] ?? 0);
  const middle = level(1);
  const joint = column(1) - 28;

  const slope = (index: number): [Spot, Spot] => [
    [column(index), level(index)],
    [column(index) + width, level(index + 1)],
  ];
  const besideStart = column(chain.length);
  const besideSlope: [Spot, Spot] =
    beside?.which === 'lower'
      ? [
          [besideStart, middle],
          [besideStart + width, BOTTOM],
        ]
      : [
          [besideStart, TOP],
          [besideStart + width, middle],
        ];

  const [firstAmps = 0] = solved.amps;
  const lastAmps = solved.amps.at(-1) ?? 0;
  const streams: Stream[] = [
    ...chain.map((_, i) => {
      const [from, to] = slope(i);
      const next: Spot = [i === chain.length - 1 ? to[0] + 8 : column(i + 1) - 28, to[1]];
      return {
        path: [...(i > 0 ? [[column(i) - 28, from[1]] as Spot] : []), from, to, next],
        amps: solved.amps[i] ?? 0,
      };
    }),
    {
      path: [
        [BATTERY, BOTTOM],
        [BATTERY, TOP],
        [FIRST, TOP],
      ],
      amps: firstAmps + (beside?.which === 'upper' ? solved.besideAmps : 0),
    },
    {
      path: [
        [column(chain.length - 1) + width + 8, BOTTOM],
        [BATTERY, BOTTOM],
      ],
      amps: lastAmps + (beside?.which === 'lower' ? solved.besideAmps : 0),
    },
    ...(beside
      ? [
          {
            path:
              beside.which === 'lower'
                ? ([[joint, middle], ...besideSlope, [column(1) + width + 8, BOTTOM]] as Spot[])
                : ([[FIRST, TOP], ...besideSlope, [joint, middle]] as Spot[]),
            amps: solved.besideAmps,
          },
        ]
      : []),
  ];
  const dots = useRef<SVGGElement>(null);
  useFlow(dots, streams);

  const settled = isSettled(solved);
  const isGuess = view.supposed !== undefined && !settled;
  // Neither a wrong guess nor a number that is still moving is worth copying.
  const isCopyable =
    !isSmall && view.supposed === undefined && levels.every((value, i) => value === goal[i]);
  const color = (at: number) =>
    `color-mix(in oklab, var(--voltage-positive) ${Math.round((100 * at) / supply)}%, var(--voltage-zero))`;
  const levelAt = (spotY: number) => ((BOTTOM - spotY) / (BOTTOM - TOP)) * supply;
  const wire = (from: Spot, to: Spot, key: string) => (
    <line
      key={key}
      className="figure-wire"
      x1={from[0]}
      y1={from[1]}
      x2={to[0]}
      y2={to[1]}
      style={{ stroke: color(levelAt(from[1])) }}
    />
  );
  const partOn = (
    part: FigurePart,
    [from, to]: [Spot, Spot],
    current: number,
    key: string,
  ): ReactNode => (
    <PartOnSlope
      key={key}
      part={part}
      from={from}
      to={to}
      colors={[color(levelAt(from[1])), color(levelAt(to[1]))]}
      gradient={`${isSmall ? 'small' : 'large'}-${key}`}
      isCopyable={isCopyable}
      canCopyParts={!isSmall}
      volts={isLevelHidden ? '?' : volts(levelAt(from[1]) - levelAt(to[1]))}
      amps={hidden?.includes('amps') ? '?' : amps(current)}
      unit={isSmall ? 48 : 32}
      light={part.kind === 'led' && !hidden ? Math.min(1, current / 0.02) : 0}
    />
  );
  const lines = supply <= 15 ? Array.from({ length: supply + 1 }, (_, i) => i) : [];

  return (
    <svg
      className="figure"
      viewBox={isSmall ? `50 40 ${total - 80} ${BOTTOM - 20}` : `0 0 ${total} ${HEIGHT}`}
      role="img"
      aria-label={describe(view)}
      aria-hidden={isSmall || undefined}
      data-small={isSmall || undefined}
    >
      {!isLevelHidden &&
        lines.map((line) => (
          <line
            key={line}
            className="figure-volt"
            x1={BATTERY + 40}
            x2={total - 10}
            y1={y(line)}
            y2={y(line)}
          />
        ))}
      {wire([BATTERY, TOP], [beside?.which === 'upper' ? besideStart : FIRST, TOP], 'top')}
      <line
        className="figure-wire"
        x1={BATTERY}
        x2={BATTERY}
        y1={TOP}
        y2={BOTTOM}
        style={{ stroke: color(supply / 2) }}
      />
      {chain.slice(1).map((_, i) => {
        const at = level(i + 1);
        return wire([column(i) + width, at], [column(i + 1), at], `flat ${column(i)}`);
      })}
      {beside &&
        (beside.which === 'lower'
          ? wire([column(1), middle], [besideStart, middle], 'to beside')
          : wire([column(1), middle], [besideStart + width, middle], 'to beside'))}
      {wire(
        [BATTERY, BOTTOM],
        [
          beside?.which === 'lower' ? besideStart + width : column(chain.length - 1) + width,
          BOTTOM,
        ],
        'bottom',
      )}
      {chain.map((part, i) => partOn(part, slope(i), solved.amps[i] ?? 0, `${i}`))}
      {beside && partOn(beside.part, besideSlope, solved.besideAmps, 'beside')}

      <g className="figure-dots" ref={dots} />

      <g transform={`translate(${BATTERY} ${(TOP + BOTTOM) / 2}) rotate(90)`}>
        <PartPicture
          subject={{ type: 'battery', params: { voltage: supply } }}
          unit={isSmall ? 50 : 36}
        />
      </g>
      <text className="figure-level" x={BATTERY} y={TOP - 16} textAnchor="middle">
        {view.supplyName && <NameSpan name={view.supplyName} />}
        {view.supplyName && ' = '}
        <FigureValue text={`${supply}\u202fV`} isCopyable={!isSmall} />
      </text>
      <text className="figure-level" x={BATTERY} y={BOTTOM + 30} textAnchor="middle">
        0{'\u202f'}V
      </text>

      {(chain.length > 2 ? chain.slice(1) : beside || chain.length === 2 ? [chain[1]] : []).map(
        (_, i) => {
          const at = level(i + 1);
          const x = column(i + 1) - 28;
          return (
            <g key={x}>
              <circle className="figure-joint" cx={x} cy={at} r={7} />
              <text
                className="figure-level"
                x={x}
                y={at - 16}
                textAnchor="middle"
                data-guess={isGuess || undefined}
              >
                {view.middleName && <NameSpan name={view.middleName} />}
                {view.middleName && ' = '}
                <FigureValue
                  text={isLevelHidden ? '?' : volts(levels[i + 1] ?? 0)}
                  isCopyable={isCopyable}
                />
              </text>
            </g>
          );
        },
      )}
      {isGuess && <Imbalance x={joint} y={middle} {...solved} />}
    </svg>
  );
}

/** Says that more current comes to a point than leaves it, or less, and where that moves it. */
function Imbalance({
  x,
  y,
  arriving,
  leaving,
}: {
  x: number;
  y: number;
  arriving: number;
  leaving: number;
}) {
  const rises = arriving > leaving;
  const way = rises ? -1 : 1;
  return (
    <g className="figure-imbalance">
      <path d={`M${x} ${y + way * 12}v${way * 34}m-8 ${way * -10}l8 ${way * 10}l8 ${way * -10}`} />
      <text x={x} y={y + (rises ? 32 : 68)} textAnchor="middle">
        {amps(arriving)} in
      </text>
      <text x={x} y={y + (rises ? 51 : 87)} textAnchor="middle">
        {amps(leaving)} out
      </text>
    </g>
  );
}

interface PartOnSlopeProps {
  part: FigurePart;
  from: Spot;
  to: Spot;
  colors: [string, string];
  gradient: string;
  volts: string;
  amps: string;
  /** Size of the part. */
  unit: number;
  /** Voltages and currents. */
  isCopyable: boolean;
  /** Values such as '3 kΩ', which stay true beside a wrong guess. */
  canCopyParts: boolean;
  /** Brightness of an LED. */
  light: number;
}

function PartOnSlope({
  part,
  from,
  to,
  colors,
  gradient,
  volts,
  amps,
  unit,
  isCopyable,
  canCopyParts,
  light,
}: PartOnSlopeProps) {
  const [x1, y1] = from;
  const [x2, y2] = to;
  const x = (x1 + x2) / 2;
  const y = (y1 + y2) / 2;
  const angle = (Math.atan2(y2 - y1, x2 - x1) * 180) / Math.PI;
  const value =
    part.kind === 'led'
      ? 'LED'
      : part.kind === 'sensor'
        ? 'sensor'
        : part.unknown
          ? '? Ω'
          : formatQuantity(part.ohms, 'Ω');
  // The label stands under the slope, clear of the part and of the wire at the end.
  const labelX = x - 32;
  const labelY = Math.min(y + 40, y2 - 32);
  const measureX = x2 + 16;
  const tall = y2 - y1;
  return (
    <g data-part={part.name}>
      <linearGradient
        id={gradient}
        gradientUnits="userSpaceOnUse"
        x1={x1}
        y1={y1}
        x2={x2}
        y2={y2 + 0.01}
      >
        <stop offset="0" style={{ stopColor: colors[0] }} />
        <stop offset="1" style={{ stopColor: colors[1] }} />
      </linearGradient>
      <line
        className="figure-wire"
        x1={x1}
        y1={y1}
        x2={x2}
        y2={y2 + 0.01}
        stroke={`url(#${gradient})`}
      />
      <g transform={`translate(${x} ${y}) rotate(${angle})`}>
        {light > 0 && part.kind === 'led' && (
          <circle
            className="figure-light"
            data-color={part.color}
            r={24 + 16 * light}
            opacity={0.25 + 0.5 * light}
          />
        )}
        <PartPicture subject={subjectOf(part)} unit={unit} />
      </g>
      <text className="figure-part" x={labelX} y={labelY} textAnchor="end">
        {part.name && <NameSpan name={part.name} />}
        {part.name && part.kind === 'resistor' && ' = '}
        {(!part.name || part.kind === 'resistor') && (
          <FigureValue text={value} isCopyable={canCopyParts && part.kind === 'resistor'} />
        )}
      </text>
      <text className="figure-amps" x={labelX} y={labelY + 20} textAnchor="end">
        <FigureValue text={amps} isCopyable={isCopyable} />
      </text>
      {tall > 12 && (
        <path
          className="figure-measure"
          d={`M${measureX - 5} ${y1}h10M${measureX} ${y1}V${y2 - 5}M${measureX - 5} ${y2 - 5}h10`}
        />
      )}
      <text className="figure-volts" x={measureX + 9} y={y + 6}>
        <FigureValue text={volts} isCopyable={isCopyable} />
      </text>
    </g>
  );
}

/** What is still asked for stands there as '?'. */
function FigureValue({ text, isCopyable }: { text: string; isCopyable: boolean }) {
  return isCopyable && !text.includes('?') ? <CopyValueInFigure text={text} /> : text;
}

function NameSpan({ name }: { name: string }) {
  const [letter, index] = name.split('_');
  return (
    <>
      <tspan fontStyle="italic">{letter}</tspan>
      {index && (
        <>
          <tspan dy="5" fontSize="0.75em">
            {index}
          </tspan>
          <tspan dy="-5">{'\u200b'}</tspan>
        </>
      )}
    </>
  );
}
