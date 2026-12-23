import { catalog } from '@livebench/catalog';
import { fit, paintLater, partLook, placePart } from '@livebench/looks';
import { useEffect, useRef } from 'react';
import type { DataSheet } from '../types.ts';

/** The real part, as it lies on the bench. Empty if the bench does not have it. */
export function SheetPicture({
  sheet,
  isUrgent = false,
}: {
  sheet: DataSheet;
  isUrgent?: boolean;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const { part } = sheet;
  useEffect(() => {
    const element = canvas.current;
    const definition = part && catalog.get(part.type);
    const look = definition && partLook(definition, {}, part.preset);
    const pen = element?.getContext('2d');
    if (!element || !definition || !look || !pen) return;
    let isCurrent = true;
    const draw = async () => {
      const ratio = window.devicePixelRatio;
      const size = {
        width: Math.round(element.clientWidth * ratio),
        height: Math.round(element.clientHeight * ratio),
      };
      if (size.width === 0) return;
      const { unit } = fit(definition, look, size);
      const { type, preset } = part;
      const pictures = await paintLater(
        { type, params: {}, preset, turn: {}, unit },
        { isUrgent, isWanted: () => isCurrent },
      );
      if (!isCurrent || !pictures) return;
      element.width = size.width;
      element.height = size.height;
      placePart(pen, definition, look, size, pictures);
    };
    // Also reports the size at the start.
    const observer = new ResizeObserver(() => void draw());
    observer.observe(element);
    return () => {
      isCurrent = false;
      observer.disconnect();
    };
  }, [part, isUrgent]);
  return (
    <span className="ds-picture" aria-hidden="true">
      <canvas ref={canvas} />
    </span>
  );
}
