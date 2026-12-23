import { formatQuantity } from '@livebench/ui';
import { Fragment } from 'react';

/** Prefixes such as k and m only make sense on these. */
const PREFIXED = new Set(['V', 'A', 'W', 'Ω', 'F', 'H', 'Hz', 's', 'C', '']);

export function showValue(value: number, unit: string): string {
  if (PREFIXED.has(unit)) return formatQuantity(value, unit);
  const text = String(Number(value.toPrecision(3))).replace('-', '\u2212');
  return `${text}\u202f${unit}`;
}

/** 'V_CE(sat)' with everything after the underscore set lower, as it is printed. */
export function Symbols({ text }: { text: string }) {
  return text.split(/([A-Za-zθβ]_[A-Za-zθ0-9()+−-]+)/).map((piece, index) => {
    const [base, below] = piece.split('_');
    if (index % 2 === 0) return <Fragment key={index}>{piece}</Fragment>;
    return (
      <span key={index} className="ds-symbol">
        {base}
        <sub>{below}</sub>
      </span>
    );
  });
}

/** The same inside of a drawing, where there is no `<sub>`. */
export function SvgSymbols({ text }: { text: string }) {
  const [base, below] = text.split('_');
  if (!below) return text;
  return (
    <>
      {base}
      <tspan dy="0.25em" fontSize="0.7em">
        {below}
      </tspan>
    </>
  );
}

export function Paragraphs({ text }: { text: string }) {
  return text.split('\n\n').map((paragraph) => (
    <p key={paragraph}>
      <Symbols text={paragraph} />
    </p>
  ));
}
