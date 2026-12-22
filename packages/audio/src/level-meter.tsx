import { useBench } from '@livebench/module';
import { type AudioLevels, SILENT_DB } from '@livebench/protocol';
import { useObservable } from '@livebench/ui';
import { useEffect, useRef } from 'react';
import { Ballistics, SILENCE, type StereoLevel } from './ballistics.ts';
import { fitCanvas } from './canvas.ts';
import { formatDecibels, scalePosition } from './decibels.ts';

interface LevelMeterProps {
  label: string;
  /** Must keep its identity between renders. */
  read(levels: AudioLevels): StereoLevel;
  /** From here on the bar turns yellow, and red. In dB. */
  hot: number;
  clip: number;
}

/** As fractions of the meter's height, so that it scales with the part it belongs to. */
const BAR_HEIGHT = 0.43;
const SEGMENT = 0.24;
const SEGMENT_GAP = 0.07;
const MARKS = [-60, -48, -36, -24, -12, 0];

/**
 * A stereo LED ladder like LivePatch's. The lit bar is the average level, which is close to how
 * loud it sounds. The single segment ahead of it is the highest recent peak.
 */
export function LevelMeter({ label, read, hot, clip }: LevelMeterProps) {
  const { audio, theme } = useBench();
  const canvas = useRef<HTMLCanvasElement>(null);
  const spoken = useRef<HTMLMeterElement>(null);
  const currentTheme = useObservable(theme);

  useEffect(() => {
    const element = canvas.current;
    if (!element) return;
    const context = element.getContext('2d');
    if (!context) return;
    const colours = meterColours(element);
    const bars = [new Ballistics(), new Ballistics()] as const;
    let level = SILENCE;
    let drawnAt = performance.now();
    let describedAt = 0;
    let animation = 0;

    const draw = (now: number) => {
      const seconds = Math.min(0.1, (now - drawnAt) / 1000);
      drawnAt = now;
      bars.forEach((bar, side) => {
        bar.update(level.rms[side] ?? 0, level.peak[side] ?? 0, seconds);
      });
      paint(context, element, bars, colours, hot, clip);
      if (now - describedAt > 500) {
        describedAt = now;
        const peak = Math.max(bars[0].peak, bars[1].peak);
        if (spoken.current) {
          spoken.current.value = Math.max(SILENT_DB, peak);
          spoken.current.setAttribute('aria-valuetext', formatDecibels(peak));
        }
      }
      const atRest = level === SILENCE && bars.every((bar) => bar.isAtRest);
      animation = atRest ? 0 : requestAnimationFrame(draw);
    };
    const wake = () => {
      const levels = audio.levels.get();
      level = levels ? read(levels) : SILENCE;
      if (level.peak[0] === 0 && level.peak[1] === 0) level = SILENCE;
      if (animation === 0) {
        drawnAt = performance.now();
        animation = requestAnimationFrame(draw);
      }
    };
    const stop = audio.levels.subscribe(wake);
    const resize = new ResizeObserver(wake);
    resize.observe(element);
    return () => {
      stop();
      resize.disconnect();
      cancelAnimationFrame(animation);
    };
  }, [audio, read, hot, clip, currentTheme]);

  return (
    <div className="audio-meter">
      <canvas ref={canvas} aria-hidden />
      <meter
        ref={spoken}
        className="audio-spoken"
        aria-label={label}
        min={SILENT_DB}
        max={0}
        value={SILENT_DB}
      />
      <div className="audio-scale" aria-hidden>
        {MARKS.map((mark) => (
          <span key={mark} style={{ left: `${scalePosition(mark) * 100}%` }}>
            {Math.abs(mark)}
          </span>
        ))}
      </div>
    </div>
  );
}

interface MeterColours {
  off: string;
  good: string;
  hot: string;
  clip: string;
}

function meterColours(element: Element): MeterColours {
  const style = getComputedStyle(element);
  const token = (name: string) => style.getPropertyValue(name).trim();
  return {
    off: token('--line'),
    good: token('--level-good'),
    hot: token('--level-hot'),
    clip: token('--level-clip'),
  };
}

function paint(
  context: CanvasRenderingContext2D,
  element: HTMLCanvasElement,
  bars: readonly Ballistics[],
  colours: MeterColours,
  hot: number,
  clip: number,
): void {
  const { clientWidth: width, clientHeight: height } = element;
  fitCanvas(context, element);

  const gap = height * SEGMENT_GAP;
  const count = Math.max(1, Math.floor((width + gap) / (height * SEGMENT + gap)));
  const pitch = (width + gap) / count;
  const barHeight = height * BAR_HEIGHT;
  bars.forEach((bar, row) => {
    const y = row * (height - barHeight);
    const lit = scalePosition(bar.bar) * count;
    const peak = bar.peak > SILENT_DB ? Math.ceil(scalePosition(bar.peak) * count) - 1 : -1;
    for (let index = 0; index < count; index++) {
      const decibels = SILENT_DB * (1 - (index + 1) / count);
      const x = index * pitch;
      context.globalAlpha = 1;
      context.fillStyle = colours.off;
      context.fillRect(x, y, pitch - gap, barHeight);
      // The segment that holds the level fades, so the bar moves smoothly.
      const brightness = index === peak ? 1 : Math.min(1, Math.max(0, lit - index));
      if (brightness === 0) continue;
      context.globalAlpha = brightness;
      context.fillStyle =
        decibels >= clip ? colours.clip : decibels >= hot ? colours.hot : colours.good;
      context.fillRect(x, y, pitch - gap, barHeight);
    }
  });
  context.globalAlpha = 1;
}
