import type { ReactNode } from 'react';

/** Where a diagram lies in its picture, and what its edges stand for. */
export interface Frame {
  left: number;
  right: number;
  top: number;
  bottom: number;
  span: number;
  range: [low: number, high: number];
}

export const xIn = ({ left, right, span }: Frame, seconds: number): number =>
  left + (seconds / span) * (right - left);
export const yIn = ({ top, bottom, range: [low, high] }: Frame, value: number): number =>
  bottom - ((value - low) / (high - low)) * (bottom - top);

/** The line that a height draws over time. */
export function pathOf(frame: Frame, at: (seconds: number) => number): string {
  const count = 600;
  const points = Array.from({ length: count + 1 }, (_, i) => {
    const seconds = (i / count) * frame.span;
    return `${xIn(frame, seconds).toFixed(1)} ${yIn(frame, at(seconds)).toFixed(1)}`;
  });
  return `M${points.join('L')}`;
}

/** Numbers from low to high, without the dust of adding fractions. */
export const ticks = (low: number, high: number, step: number): number[] =>
  Array.from({ length: Math.round((high - low) / step) + 1 }, (_, i) =>
    Number((low + i * step).toFixed(9)),
  );

interface GridProps {
  frame: Frame;
  /** Of time and of height. */
  division: number;
  step: number;
  labelOf(value: number): string;
  timeLabelOf(seconds: number): string;
  children?: ReactNode;
}

export function Grid({ frame, division, step, labelOf, timeLabelOf, children }: GridProps) {
  const { left, right, top, bottom, span, range } = frame;
  const heights = ticks(...range, step);
  const times = ticks(0, span, division);
  const everyTime = times.length > 7 ? 2 : 1;
  return (
    <g>
      {heights.map((value) => (
        <g key={value}>
          <line
            className={value === 0 ? 'figure-zero' : 'figure-volt'}
            x1={left}
            x2={right}
            y1={yIn(frame, value)}
            y2={yIn(frame, value)}
          />
          <text className="figure-axis" x={left - 40} y={yIn(frame, value) + 5} textAnchor="end">
            {labelOf(value)}
          </text>
        </g>
      ))}
      {times.map((seconds, i) => (
        <g key={seconds}>
          <line
            className="figure-volt"
            x1={xIn(frame, seconds)}
            x2={xIn(frame, seconds)}
            y1={top}
            y2={bottom}
          />
          {i % everyTime === 0 && (
            <text
              className="figure-axis"
              x={xIn(frame, seconds)}
              y={bottom + 24}
              textAnchor="middle"
            >
              {timeLabelOf(seconds)}
            </text>
          )}
        </g>
      ))}
      {children}
    </g>
  );
}
