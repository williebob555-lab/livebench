import { useShortcut } from '@livebench/module';
import type { Frame } from '@livebench/protocol';
import { formatQuantity, IconButton, useObservable } from '@livebench/ui';
import { Pause, Play } from 'lucide-react';
import { useEffect, useState } from 'react';
import { SLOWEST, stepChoices } from '../transport.ts';
import { useApp } from './shell.tsx';
import { Timeline } from './timeline.tsx';

/** Time in the circuit: where it is, which way it runs and how fast. */
export function TransportBar() {
  const app = useApp();
  const available = useObservable(app.live) !== null;
  const step = useObservable(app.transport.step);
  const motion = useMotion();
  const shortcut = useShortcut('transport.toggle');
  return (
    <section className="transport" aria-label="Time" data-available={available || undefined}>
      <div className="transport-buttons">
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
        <label className="step-size">
          <span>Step</span>
          {/* Narrow windows hide the text of the labels here, and their names with it. */}
          <select
            aria-label="Step"
            value={step.id}
            onChange={(event) => {
              const choice = stepChoices.find(({ id }) => id === event.target.value);
              if (choice) app.transport.step.set(choice);
            }}
          >
            {stepChoices.map(({ id, label }) => (
              <option key={id} value={id}>
                {label}
              </option>
            ))}
          </select>
        </label>
      </div>
      <Timeline />
      <Speed />
    </section>
  );
}

function CommandButton({ id, pressed }: { id: string; pressed?: boolean }) {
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

const SLIDER_DECADES = -Math.log10(SLOWEST);

function Speed() {
  const { transport } = useApp();
  const speed = useObservable(transport.speed);
  const limited = useSpeedLimit();
  return (
    <div className="speed">
      <label htmlFor="speed">Speed</label>
      <input
        id="speed"
        aria-label="Speed"
        type="range"
        min={-SLIDER_DECADES}
        max={0}
        step={0.25}
        value={Math.log10(speed)}
        aria-valuetext={describeSpeed(speed)}
        onChange={(event) =>
          transport.setSpeed(Number((10 ** Number(event.target.value)).toPrecision(2)))
        }
      />
      <output className="lb-reading" htmlFor="speed">
        {describeSpeed(speed)}
      </output>
      {limited !== null && (
        <span className="speed-limited">running at {describeSpeed(limited)}</span>
      )}
    </div>
  );
}

const describeSpeed = (speed: number): string =>
  speed === 1 ? 'real time' : `${formatQuantity(speed, 's', 2)} per s`;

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
