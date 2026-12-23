import { readWave, WAVE_POINTS, writeWave } from '@livebench/catalog';
import { useBench } from '@livebench/module';
import { formatQuantity, Tooltip } from '@livebench/ui';
import { type PointerEvent, useEffect, useRef } from 'react';
import { cycleOf, STARTS, smoothed, startFrom, strokeOn } from './drawing.ts';
import { CHANNELS, type ChannelKey, channelIndex } from './params.ts';
import { readTable } from './table.ts';
import type { Scope } from './use-scope.ts';

/** Size of the pad in pixels of the display. A point of the waveform is five wide. */
const WIDTH = WAVE_POINTS * 5;
const HEIGHT = 320;
/** Room above the highest and below the lowest point. */
const EDGE = 12;
const toY = (value: number) => HEIGHT / 2 - value * (HEIGHT / 2 - EDGE);
const fromY = (y: number) => (HEIGHT / 2 - y) / (HEIGHT / 2 - EDGE);

/** Over the traces: one cycle of the generator's Arb waveform, to draw with the pointer. */
export function DrawingPad({ scope, onClose }: { scope: Scope; onClose(): void }) {
  const { params, screen, change, turn } = scope;
  const { notify, readTextFile } = useBench();
  const points = readWave(params.generatorWave);
  const pad = useRef<SVGSVGElement>(null);
  const last = useRef<{ x: number; y: number } | null>(null);

  // The bench listens closer to the pad than React does, and would drag the instrument along.
  useEffect(() => {
    const element = pad.current;
    const claim = (event: Event) => event.preventDefault();
    element?.addEventListener('pointerdown', claim);
    return () => element?.removeEventListener('pointerdown', claim);
  }, []);

  const place = (event: PointerEvent<SVGSVGElement>) => {
    const box = event.currentTarget.getBoundingClientRect();
    const x = ((event.clientX - box.left) / box.width) * WAVE_POINTS;
    const y = ((event.clientY - box.top) / box.height) * HEIGHT;
    return { x, y: fromY(y) };
  };
  const drawTo = (event: PointerEvent<SVGSVGElement>) => {
    if (!last.current) return;
    const [from, to] = [last.current, place(event)];
    last.current = to;
    turn('Draw waveform', (current) => ({
      generatorWave: writeWave(strokeOn(readWave(current.generatorWave), from, to)),
    }));
  };
  const copy = (channel: ChannelKey) => {
    const name = channel.toUpperCase();
    const cycle = cycleOf(screen, channelIndex(channel));
    if ('problem' in cycle) {
      notify({ tone: 'info', title: `No waveform to copy from ${name}`, detail: cycle.problem });
      return;
    }
    const { frequency, height } = cycle;
    change(`Copy waveform from ${name}`, {
      generatorWave: writeWave(cycle.points),
      generatorFrequency: Number(frequency.toPrecision(5)),
      generatorAmplitude: Number(Math.min(7, Math.max(0.01, height)).toPrecision(3)),
    });
  };

  const load = async () => {
    const maxFrequency = scope.limits.generator?.maxFrequency ?? 0;
    try {
      const file = await readTextFile({
        title: 'Load waveform',
        fileType: 'Tables',
        extensions: ['csv', 'txt', 'tsv'],
      });
      if (!file) return;
      const cycle = readTable(file.text);
      if ('problem' in cycle) {
        notify({ tone: 'info', title: `No waveform in ${file.name}`, detail: cycle.problem });
        return;
      }
      change(`Load waveform from ${file.name}`, {
        generatorWave: writeWave(cycle.points),
        ...(cycle.duration && {
          generatorFrequency: Number(
            Math.min(maxFrequency, Math.max(0.1, 1 / cycle.duration)).toPrecision(5),
          ),
        }),
      });
    } catch (error) {
      const detail = error instanceof Error ? error.message : String(error);
      notify({ tone: 'problem', title: 'The waveform was not loaded', detail });
    }
  };

  const line = points.map((value, i) => `${(i * WIDTH) / WAVE_POINTS} ${toY(value)}`);
  // The next cycle follows at once, so a jump from the end to the start is part of the sound.
  line.push(`${WIDTH} ${toY(points[0] ?? 0)}`);
  return (
    <section className="lb-drawing" aria-label="Draw a waveform">
      <header>
        <span>
          One cycle, {formatQuantity(1 / params.generatorFrequency, 's')} long. Draw on it with the
          mouse.
        </span>
        <button type="button" onClick={onClose}>
          Done
        </button>
      </header>
      <svg
        ref={pad}
        viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
        preserveAspectRatio="none"
        aria-hidden="true"
        onPointerDown={(event) => {
          if (event.button !== 0) return;
          event.currentTarget.setPointerCapture(event.pointerId);
          last.current = place(event);
          drawTo(event);
        }}
        onPointerMove={drawTo}
        onPointerUp={() => {
          last.current = null;
        }}
        onPointerCancel={() => {
          last.current = null;
        }}
      >
        <path
          className="grid"
          d={`M0 ${toY(1)}H${WIDTH}M0 ${toY(0.5)}H${WIDTH}M0 ${toY(-0.5)}H${WIDTH}M0 ${toY(-1)}H${WIDTH}M${WIDTH / 4} 0V${HEIGHT}M${WIDTH / 2} 0V${HEIGHT}M${(3 * WIDTH) / 4} 0V${HEIGHT}`}
        />
        <path className="axis" d={`M0 ${HEIGHT / 2}H${WIDTH}`} />
        <path className="area" d={`M0 ${HEIGHT / 2}L${line.join('L')}V${HEIGHT / 2}Z`} />
        <path className="wave" d={`M${line.join('L')}`} />
      </svg>
      <footer>
        {STARTS.map(({ name, help, shape }) => (
          <Tooltip key={name} title={name} description={help} side="top">
            <button
              type="button"
              onClick={() =>
                change(`Start from ${name}`, { generatorWave: writeWave(startFrom(shape)) })
              }
            >
              {name}
            </button>
          </Tooltip>
        ))}
        <Tooltip
          title="Smooth"
          description="Rounds off corners, which takes away the highest overtones."
          side="top"
        >
          <button
            type="button"
            onClick={() =>
              change('Smooth waveform', { generatorWave: writeWave(smoothed(points)) })
            }
          >
            Smooth
          </button>
        </Tooltip>
        {CHANNELS.map((channel) => (
          <Tooltip
            key={channel}
            title={`Copy from ${channel.toUpperCase()}`}
            description="Takes one cycle of the trace, with its frequency and height, so that the generator plays what the scope sees."
            side="top"
          >
            <button type="button" onClick={() => copy(channel)}>
              Copy {channel.toUpperCase()}
            </button>
          </Tooltip>
        ))}
        <Tooltip
          title="Load file"
          description="Reads a table with one voltage per line, or a time and a voltage. The whole file becomes one cycle."
          side="top"
        >
          <button type="button" onClick={load}>
            Load file
          </button>
        </Tooltip>
      </footer>
    </section>
  );
}
