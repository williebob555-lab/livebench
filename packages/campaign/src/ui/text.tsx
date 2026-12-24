import { catalog, type ParamDefinition, type ParamValue } from '@livebench/catalog';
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
  // Less than any instrument shows.
  const isNothing = (unit === 'A' || unit === 'V') && Math.abs(value) < 1e-9;
  return formatValue(isNothing ? 0 : value, unit);
};

/** A setting of a part as the inspector shows it. */
export function formatSetting(param: ParamDefinition, value: ParamValue): string {
  if (param.kind === 'number') return formatQuantity(Number(value), param.unit);
  if (param.kind === 'switch') return Number(value) ? 'on' : 'off';
  if (param.kind === 'choice') {
    return param.options.find((option) => option.value === value)?.label ?? String(value);
  }
  return String(value);
}

/** Names such as 'Frequency' lose their capital, and those such as 'DC offset' keep it. */
export const inSentence = (label: string): string =>
  /^\p{Lu}\p{Ll}/u.test(label) ? label.charAt(0).toLowerCase() + label.slice(1) : label;

/** A share of one is written in percent. */
export const formatValue = (value: number, unit: string): string => {
  if (unit !== '%') {
    // As everybody says it: 0.7 V and 0.9 W, not 700 mV and 900 mW.
    const isTenths = Math.abs(value) >= 0.0995 && Math.abs(value) < 0.9995;
    if ((unit !== 'V' && unit !== 'W') || !isTenths) return formatQuantity(value, unit);
    return `${Number(value.toPrecision(3)).toString().replace('-', '\u2212')}\u202f${unit}`;
  }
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
