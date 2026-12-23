import { effectiveParams, type ParamValue, type PartDefinition } from '@livebench/catalog';
import { drawPart, partLook } from '@livebench/looks';
import { useLayoutEffect, useRef } from 'react';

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
  const hasLook = partLook(definition, params, preset) !== undefined;
  useLayoutEffect(() => {
    const element = canvas.current;
    if (!element) return;
    const draw = () => {
      const ratio = window.devicePixelRatio;
      const width = Math.round(element.clientWidth * ratio);
      const height = Math.round(element.clientHeight * ratio);
      const pen = element.getContext('2d');
      if (!pen || width === 0) return;
      element.width = width;
      element.height = height;
      drawPart(pen, definition, { width, height }, params, preset);
    };
    draw();
    const observer = new ResizeObserver(draw);
    observer.observe(element);
    return () => observer.disconnect();
  }, [definition, params, preset]);
  if (!hasLook) return <PartSymbol definition={definition} {...(params && { params })} />;
  return (
    <span className="ws-picture" aria-hidden="true">
      <canvas ref={canvas} />
    </span>
  );
}
