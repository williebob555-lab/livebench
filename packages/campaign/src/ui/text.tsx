import { catalog } from '@livebench/catalog';
import { formatQuantity } from '@livebench/ui';
import type { Equipment } from '../model/types.ts';

/** Keeps a number and its unit on one line. */
export const keepUnits = (text: string): string =>
  text.replace(/(\d) (?=(?:[mkµnp]?(?:V|A|Hz|F|H|W|Ω)|MHz|%)(?![a-z]))/g, '$1\u00a0');

/** Paragraphs separated by blank lines, with **key terms** in bold. */
export function Prose({ text }: { text: string }) {
  return (
    <div className="campaign-prose">
      {keepUnits(text)
        .split('\n\n')
        .map((paragraph) => (
          <p key={paragraph}>
            {paragraph
              .split('**')
              .map((piece, index) =>
                index % 2 === 1 ? <strong key={piece}>{piece}</strong> : piece,
              )}
          </p>
        ))}
    </div>
  );
}

export const formatMeasured = (value: number | null, unit: string): string => {
  if (value === null) return 'nothing to measure';
  if (unit !== '%') return formatQuantity(value, unit);
  const percent = value * 100;
  const digits = percent === 0 || percent >= 10 ? 0 : 1;
  return `${percent.toFixed(digits)}\u00a0%`;
};

export const partName = (type: string): string =>
  catalog.get(type)?.name ?? type.charAt(0).toUpperCase() + type.slice(1).replaceAll('-', ' ');

const instrumentNames: Record<Equipment['instrument'], string> = {
  multimeter: 'Multimeter',
  'korad-u202': 'Power supply',
  'hantek-dso2d15': 'Oscilloscope',
  'logic-analyzer': 'Logic analyzer',
};
export const instrumentName = (instrument: Equipment['instrument']): string =>
  instrumentNames[instrument];
