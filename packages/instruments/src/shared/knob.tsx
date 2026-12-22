import { Tooltip } from '@livebench/ui';
import { type KeyboardEvent, type PointerEvent, useEffect, useRef, useState } from 'react';

interface KnobProps {
  label: string;
  description: string;
  /** The present value in words, for the tooltip and screen readers. */
  value: string;
  /** Clockwise is positive. `fine` is set while Shift is held. */
  onTurn(steps: number, fine: boolean): void;
  /** What pressing the knob does, as on the real one. */
  push?: { label: string; run(): void };
  size?: 'small' | 'medium' | 'large';
  /** Shows the colour of the signal that the knob belongs to. */
  tint?: 'channel-1' | 'channel-2' | 'channel-3' | undefined;
}

const PIXELS_PER_STEP = 7;
const DEGREES_PER_STEP = 15;

/**
 * An endless knob with detents. Drag up or right to turn it clockwise, or use the mouse wheel or
 * the arrow keys.
 */
export function Knob({
  label,
  description,
  value,
  onTurn,
  push,
  size = 'medium',
  tint,
}: KnobProps) {
  const [angle, setAngle] = useState(0);
  const element = useRef<HTMLDivElement>(null);
  const drag = useRef<{ x: number; y: number; travelled: number; rest: number } | null>(null);

  const turn = (steps: number, fine: boolean) => {
    if (steps === 0) return;
    setAngle((previous) => previous + steps * DEGREES_PER_STEP);
    onTurn(steps, fine);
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
        <div className="lb-knob-cap" style={{ rotate: `${angle}deg` }} />
      </div>
    </Tooltip>
  );
}
