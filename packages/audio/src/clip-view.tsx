import { useBench } from '@livebench/module';
import type { AudioClip } from '@livebench/protocol';
import { useObservable } from '@livebench/ui';
import { useEffect, useRef, useState } from 'react';
import { fitCanvas } from './canvas.ts';
import { usePlayhead } from './playhead.ts';

const COLUMNS = 600;

interface ClipViewProps {
  partId: string;
  path: string;
  repeat: boolean;
}

/** The recording of an audio file player, with the point that the circuit hears now. */
export function ClipView({ partId, path, repeat }: ClipViewProps) {
  const clip = useClip(path);
  if (!path) return <p className="audio-note">Choose a recording to send it into the circuit.</p>;
  if (clip?.state === 'ready') return <Waveform partId={partId} clip={clip} repeat={repeat} />;
  if (clip?.state === 'failed') {
    return (
      <p className="audio-note" data-tone="danger" role="alert">
        {clip.message}
      </p>
    );
  }
  return <p className="audio-note">Reading the file…</p>;
}

export function useClip(path: string): AudioClip | null {
  const { core } = useBench();
  const status = useObservable(core.status);
  const [clip, setClip] = useState<AudioClip | null>(null);
  useEffect(() => {
    setClip(null);
    if (!path || status !== 'ready') return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let isCurrent = true;
    const ask = async () => {
      const answer = await core.request('audio.clip', { path, columns: COLUMNS }).catch(() => null);
      if (!isCurrent) return;
      setClip(answer);
      if (answer?.state === 'loading') timer = setTimeout(ask, 150);
    };
    ask();
    return () => {
      isCurrent = false;
      clearTimeout(timer);
    };
  }, [core, path, status]);
  return clip;
}

interface WaveformProps {
  partId: string;
  clip: AudioClip & { state: 'ready' };
  repeat: boolean;
}

function Waveform({ partId, clip, repeat }: WaveformProps) {
  const { theme } = useBench();
  const canvas = useRef<HTMLCanvasElement>(null);
  const time = useRef<HTMLSpanElement>(null);
  const currentTheme = useObservable(theme);
  const { seconds } = clip.info;
  const playhead = usePlayhead(partId, seconds, repeat);

  useEffect(() => {
    const element = canvas.current;
    const context = element?.getContext('2d');
    if (!element || !context) return;
    const style = getComputedStyle(element);
    const colour = (token: string) => style.getPropertyValue(token).trim();
    const [played, ahead, head] = ['--level-good', '--line-strong', '--ink'].map(colour);
    let drawn = '';
    let animation = 0;

    const draw = () => {
      animation = requestAnimationFrame(draw);
      const position = playhead();
      const { clientWidth: width, clientHeight: height } = element;
      const x = Math.round((position / seconds) * width);
      const key = `${x} ${width} ${height} ${devicePixelRatio}`;
      if (time.current) time.current.textContent = `${clock(position)} / ${clock(seconds)}`;
      if (key === drawn) return;
      drawn = key;
      fitCanvas(context, element);
      const middle = height / 2;
      const scale = (middle - 1) / Math.max(clip.info.peak, 1e-3);
      for (let column = 0; column < width; column++) {
        const [low, high] = clip.overview[Math.floor((column / width) * clip.overview.length)] ?? [
          0, 0,
        ];
        context.fillStyle = (column < x ? played : ahead) ?? '';
        const top = middle - high * scale;
        context.fillRect(column, top, 1, Math.max(1, (high - low) * scale));
      }
      context.fillStyle = head ?? '';
      context.fillRect(x, 0, 1.5, height);
    };
    draw();
    return () => cancelAnimationFrame(animation);
  }, [playhead, clip, seconds, currentTheme]);

  return (
    <div className="audio-waveform">
      <canvas ref={canvas} aria-hidden />
      <span ref={time} className="lb-reading" />
    </div>
  );
}

const clock = (seconds: number): string => {
  const tenths = Math.floor(seconds * 10);
  const minutes = Math.floor(tenths / 600);
  return `${minutes}:${((tenths % 600) / 10).toFixed(1).padStart(4, '0')}`;
};
