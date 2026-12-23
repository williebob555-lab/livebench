import { Tooltip } from '@livebench/ui';
import { type KeyboardEvent, type PointerEvent, useEffect, useRef, useState } from 'react';
import { centredAt } from './face.tsx';

interface KnobProps {
  /** Centre and diameter, in the units of the face. */
  at: readonly [x: number, y: number, diameter: number];
  label: string;
  description: string;
  /** The present value in words, for the tooltip and screen readers. */
  value: string;
  /** For a knob with a scale printed around it: where it points, in degrees from the top. */
  pointsTo?: number;
  /** Clockwise is positive. `fine` is set while Shift is held. */
  onTurn(steps: number, fine: boolean): void;
  /** What pressing the knob does, as on the real one. */
  push?: { label: string; run(): void };
}

const PIXELS_PER_STEP = 7;

/** Like the clicks of a real encoder. */
const DEGREES_PER_STEP = 15;
const FLUTES = 24;

/** The outline of a cap with shallow grooves for the fingers. */
const CAP = Array.from({ length: FLUTES * 4 }, (_, i) => {
  const angle = (i / (FLUTES * 4)) * 2 * Math.PI;
  const radius = i % 4 < 2 ? 46 : 43.5;
  return `${(radius * Math.cos(angle)).toFixed(1)} ${(radius * Math.sin(angle)).toFixed(1)}`;
}).join('L');

/**
 * A knob with detents. Drag up or right to turn it clockwise, or use the mouse wheel or
 * the arrow keys.
 */
export function Knob(props: KnobProps) {
  const { label, description, value, pointsTo, onTurn, push } = props;
  const [x, y, diameter] = props.at;
  const [turned, setTurned] = useState(0);
  const angle = pointsTo ?? turned;
  const element = useRef<HTMLDivElement>(null);
  const drag = useRef<{ x: number; y: number; travelled: number; rest: number } | null>(null);

  const turn = (steps: number, fine: boolean) => {
    if (steps === 0) return;
    setTurned((previous) => previous + steps * DEGREES_PER_STEP);
    onTurn(steps, fine);
  };
  const latestTurn = useRef(turn);
  latestTurn.current = turn;

  // React attaches wheel listeners as passive, which would let the panel scroll as well.
  useEffect(() => {
    let rest = 0;
    const onWheel = (event: WheelEvent) => {
      event.preventDefault();
      event.stopPropagation();
      // Shift turns a vertical wheel into a horizontal one on some systems.
      const delta = event.deltaY || event.deltaX;
      rest += event.deltaMode === WheelEvent.DOM_DELTA_PIXEL ? delta / 60 : delta / 2;
      const steps = Math.trunc(rest);
      rest -= steps;
      latestTurn.current(-steps, event.shiftKey);
    };
    const target = element.current;
    // The bench listens closer to the knob than React does, and would drag the instrument along.
    const claim = (event: Event) => event.preventDefault();
    target?.addEventListener('wheel', onWheel, { passive: false });
    target?.addEventListener('pointerdown', claim);
    return () => {
      target?.removeEventListener('wheel', onWheel);
      target?.removeEventListener('pointerdown', claim);
    };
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
        className="lb-face-knob"
        style={centredAt(x, y, diameter)}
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
        <svg viewBox="-50 -50 100 100" aria-hidden="true">
          <g transform={`rotate(${angle})`}>
            <path className="skirt" d={`M${CAP}Z`} />
          </g>
          {/* Light falls from the upper left, however the cap is turned. */}
          <circle className="rim" r="36" />
          <circle className="top" r="33" />
          <path className="shine" d="M-33 -12A35 35 0 0 1 8 -34" />
          <path className="notch" d="M0 -31V-19" transform={`rotate(${angle})`} />
        </svg>
      </div>
    </Tooltip>
  );
}
