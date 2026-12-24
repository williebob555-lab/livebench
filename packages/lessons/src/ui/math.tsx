import { Fragment, type ReactNode } from 'react';
import { CopyValue } from './copy-value.tsx';

/** 'isPlain' is for text in buttons, and for numbers that are wrong: they cannot be copied. */
interface Plain {
  isPlain?: boolean;
}

/**
 * Formulas are written as 'V_out = V_in × {R_2|R_1 + R_2}': an index follows '_', {above|below} is a
 * fraction, and [brackets] mark what has just been put in.
 */
export function MathText({ source, isPlain = false }: { source: string } & Plain) {
  let at = 0;
  const read = (end: string): ReactNode[] => {
    const nodes: ReactNode[] = [];
    while (at < source.length && !end.includes(source[at] ?? '')) {
      const key = at;
      if (source[at] === '{') {
        at += 1;
        const above = read('|');
        at += 1;
        const below = read('}');
        at += 1;
        nodes.push(
          <span key={key} className="lesson-fraction">
            <span>{above}</span>
            <span>{below}</span>
          </span>,
        );
      } else if (source[at] === '[') {
        at += 1;
        const inner = read(']');
        at += 1;
        nodes.push(<mark key={key}>{inner}</mark>);
      } else if (valueAt(source, at)) {
        const value = valueAt(source, at);
        at += value.length;
        nodes.push(isPlain ? value : <CopyValue key={key} text={value} />);
      } else {
        const [piece = ''] = /^(?:[A-Za-z]_\w+| [=+−×] |[^{}|[\]])/.exec(source.slice(at)) ?? [];
        if (!piece) throw new Error(`Cannot read "${source.slice(at)}" in "${source}"`);
        at += piece.length;
        // After a number, V is volts.
        const isName =
          piece.includes('_') ||
          (/^[VIRPCTft]$/.test(piece) &&
            !/(?:\d |[a-zA-Z])$/.test(source.slice(0, key)) &&
            !/^[a-zA-Z]/.test(source.slice(at)));
        const isSign = piece.length === 3 && piece.startsWith(' ');
        nodes.push(
          isSign ? (
            <span key={key} className="lesson-sign">
              {piece.trim()}
            </span>
          ) : isName ? (
            <Name key={key} name={piece} />
          ) : (
            piece
          ),
        );
      }
    }
    return nodes;
  };
  return (
    <span className="lesson-math" role="math" aria-label={spoken(source)}>
      {read('')}
    </span>
  );
}

const VALUE = String.raw`\d+(?:\.\d+)?[ \u00a0][nµmkM]?(?:V|A|Ω|W|F|Hz|s)(?![a-z_])`;
const valueAt = (source: string, at: number): string =>
  /[\d.]/.test(source[at - 1] ?? '')
    ? ''
    : (new RegExp(`^${VALUE}`).exec(source.slice(at))?.[0] ?? '');

const spoken = (source: string): string =>
  source
    .replace(/[[\]]/g, '')
    .replace(/\{([^|]*)\|([^}]*)\}/g, '($1) / ($2)')
    .replaceAll('_', ' ');

export function Name({ name }: { name: string }) {
  const [letter, index] = name.split('_');
  return (
    <span className="lesson-name">
      <var>{letter}</var>
      {index && <sub>{index}</sub>}
    </span>
  );
}

/** Keeps a number and its unit on one line. */
const keepUnits = (text: string): string =>
  text.replace(/(\d) (?=(?:[nµmkM]?(?:V|A|Ω|W|F|Hz|s)(?![a-z])|%))/g, '$1\u00a0');

const withNames = (text: string): ReactNode[] =>
  text
    .split(/(?<![\p{Ll}\p{Lu}\d_\u00a0’]|\d )([A-Za-z]_[a-zA-Z\d]+|Δ?[VIRPCTft](?![\p{L}\d_’]))/u)
    .map((piece, index) =>
      // Pieces of a fixed text never change places.
      index % 2 === 1 ? <Name key={`${index} ${piece}`} name={piece} /> : piece,
    );

const withValues = (text: string, isPlain: boolean): ReactNode[] =>
  isPlain
    ? withNames(text)
    : text
        .split(new RegExp(`(?<![\\d.])(${VALUE})`))
        .map((piece, index) =>
          index % 2 === 1 ? (
            <CopyValue key={`${index} ${piece}`} text={piece} />
          ) : (
            <Fragment key={`${index} ${piece}`}>{withNames(piece)}</Fragment>
          ),
        );

/** One line of text. */
export const Inline = ({ text, isPlain = false }: { text: string } & Plain) =>
  withValues(keepUnits(text), isPlain);

/** Paragraphs separated by blank lines, with **key terms** in bold. */
export function Prose({ text, isPlain = false }: { text: string } & Plain) {
  return keepUnits(text)
    .split('\n\n')
    .map((paragraph) => (
      <p key={paragraph}>
        {paragraph
          .split('**')
          .map((piece, index) =>
            index % 2 === 1 ? (
              <strong key={piece}>{withValues(piece, isPlain)}</strong>
            ) : (
              withValues(piece, isPlain)
            ),
          )}
      </p>
    ));
}
