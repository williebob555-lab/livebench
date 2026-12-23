import { catalog } from '@livebench/catalog';
import { formatQuantity } from '@livebench/ui';
import type { Equipment } from '../model/types.ts';

/** Keeps a number and its unit on one line. */
export const keepUnits = (text: string): string =>
  text.replace(/(\d) (?=(?:[mkµnp]?(?:V|A|Hz|F|H|W|Ω)|MHz|%)(?![a-z]))/g, '$1\u00a0');

/** A name as it is printed: a slanted letter, with its index below the line. */
export function Name({ name }: { name: string }) {
  const [letter = '', index] = name.split('_');
  return (
    <span className="formula-name">
      <var>{letter}</var>
      {index && <sub>{index}</sub>}
    </span>
  );
}

/** A name from a formula, such as V_C, is set as it is there. */
const withNames = (text: string) =>
  text
    .split(/(?<![\p{L}\d_])(\p{L}_[\p{L}\d]+)/u)
    .map((piece, index) =>
      index % 2 === 1 ? <Name key={`${piece} ${index}`} name={piece} /> : piece,
    );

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
                index % 2 === 1 ? (
                  <strong key={piece}>{withNames(piece)}</strong>
                ) : (
                  withNames(piece)
                ),
              )}
          </p>
        ))}
    </div>
  );
}

export const formatMeasured = (value: number | null, unit: string): string => {
  if (value === null) return 'nothing to measure';
  return formatValue(value, unit);
};

/** A share of one is written in percent. */
export const formatValue = (value: number, unit: string): string => {
  if (unit !== '%') return formatQuantity(value, unit);
  const percent = value * 100;
  const digits = percent === 0 || percent >= 10 ? 0 : percent >= 1 ? 1 : 2;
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
