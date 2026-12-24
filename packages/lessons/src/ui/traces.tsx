import { formatQuantity } from '@livebench/ui';
import { useEffect, useMemo, useRef } from 'react';
import type { TraceMark, TracesView } from '../types.ts';
import { FigureValue } from './copy-value.tsx';
import { type Frame, Grid, pathOf, xIn, yIn } from './plot.tsx';

const SWEEP_SECONDS = 7;

/** Voltages over time. The points on the left move up and down as the voltages do. */
export function Traces({ view, isSmall = false }: { view: TracesView; isSmall?: boolean }) {
  const { traces, span, division, range, step, unit, marks = [] } = view;
  const frame: Frame = useMemo(
    () => ({ left: 132, right: 740, top: 48, bottom: 440, span, range }),
    [span, range],
  );
  const pens = useRef<SVGGElement>(null);
  useEffect(() => {
    if (isSmall || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const start = performance.now();
    let frameId = requestAnimationFrame(function draw(now) {
      const seconds = (((now - start) / 1000 / SWEEP_SECONDS) % 1) * span;
      const x = xIn(frame, seconds);
      traces.forEach(({ at }, i) => {
        const y = yIn(frame, at(seconds));
        const pen = pens.current?.children[i];
        const [link, bead, tip] = pen?.children ?? [];
        link?.setAttribute('d', `M${BEAD} ${y}H${x}`);
        bead?.setAttribute('cy', `${y}`);
        tip?.setAttribute('cy', `${y}`);
        tip?.setAttribute('cx', `${x}`);
      });
      frameId = requestAnimationFrame(draw);
    });
    return () => cancelAnimationFrame(frameId);
  }, [frame, traces, span, isSmall]);

  const label = (value: number) => `${`${value}`.replace('-', '\u2212')}\u202f${unit}`;
  const names = traces.filter(({ name }) => name);
  return (
    <svg
      className="figure"
      viewBox={isSmall ? '132 48 608 392' : '0 0 800 490'}
      role="img"
      aria-label={describe(view)}
      aria-hidden={isSmall || undefined}
      data-small={isSmall || undefined}
    >
      <Grid
        frame={frame}
        division={division}
        step={step}
        labelOf={label}
        timeLabelOf={(seconds) => formatQuantity(seconds, 's')}
      />
      {marks.map((mark) => mark.kind === 'level' && <Mark key={mark.label} {...{ mark, frame }} />)}
      {traces.map(({ channel, at }) => (
        <path key={channel} className="figure-trace" data-channel={channel} d={pathOf(frame, at)} />
      ))}
      {marks.map((mark) => mark.kind !== 'level' && <Mark key={mark.label} {...{ mark, frame }} />)}
      {!isSmall && (
        <g ref={pens}>
          {traces.map(({ channel, at }) => (
            <g key={channel} className="figure-pen" data-channel={channel}>
              <path d={`M${BEAD} ${yIn(frame, at(0))}H${frame.left}`} />
              <circle cx={BEAD} cy={yIn(frame, at(0))} r={9} />
              <circle cx={frame.left} cy={yIn(frame, at(0))} r={5} />
            </g>
          ))}
        </g>
      )}
      {names.map(({ name, channel }, i) => (
        <text
          key={channel}
          className="figure-part"
          data-channel={channel}
          x={frame.left + 8 + (i * (frame.right - frame.left)) / names.length}
          y={frame.top - 18}
        >
          {name}
        </text>
      ))}
    </svg>
  );
}

const BEAD = 112;

function describe({ traces, marks = [], unit }: TracesView): string {
  const names = traces.map(({ name }) => name ?? 'one line').join(', ');
  const measured = marks.length ? ` Marked: ${marks.map(({ label }) => label).join(', ')}.` : '';
  return `${unit === 'V' ? 'Voltage' : 'Current'} over time: ${names}.${measured}`;
}

function Mark({ mark, frame }: { mark: TraceMark; frame: Frame }) {
  const value = <FigureValue text={mark.label.replace(' ', '\u202f')} isCopyable />;
  if (mark.kind === 'level') {
    const y = yIn(frame, mark.at);
    return (
      <g>
        <line className="figure-level-line" x1={frame.left} x2={frame.right} y1={y} y2={y} />
        <text className="figure-level" x={frame.right + 8} y={y + 6}>
          {value}
        </text>
      </g>
    );
  }
  if (mark.kind === 'time') {
    const [from, to] = [xIn(frame, mark.from), xIn(frame, mark.to)];
    const y = yIn(frame, mark.at);
    return (
      <g>
        <path className="figure-measure" d={`M${from} ${y - 24}v14m0 -7H${to}m0 -7v14`} />
        <text className="figure-level" x={(from + to) / 2} y={y - 26} textAnchor="middle">
          {value}
        </text>
      </g>
    );
  }
  const x = xIn(frame, mark.at);
  const [from, to] = [yIn(frame, mark.from), yIn(frame, mark.to)];
  return (
    <g>
      <path className="figure-measure" d={`M${x - 7} ${from}h14m-7 0V${to}m-7 0h14`} />
      <text className="figure-level" x={x} y={to < from ? to - 10 : to + 24} textAnchor="middle">
        {value}
      </text>
    </g>
  );
}
