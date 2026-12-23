import { useObservable } from '@livebench/ui';
import { type PointerEvent, useEffect, useRef } from 'react';
import { useApp } from './shell.tsx';
import { formatTime, tickSpacing } from './timeline-scale.ts';

const TICK_GAP = 88;

/** What the circuit has been through so far. Drag to go to any moment of it. */
export function Timeline() {
  const app = useApp();
  const available = useObservable(app.live) !== null;
  const canvas = useRef<HTMLCanvasElement>(null);
  const reading = useRef<HTMLOutputElement>(null);

  // Drawn directly, because it changes with every frame.
  useEffect(() => {
    const element = canvas.current;
    const context = element?.getContext('2d');
    if (!element || !context) return;
    const draw = () => {
      const frame = app.core.frame.get();
      const { width, height } = fitToDisplay(element, context);
      context.clearRect(0, 0, width, height);
      if (reading.current) {
        reading.current.textContent = frame
          ? formatTime(frame.time, Math.min(1e-6, frame.requestedSpeed * 1e-3))
          : '–';
      }
      if (frame) drawRuler(context, getComputedStyle(element), width, height, frame);
    };
    const resize = new ResizeObserver(draw);
    resize.observe(element);
    const stops = [
      app.core.frame.subscribe(draw),
      app.theme.subscribe(draw),
      app.materials.subscribe(draw),
    ];
    return () => {
      resize.disconnect();
      for (const stop of stops) stop();
    };
  }, [app]);

  const seek = (event: PointerEvent<HTMLElement>) => {
    const frame = app.core.frame.get();
    if (!frame || event.buttons !== 1) return;
    const box = event.currentTarget.getBoundingClientRect();
    const share = Math.min(1, Math.max(0, (event.clientX - box.left) / box.width));
    app.transport.seek(frame.historyStart + share * (frame.historyEnd - frame.historyStart));
  };

  return (
    <div className="timeline">
      <output className="lb-reading timeline-time" ref={reading} aria-label="Time in the circuit" />
      <div
        className="timeline-track"
        onPointerDown={(event) => {
          event.currentTarget.setPointerCapture(event.pointerId);
          seek(event);
        }}
        onPointerMove={seek}
      >
        <canvas ref={canvas} />
        {!available && <p>Time starts when the circuit has parts to simulate.</p>}
      </div>
    </div>
  );
}

function fitToDisplay(canvas: HTMLCanvasElement, context: CanvasRenderingContext2D) {
  const { clientWidth: width, clientHeight: height } = canvas;
  const ratio = window.devicePixelRatio;
  const pixelWidth = Math.round(width * ratio);
  const pixelHeight = Math.round(height * ratio);
  if (canvas.width !== pixelWidth || canvas.height !== pixelHeight) {
    canvas.width = pixelWidth;
    canvas.height = pixelHeight;
  }
  context.setTransform(ratio, 0, 0, ratio, 0, 0);
  return { width, height };
}

function drawRuler(
  context: CanvasRenderingContext2D,
  style: CSSStyleDeclaration,
  width: number,
  height: number,
  {
    time,
    historyStart: start,
    historyEnd: end,
  }: { time: number; historyStart: number; historyEnd: number },
): void {
  const span = end - start;
  const color = (token: string) => style.getPropertyValue(`--${token}`);
  const xOf = (moment: number) => (span > 0 ? ((moment - start) / span) * width : 0);

  if (span > 0) {
    const major = tickSpacing((span * TICK_GAP) / width);
    const minor = major / 5;
    context.font = `500 11px ${color('font-label')}`;
    context.textBaseline = 'top';
    for (let index = Math.ceil(start / minor); index * minor <= end; index += 1) {
      const moment = index * minor;
      const isMajor = index % 5 === 0;
      const x = Math.round(xOf(moment)) + 0.5;
      context.fillStyle = color(isMajor ? 'line-strong' : 'line');
      context.fillRect(x, height, 1, isMajor ? -12 : -6);
      if (!isMajor) continue;
      const label = formatTime(moment, major);
      if (x + 4 + context.measureText(label).width > width) continue;
      context.fillStyle = color('ink-3');
      context.fillText(label, x + 4, height - 16);
    }
  }

  // What lies ahead of the present moment has happened before and will replay the same way.
  const now = xOf(time);
  context.fillStyle = color('accent');
  context.fillRect(0, 0, now, 3);
  context.fillStyle = color('line-strong');
  context.fillRect(now, 0, width - now, 3);
  context.fillStyle = color('ink');
  context.fillRect(Math.min(width - 2, Math.max(0, now - 1)), 0, 2, height);
}
