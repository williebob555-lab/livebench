import { effectiveParams, type ParamValue, type PartDefinition } from '@livebench/catalog';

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
          <rect x={x} y={y} width={width} height={height} rx={0.5} strokeWidth={0.14} />
          <text x={x + width / 2} y={y + height / 2} fontSize={1.6}>
            {definition.prefix}
          </text>
        </>
      )}
    </svg>
  );
}
