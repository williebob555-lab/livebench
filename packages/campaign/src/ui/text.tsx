import { catalog } from '@livebench/catalog';
import { formatQuantity } from '@livebench/ui';
import type { Equipment } from '../model/types.ts';

/** Paragraphs separated by blank lines, with **key terms** in bold. */
export function Prose({ text }: { text: string }) {
  return (
    <div className="campaign-prose">
      {text.split('\n\n').map((paragraph) => (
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
  return `${percent < 10 ? percent.toFixed(1) : percent.toFixed(0)} %`;
};

export const partName = (type: string): string =>
  catalog.get(type)?.name ?? type.charAt(0).toUpperCase() + type.slice(1).replaceAll('-', ' ');

const instrumentNames: Record<Equipment['instrument'], string> = {
  multimeter: 'Multimeter',
  'korad-u202': 'Power supply',
  'hantek-dso2d15': 'Oscilloscope',
};
export const instrumentName = (instrument: Equipment['instrument']): string =>
  instrumentNames[instrument];
