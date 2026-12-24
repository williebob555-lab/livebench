import { type ScreenPoint, useBench, type ValueTaker } from '@livebench/module';
import { useEffect, useRef, useState } from 'react';

/**
 * Lets a field take a value from the notepad, dragged onto it or copied there just before the field
 * is clicked. `isOver` tells whether a value that is held above it fits, or null without one.
 */
export function useDroppedValue(
  isOpen: boolean,
  fits: (text: string) => boolean,
  take: (text: string) => void,
) {
  const { valueInHand } = useBench();
  const field = useRef<HTMLSpanElement>(null);
  const [isOver, setOver] = useState<boolean | null>(null);
  const latest = useRef({ fits, take });
  useEffect(() => {
    latest.current = { fits, take };
  });
  useEffect(() => {
    const element = field.current;
    if (!isOpen || !element) return;
    const isAt = ({ clientX, clientY }: ScreenPoint) =>
      element.contains(document.elementFromPoint(clientX, clientY));
    const put = (text: string) => {
      latest.current.take(text);
      // Selected, so that typing or pasting replaces it.
      const input = element.querySelector('input');
      input?.focus();
      requestAnimationFrame(() => input?.select());
    };
    const taker: ValueTaker = {
      over: (text, at) => {
        const isFit = isAt(at) ? latest.current.fits(text) : null;
        setOver(isFit);
        return isFit === null ? null : { part: 'your answer', fits: isFit };
      },
      drop: (text, at) => {
        if (isAt(at) && latest.current.fits(text)) put(text);
      },
      leave: () => setOver(null),
      // There is no circuit to build here.
      hold: () => {},
      build: () => {},
    };
    valueInHand.taker = taker;
    const click = () => {
      const text = valueInHand.copied.get();
      if (text === null || !latest.current.fits(text)) return;
      valueInHand.copied.set(null);
      put(text);
    };
    const stopWaiting = (event: KeyboardEvent) => {
      if (event.key === 'Escape') valueInHand.copied.set(null);
    };
    element.addEventListener('click', click);
    window.addEventListener('keydown', stopWaiting);
    return () => {
      element.removeEventListener('click', click);
      window.removeEventListener('keydown', stopWaiting);
      if (valueInHand.taker === taker) valueInHand.taker = null;
      setOver(null);
    };
  }, [isOpen, valueInHand]);
  return { field, isOver };
}
