import { formatQuantity } from '@livebench/ui';
import type { PartialsView } from '../types.ts';
import { FigureValue } from './copy-value.tsx';
import { useGliding } from './gliding.ts';
import { type Frame, Grid, pathOf } from './plot.tsx';

const PERIODS = 3;
const BARS = { left: 132, right: 740, top: 330, bottom: 470 };
const MOST = 5;
const CHANNELS = [1, 2, 3, 4] as const;

/** One of the waves: the second one is turned so that it flattens one side only. */
const waveOf = (peak: number, times: number, hz: number) => (seconds: number) => {
  const turn = 2 * Math.PI * hz * times * seconds;
  return peak * (times === 2 ? Math.cos(turn) : Math.sin(turn));
};

/** A wave above, and below it how high each of the pure waves is that it consists of. */
export function Partials({ view, isSmall = false }: { view: PartialsView; isSmall?: boolean }) {
  const { hz, isWhole } = view;
  const peaks = useGliding(Array.from({ length: MOST }, (_, i) => view.peaks[i] ?? 0));
  const [tone = 1] = view.peaks;
  const most = Math.ceil(tone * 1.2);
  const step = most > 4 ? 2 : 1;
  const top = Math.ceil(most / step) * step;
  const frame: Frame = {
    left: BARS.left,
    right: BARS.right,
    top: 24,
    bottom: isWhole ? 420 : 262,
    span: PERIODS / hz,
    range: [-top, top],
  };
  const waves = peaks.map((peak, i) => waveOf(peak, i + 1, hz));
  const width = (BARS.right - BARS.left) / MOST;
  return (
    <svg
      className="figure"
      viewBox={isSmall ? '132 24 608 446' : '0 0 800 530'}
      role="img"
      aria-label={describe(view)}
      aria-hidden={isSmall || undefined}
      data-small={isSmall || undefined}
    >
      <Grid
        frame={frame}
        division={1 / hz}
        step={step}
        labelOf={(value) => `${`${value}`.replace('-', '\u2212')}\u202fV`}
        timeLabelOf={(seconds) => formatQuantity(seconds, 's')}
      />
      {!isWhole &&
        peaks.filter((peak) => peak > 0).length > 1 &&
        waves.map(
          (at, i) =>
            (peaks[i] ?? 0) > 0 && (
              <path
                key={i}
                className="figure-trace"
                data-channel={CHANNELS[i % 4]}
                data-thin
                d={pathOf(frame, at)}
              />
            ),
        )}
      <path
        className="figure-trace"
        data-sum
        d={pathOf(frame, (seconds) => waves.reduce((sum, at) => sum + at(seconds), 0))}
      />
      {!isWhole && (
        <g>
          <line
            className="figure-axis-line"
            x1={BARS.left}
            x2={BARS.right}
            y1={BARS.bottom}
            y2={BARS.bottom}
          />
          {peaks.map((peak, i) => {
            const x = BARS.left + (i + 0.5) * width;
            const height = (peak / most) * (BARS.bottom - BARS.top);
            const goal = view.peaks[i] ?? 0;
            return (
              <g key={i}>
                <rect
                  className="figure-bar"
                  data-channel={CHANNELS[i % 4]}
                  x={x - 22}
                  width={44}
                  y={BARS.bottom - height}
                  height={height}
                />
                {goal > 0 && (
                  <text
                    className="figure-level"
                    x={x}
                    y={BARS.bottom - height - 8}
                    textAnchor="middle"
                  >
                    <FigureValue text={peakLabel(goal)} isCopyable={!isSmall} />
                  </text>
                )}
                <text className="figure-axis" x={x} y={BARS.bottom + 24} textAnchor="middle">
                  {formatQuantity(hz * (i + 1), 'Hz')}
                </text>
              </g>
            );
          })}
        </g>
      )}
    </svg>
  );
}

const peakLabel = (volts: number) =>
  volts >= 0.1 ? `${Number(volts.toFixed(2))}\u202fV` : formatQuantity(volts, 'V', 2);

function describe({ hz, peaks, isWhole }: PartialsView): string {
  if (isWhole)
    return `A wave that repeats ${hz} times in a second, with flattened tops and bottoms.`;
  const parts = peaks.flatMap((peak, i) =>
    peak > 0 ? [`${formatQuantity(peak, 'V', 2)} at ${formatQuantity(hz * (i + 1), 'Hz')}`] : [],
  );
  return `A wave and the pure waves in it: ${parts.join(', ')}.`;
}
