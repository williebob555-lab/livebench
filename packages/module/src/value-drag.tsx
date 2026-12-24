import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type { Taking, ValueInHand } from './value-in-hand.ts';

/** Pixels the pointer may move before a press becomes a drag. */
const SLOP = 4;

export interface DraggedValue {
  x: number;
  y: number;
  taking: Taking | null;
}

/** Lets a value be dragged from an element onto a part. Shorter presses stay clicks. */
export function useValueDrag(hand: ValueInHand, text: string) {
  const [dragged, setDragged] = useState<DraggedValue | null>(null);
  const stop = useRef<(() => void) | null>(null);
  /** The click that the browser still sends after a drag is not meant as one. */
  const wasDragged = useRef(false);
  useEffect(() => () => stop.current?.(), []);

  const onPointerDown = (down: React.PointerEvent<HTMLElement>) => {
    wasDragged.current = false;
    if (down.button !== 0) return;
    const element = down.currentTarget;
    const controller = new AbortController();
    const { signal } = controller;
    let isDragging = false;
    const end = () => {
      controller.abort();
      stop.current = null;
      if (isDragging) hand.taker?.leave();
      setDragged(null);
    };
    stop.current?.();
    stop.current = end;
    const follow = (event: PointerEvent) => {
      const { clientX: x, clientY: y } = event;
      if (!isDragging && Math.hypot(x - down.clientX, y - down.clientY) <= SLOP) return;
      if (!isDragging) {
        isDragging = true;
        wasDragged.current = true;
        hand.copied.set(null);
        element.setPointerCapture(event.pointerId);
      }
      setDragged({ x, y, taking: hand.taker?.over(text, event) ?? null });
    };
    const release = (event: PointerEvent) => {
      const { taker } = hand;
      const wasDragging = isDragging;
      end();
      if (wasDragging) taker?.drop(text, event);
    };
    const giveUp = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || !isDragging) return;
      event.stopPropagation();
      end();
    };
    window.addEventListener('pointermove', follow, { signal });
    window.addEventListener('pointerup', release, { signal });
    window.addEventListener('pointercancel', end, { signal });
    window.addEventListener('keydown', giveUp, { signal, capture: true });
  };
  return { dragged, onPointerDown, wasDragged };
}

/** The value at the pointer while it is dragged. */
export function DraggedValueGhost({ text, x, y, taking }: DraggedValue & { text: string }) {
  return createPortal(
    <div
      className="lb-value-ghost"
      style={{ left: x, top: y }}
      data-fits={taking ? taking.fits : undefined}
    >
      {text}
      {taking && <span>{taking.fits ? `to ${taking.part}` : `not for ${taking.part}`}</span>}
    </div>,
    document.body,
  );
}
