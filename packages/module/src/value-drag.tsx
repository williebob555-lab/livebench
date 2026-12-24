import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type { References } from './references.ts';
import type { ScreenPoint, Taking, ValueInHand } from './value-in-hand.ts';

/** Pixels the pointer may move before a press becomes a drag. */
const SLOP = 4;

export interface DraggedValue {
  x: number;
  y: number;
  taking: Taking | null;
}

/** What a value is called, for places that take its name and not its number. */
interface Named {
  references: References;
  name: string;
}

const isOverNotepad = ({ clientX, clientY }: ScreenPoint): boolean =>
  document.elementFromPoint(clientX, clientY)?.closest('[data-takes-references]') != null;

/**
 * Lets a value be dragged from an element onto a part, and one with a name into the notepad too.
 * Shorter presses stay clicks.
 */
export function useValueDrag(hand: ValueInHand, value: string | (() => string), named?: Named) {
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
    const text = typeof value === 'string' ? value : value();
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
      const isForNotepad = named !== undefined && isOverNotepad(event);
      const taking = isForNotepad ? { part: 'the notepad', fits: true } : null;
      setDragged({ x, y, taking: taking ?? hand.taker?.over(text, event) ?? null });
    };
    const release = (event: PointerEvent) => {
      const { taker } = hand;
      const wasDragging = isDragging;
      end();
      if (!wasDragging) return;
      if (named && isOverNotepad(event)) named.references.notepad?.(named.name);
      else taker?.drop(text, event);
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
