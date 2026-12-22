import { Tooltip } from '@livebench/ui';
import { type KeyboardEvent, type PointerEvent, useEffect, useRef } from 'react';

interface KnobProps {
  label: string;
  description: string;
  /** The present value in words, for the tooltip and screen readers. */
  value: string;
  /** Where the value is in its range, 0 to 1. The arc shows it. */
  position: number;
  /** Draws the arc from the middle, for values that can be negative. */
  centred?: boolean;
  /** Clockwise is positive. `fine` is set while Shift is held. */
  onTurn(steps: number, fine: boolean): void;
  /** What pressing the knob does, as on the real one. */
  push?: { label: string; run(): void };
  size?: 'small' | 'medium' | 'large';
  /** Shows the colour of the signal that the knob belongs to. */
  tint?: 'channel-1' | 'channel-2' | 'channel-3' | undefined;
}

const PIXELS_PER_STEP = 7;

/** The arc runs from lower left over the top to lower right, as on LivePatch's knobs. */
const START = 0.75 * Math.PI;
const SWEEP = 1.5 * Math.PI;
const RADIUS = 17;

const pointAt = (position: number, radius: number) => {
  const angle = START + SWEEP * position;
  return `${(20 + radius * Math.cos(angle)).toFixed(2)} ${(20 + radius * Math.sin(angle)).toFixed(2)}`;
};

function arc(from: number, to: number): string {
  const [low, high] = from < to ? [from, to] : [to, from];
  const large = (high - low) * SWEEP > Math.PI ? 1 : 0;
  return `M${pointAt(low, RADIUS)}A${RADIUS} ${RADIUS} 0 ${large} 1 ${pointAt(high, RADIUS)}`;
}

/**
 * A knob with detents. Drag up or right to turn it clockwise, or use the mouse wheel or
 * the arrow keys.
 */
export function Knob({
  label,
  description,
  value,
  position,
  centred = false,
  onTurn,
  push,
  size = 'medium',
  tint,
}: KnobProps) {
  const reached = Math.min(1, Math.max(0, position));
  const element = useRef<HTMLDivElement>(null);
  const drag = useRef<{ x: number; y: number; travelled: number; rest: number } | null>(null);

  const turn = (steps: number, fine: boolean) => {
    if (steps !== 0) onTurn(steps, fine);
  };
  const latestTurn = useRef(turn);
  latestTurn.current = turn;

  // React attaches wheel listeners as passive, which would let the panel scroll as well.
  useEffect(() => {
    let rest = 0;
    const onWheel = (event: WheelEvent) => {
      event.preventDefault();
      // Shift turns a vertical wheel into a horizontal one on some systems.
      const delta = event.deltaY || event.deltaX;
      rest += event.deltaMode === WheelEvent.DOM_DELTA_PIXEL ? delta / 60 : delta / 2;
      const steps = Math.trunc(rest);
      rest -= steps;
      latestTurn.current(-steps, event.shiftKey);
    };
    const target = element.current;
    target?.addEventListener('wheel', onWheel, { passive: false });
    return () => target?.removeEventListener('wheel', onWheel);
  }, []);

  const onPointerDown = (event: PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    drag.current = { x: event.clientX, y: event.clientY, travelled: 0, rest: 0 };
  };
  const onPointerMove = (event: PointerEvent<HTMLDivElement>) => {
    const state = drag.current;
    if (!state) return;
    const distance = event.clientX - state.x - (event.clientY - state.y);
    state.x = event.clientX;
    state.y = event.clientY;
    state.travelled += Math.abs(distance);
    state.rest += distance / PIXELS_PER_STEP;
    const steps = Math.trunc(state.rest);
    state.rest -= steps;
    turn(steps, event.shiftKey);
  };
  const onPointerUp = () => {
    if (drag.current && drag.current.travelled < 3) push?.run();
    drag.current = null;
  };
  const onKeyDown = (event: KeyboardEvent) => {
    const steps = {
      ArrowUp: 1,
      ArrowRight: 1,
      ArrowDown: -1,
      ArrowLeft: -1,
      PageUp: 10,
      PageDown: -10,
    }[event.key];
    if (steps) turn(steps, event.shiftKey);
    else if (event.key === 'Enter' && push) push.run();
    else return;
    event.preventDefault();
  };

  return (
    <Tooltip
      title={`${label}: ${value}`}
      description={push ? `${description} Click: ${push.label}.` : description}
      side="top"
    >
      <div
        ref={element}
        className="lb-knob"
        data-size={size}
        data-tint={tint}
        role="spinbutton"
        tabIndex={0}
        aria-label={label}
        aria-valuetext={value}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={() => {
          drag.current = null;
        }}
        onKeyDown={onKeyDown}
      >
        <svg viewBox="0 0 40 40" aria-hidden="true">
          <path className="track" d={arc(0, 1)} />
          <path className="value" d={arc(centred ? 0.5 : 0, reached)} />
          <path className="pointer" d={`M${pointAt(reached, 6)}L${pointAt(reached, RADIUS - 2)}`} />
        </svg>
      </div>
    </Tooltip>
  );
}
