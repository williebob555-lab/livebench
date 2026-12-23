import { parseQuantity, useObservable } from '@livebench/ui';
import { type KeyboardEvent, useEffect, useRef, useState } from 'react';
import { useApp } from './shell.tsx';
import { formatTime, readingResolution } from './timeline-scale.ts';
import { TimelineSurface } from './timeline-surface.ts';
import { CommandButton } from './transport-bar.tsx';

/** Readings longer than this are written smaller, so that the ruler keeps its width. */
const LONG_READING = 9;

/**
 * What the circuit has been through so far. The ruler shows a stretch of it and is dragged to go
 * to any moment. The strip below shows all of it, and which part the ruler is on.
 */
export function Timeline() {
  const app = useApp();
  const available = useObservable(app.live) !== null;
  const canvas = useRef<HTMLCanvasElement>(null);
  const slider = useRef<HTMLDivElement>(null);
  const reading = useRef<HTMLOutputElement>(null);

  useEffect(() => {
    const context = canvas.current?.getContext('2d');
    if (!canvas.current || !context) return;
    const surface = new TimelineSurface(app, canvas.current, context);
    let shown = '';
    // Written directly, because it changes with every frame.
    surface.onTime = (time) => {
      const resolution = readingResolution(app.timeline.step.get());
      const text = time === null ? '–' : formatTime(time, resolution);
      if (text === shown) return;
      shown = text;
      if (reading.current) {
        reading.current.textContent = text;
        reading.current.dataset.long = String(text.length > LONG_READING);
      }
      slider.current?.setAttribute('aria-valuenow', String(time ?? 0));
      slider.current?.setAttribute('aria-valuetext', text);
    };
    return surface.start();
  }, [app]);

  const onKeyDown = (event: KeyboardEvent) => {
    const command = { ArrowLeft: 'transport.stepBack', ArrowRight: 'transport.stepForward' }[
      event.key
    ];
    if (!command) return;
    // Otherwise they would move the selected parts too.
    event.preventDefault();
    event.stopPropagation();
    app.runCommand(command);
  };

  return (
    <div className="timeline">
      <TimeReading reading={reading} />
      <div
        ref={slider}
        className="timeline-track"
        role="slider"
        tabIndex={available ? 0 : -1}
        aria-label="Timeline"
        aria-valuenow={0}
        aria-disabled={!available}
        onKeyDown={onKeyDown}
      >
        <canvas ref={canvas} />
        {!available && <p>Time starts when the circuit has parts to simulate.</p>}
      </div>
      <div className="timeline-zoom">
        <CommandButton id="timeline.zoomIn" />
        <CommandButton id="timeline.zoomOut" />
        <CommandButton id="timeline.showAll" />
      </div>
    </div>
  );
}

/** The present moment. A click lets people type the one they want to see. */
function TimeReading({ reading }: { reading: React.RefObject<HTMLOutputElement | null> }) {
  const app = useApp();
  const available = useObservable(app.live) !== null;
  const [typed, setTyped] = useState<string | null>(null);
  const go = () => {
    const time = typed === null ? null : parseQuantity(typed, 's');
    if (time !== null) app.transport.goTo(time);
    setTyped(null);
  };
  return (
    <div className="timeline-time">
      {/* Stays in place under the field, so that the frames always have where to write. */}
      <button
        type="button"
        title="Type a time to go to"
        disabled={!available}
        hidden={typed !== null}
        onClick={() => setTyped('')}
      >
        <output className="lb-reading" ref={reading} aria-label="Time in the circuit" />
      </button>
      {typed !== null && (
        <input
          // biome-ignore lint/a11y/noAutofocus: it appears because the user clicked to type here
          autoFocus
          aria-label="Go to a time"
          placeholder="2.5 ms"
          value={typed}
          onChange={(event) => setTyped(event.target.value)}
          onBlur={() => setTyped(null)}
          onKeyDown={(event) => {
            if (event.key === 'Enter') go();
            if (event.key === 'Escape') setTyped(null);
            event.stopPropagation();
          }}
        />
      )}
    </div>
  );
}
