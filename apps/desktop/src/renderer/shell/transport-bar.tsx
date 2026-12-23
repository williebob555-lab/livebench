import { useShortcut } from '@livebench/module';
import type { Frame } from '@livebench/protocol';
import { formatQuantity, IconButton, useObservable } from '@livebench/ui';
import { Pause, Play } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { describeSpeed, SPEEDS, stepChoices } from '../transport.ts';
import { useApp } from './shell.tsx';
import { Timeline } from './timeline.tsx';

/** Time in the circuit: where it is, which way it runs and how fast. */
export function TransportBar() {
  const app = useApp();
  const available = useObservable(app.live) !== null;
  const motion = useMotion();
  const shortcut = useShortcut('transport.toggle');
  return (
    <section className="transport" aria-label="Time" data-available={available || undefined}>
      <div className="transport-buttons">
        <CommandButton id="transport.startOver" />
        <CommandButton id="transport.stepBack" />
        <CommandButton id="transport.reverse" pressed={motion === 'backward'} />
        <IconButton
          title={motion === 'paused' ? 'Run' : 'Pause'}
          description={
            motion === 'paused'
              ? 'Lets time in the circuit run.'
              : 'Stops time. Everything keeps its present voltage and current.'
          }
          shortcut={shortcut}
          side="top"
          variant={available ? 'primary' : 'normal'}
          disabled={!available}
          onClick={() => app.transport.toggle()}
        >
          {motion === 'paused' ? <Play /> : <Pause />}
        </IconButton>
        <CommandButton id="transport.stepForward" />
      </div>
      <Timeline />
      <div className="pace">
        <StepSize />
        <Speed />
      </div>
    </section>
  );
}

function StepSize() {
  const { transport, timeline } = useApp();
  const step = useObservable(transport.step);
  const mark = useObservable(timeline.step);
  return (
    <>
      <label htmlFor="step">Step</label>
      <select
        id="step"
        aria-label="Step"
        value={step.id}
        onChange={(event) => {
          const choice = stepChoices.find(({ id }) => id === event.target.value);
          if (choice) transport.step.set(choice);
          // Keys such as Space go back to controlling time.
          event.target.blur();
        }}
      >
        {stepChoices.map(({ id, label }) => (
          <option key={id} value={id}>
            {id === 'mark' ? `${label}: ${formatQuantity(mark, 's')}` : label}
          </option>
        ))}
      </select>
    </>
  );
}

export function CommandButton({ id, pressed }: { id: string; pressed?: boolean }) {
  const app = useApp();
  // Drawn again when a circuit becomes available or stops being so.
  useObservable(app.live);
  const shortcut = useShortcut(id);
  const command = app.commands.get(id);
  const Icon = command.icon;
  return (
    <IconButton
      title={command.title}
      description={command.description}
      shortcut={shortcut}
      side="top"
      aria-pressed={pressed}
      disabled={!app.commands.isEnabled(command)}
      onClick={() => app.runCommand(id)}
    >
      {Icon && <Icon />}
    </IconButton>
  );
}

/** How far the wheel turns for one step, in pixels. A notch of a usual wheel is more than this. */
const WHEEL_STEP = 60;

type Motion = 'paused' | 'forward' | 'backward';

const motionOf = (frame: Frame | null): Motion => {
  if (!frame?.playing) return 'paused';
  return frame.backward ? 'backward' : 'forward';
};

/** Follows frames, but only draws again when the motion itself changes. */
function useMotion(): Motion {
  const { core } = useApp();
  const [motion, setMotion] = useState(() => motionOf(core.frame.get()));
  useEffect(() => core.frame.subscribe(() => setMotion(motionOf(core.frame.get()))), [core]);
  return motion;
}

function Speed() {
  const { transport } = useApp();
  const speed = useObservable(transport.speed);
  const limited = useSpeedLimit();
  const turned = useRef(0);
  const nearest = SPEEDS.reduce(
    (best, candidate, index) =>
      Math.abs(Math.log(candidate / speed)) < Math.abs(Math.log((SPEEDS[best] ?? 1) / speed))
        ? index
        : best,
    0,
  );
  const choose = (index: number) => {
    const chosen = SPEEDS[Math.min(SPEEDS.length - 1, Math.max(0, index))];
    if (chosen !== undefined && chosen !== speed) transport.setSpeed(chosen);
  };
  return (
    <>
      <label htmlFor="speed">Speed</label>
      <input
        id="speed"
        aria-label="Speed"
        type="range"
        min={0}
        max={SPEEDS.length - 1}
        step={1}
        value={nearest}
        aria-valuetext={describeSpeed(speed)}
        onChange={(event) => choose(Number(event.target.value))}
        // Keys such as Space go back to controlling time.
        onPointerUp={(event) => event.currentTarget.blur()}
        onWheel={({ deltaY, deltaMode }) => {
          // Smooth wheels send many small turns.
          turned.current += deltaMode === WheelEvent.DOM_DELTA_LINE ? deltaY * 33 : deltaY;
          if (Math.abs(turned.current) < WHEEL_STEP) return;
          choose(nearest - Math.sign(turned.current));
          turned.current = 0;
        }}
      />
      <output className="lb-reading" htmlFor="speed">
        {limited !== null ? (
          <span className="speed-limited">
            only {formatQuantity(limited, 's', 2)} per second here
          </span>
        ) : (
          <>
            {describeSpeed(speed)}
            {speed < 1 && <span>{formatQuantity(speed, 's', 2)} per second</span>}
          </>
        )}
      </output>
    </>
  );
}

/** The speed the computer manages, if that is clearly less than what was asked for. */
function useSpeedLimit(): number | null {
  const { core } = useApp();
  const [limit, setLimit] = useState<number | null>(null);
  useEffect(() => {
    // Twice a second is enough to read, and a short hiccup does not matter.
    const timer = setInterval(() => {
      const frame = core.frame.get();
      const isBehind = frame?.playing && frame.achievedSpeed < 0.9 * frame.requestedSpeed;
      setLimit(isBehind ? Number(frame.achievedSpeed.toPrecision(2)) : null);
    }, 500);
    return () => clearInterval(timer);
  }, [core]);
  return limit;
}
