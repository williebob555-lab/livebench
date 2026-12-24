import { effectiveParams, type ParamValue, type PartDefinition } from '@livebench/catalog';
import { fit, type PartPictures, paintLater, partLook, placePart } from '@livebench/looks';
import { useLayoutEffect, useMemo, useRef, useState } from 'react';

const WEIGHTS = { fine: 0.07, normal: 0.12, heavy: 0.2 };

/** The same symbol as on the bench, for lists and headings. */
export function PartSymbol({
  definition,
  params,
}: {
  definition: PartDefinition;
  params?: Record<string, ParamValue>;
}) {
  const symbol =
    definition.symbolFor?.(effectiveParams(definition, { params: params ?? {} })) ??
    definition.symbol;
  const { face } = definition;
  const { x, y, width, height } = face
    ? { x: 0, y: 0, width: 10, height: 10 / face.aspect }
    : symbol.bounds;
  const moving = symbol.states?.off ?? [];
  const side = Math.max(width, height, 4) + 0.6;
  const left = x + width / 2 - side / 2;
  const top = y + height / 2 - side / 2;
  return (
    <svg className="ws-symbol" viewBox={`${left} ${top} ${side} ${side}`} aria-hidden="true">
      {(symbol.strokes ?? []).map((stroke) => (
        <path
          key={stroke.d}
          d={stroke.d}
          data-fill={stroke.fill}
          strokeWidth={WEIGHTS[stroke.weight ?? 'normal']}
        />
      ))}
      {[...(symbol.conductors ?? []), ...moving].map((conductor) => (
        <path key={conductor.d} d={conductor.d} strokeWidth={0.14} />
      ))}
      {(symbol.marks ?? []).map((mark) => (
        <text key={`${mark.text}${mark.at.x},${mark.at.y}`} x={mark.at.x} y={mark.at.y}>
          {mark.text}
        </text>
      ))}
      {face && (
        <>
          <rect width={width} height={height} rx={0.6} strokeWidth={0.3} />
          <rect
            x={0.9}
            y={0.9}
            width={face.aspect > 1.2 ? 5 : 8.2}
            height={height * (face.aspect > 1.2 ? 0.55 : 0.35)}
            rx={0.3}
            strokeWidth={0.25}
          />
          {Object.entries(face.sockets).map(([id, { at }]) => (
            <circle key={id} cx={at.x * width} cy={at.y * height} r={0.35} strokeWidth={0.2} />
          ))}
        </>
      )}
    </svg>
  );
}

/** Pictures that were painted before, so that they are there at once the next time. */
const painted = new Map<string, PartPictures>();
/** More than the parts list has. */
const MAX_PAINTED = 500;

function keep(key: string, pictures: PartPictures): void {
  // The ones that were used last are at the end.
  painted.delete(key);
  painted.set(key, pictures);
  const oldest = painted.keys().next().value;
  if (painted.size > MAX_PAINTED && oldest !== undefined) painted.delete(oldest);
}

const isInView = (element: Element): boolean => {
  const { top, bottom } = element.getBoundingClientRect();
  return bottom > 0 && top < window.innerHeight;
};

/** The part as the object it is, or its symbol if it does not exist as one. */
export function PartPicture({
  definition,
  params,
  preset,
}: {
  definition: PartDefinition;
  params?: Record<string, ParamValue>;
  preset?: string | undefined;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const look = useMemo(() => partLook(definition, params, preset), [definition, params, preset]);
  // What the canvas shows. Until it is this part, its symbol takes the place.
  const [shown, setShown] = useState<PartDefinition | null>(null);
  // Before the page is shown, so that a known picture is never missing.
  useLayoutEffect(() => {
    const element = canvas.current;
    if (!element || !look) return;
    let isCurrent = true;
    let latest = '';
    const draw = async () => {
      const ratio = window.devicePixelRatio;
      const width = Math.round(element.clientWidth * ratio);
      const height = Math.round(element.clientHeight * ratio);
      const pen = element.getContext('2d');
      if (!pen || width === 0) return;
      const size = { width, height };
      const { unit } = fit(definition, look, size);
      const { type } = definition;
      const values = effectiveParams(definition, {
        params: params ?? {},
        ...(preset && { preset }),
      });
      const key = JSON.stringify([type, preset, unit, values]);
      if (key === latest) return;
      latest = key;
      const known = painted.get(key);
      if (known) place(pen, size, key, known);
      else {
        const pictures = await paintLater(
          { type, params: params ?? {}, preset, turn: {}, unit },
          { isUrgent: isInView(element), isWanted: () => isCurrent && key === latest },
        );
        if (isCurrent && key === latest && pictures) place(pen, size, key, pictures);
      }
    };
    const place = (
      pen: CanvasRenderingContext2D,
      size: { width: number; height: number },
      key: string,
      pictures: PartPictures,
    ) => {
      keep(key, pictures);
      element.width = size.width;
      element.height = size.height;
      placePart(pen, definition, look, size, pictures);
      setShown(definition);
    };
    void draw();
    // Also reports the size at the start.
    const observer = new ResizeObserver(() => void draw());
    observer.observe(element);
    return () => {
      isCurrent = false;
      observer.disconnect();
    };
  }, [definition, look, params, preset]);
  if (!look) return <PartSymbol definition={definition} {...(params && { params })} />;
  return (
    <span className="ws-picture" aria-hidden="true">
      <canvas ref={canvas} data-blank={shown !== definition || undefined} />
      {shown !== definition && <PartSymbol definition={definition} {...(params && { params })} />}
    </span>
  );
}
