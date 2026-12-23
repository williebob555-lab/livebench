import { type RefObject, useEffect, useRef } from 'react';

/** A pause this long, in milliseconds, ends a movement of the wheel. */
const PAUSE = 250;
/** A step at least this large is a whole notch of a wheel. Touchpads and smooth wheels send less. */
const NOTCH = 50;
/** How far two fingers move for the first click, and for each one after it. */
const FIRST = 8;
const NEXT = 80;

type Turn = Pick<WheelEvent, 'deltaX' | 'deltaY' | 'deltaMode' | 'timeStamp'>;

/** Makes clicks out of the movement of a wheel, one for each notch. Positive is towards the user. */
export class Clicks {
  #last = Number.NEGATIVE_INFINITY;
  #moved = 0;
  #given = 0;
  /** The smallest notch so far. Systems and screens differ, and a fast turn puts several in one step. */
  #notch = Number.POSITIVE_INFINITY;

  turn({ deltaX, deltaY, deltaMode, timeStamp }: Turn): number {
    // Shift turns a vertical wheel into a horizontal one on some systems.
    const delta = deltaY || deltaX;
    const isNew = timeStamp - this.#last > PAUSE || delta * this.#moved < 0;
    this.#last = timeStamp;
    const direction = Math.sign(delta);
    // Some systems count lines, and send whole notches only.
    if (deltaMode !== 0) return direction;
    if (Math.abs(delta) >= NOTCH) {
      this.#notch = Math.min(this.#notch, Math.abs(delta));
      return direction * Math.round(Math.abs(delta) / this.#notch);
    }
    if (isNew) {
      this.#moved = 0;
      this.#given = 0;
    }
    this.#moved += delta;
    const far = Math.abs(this.#moved);
    const due = far < FIRST ? 0 : 1 + Math.floor((far - FIRST) / NEXT);
    const clicks = Math.max(0, due - this.#given);
    this.#given += clicks;
    return clicks === 0 ? 0 : clicks * direction;
  }
}

/**
 * Calls `onClicks` for the wheel over an element, and keeps the bench from zooming meanwhile.
 * React attaches wheel listeners as passive, which would let the bench have them too.
 */
export function useClicks(
  element: RefObject<HTMLElement | null>,
  onClicks: (clicks: number, event: WheelEvent) => void,
): void {
  const latest = useRef(onClicks);
  latest.current = onClicks;
  useEffect(() => {
    const target = element.current;
    const clicks = new Clicks();
    const onWheel = (event: WheelEvent) => {
      event.preventDefault();
      event.stopPropagation();
      const count = clicks.turn(event);
      if (count !== 0) latest.current(count, event);
    };
    target?.addEventListener('wheel', onWheel, { passive: false });
    return () => target?.removeEventListener('wheel', onWheel);
  }, [element]);
}
