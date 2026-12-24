import type { ReactNode } from 'react';

/**
 * Formulas are written as 'V_out = V_in × {R_2|R_1 + R_2}': an index follows '_', {above|below} is a
 * fraction, and [brackets] mark what has just been put in.
 */
export function MathText({ source }: { source: string }) {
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
      } else {
        const [piece = ''] = /^(?:[A-Z]_\w+| [=+−×] |[^{}|[\]])/.exec(source.slice(at)) ?? [];
        if (!piece) throw new Error(`Cannot read "${source.slice(at)}" in "${source}"`);
        at += piece.length;
        // After a number, V is volts.
        const isName =
          piece.includes('_') || (/[VIR]/.test(piece) && !/\d $/.test(source.slice(0, key)));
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
  text.replace(/(\d) (?=[mkµ]?(?:V|A|Ω)(?![a-z]))/g, '$1\u00a0');

const withNames = (text: string): ReactNode[] =>
  text.split(/(?<![\p{L}\d_\u00a0])([A-Z]_[a-zA-Z\d]+|[VIR](?![\p{L}\d_]))/u).map((piece, index) =>
    // Pieces of a fixed text never change places.
    index % 2 === 1 ? <Name key={`${index} ${piece}`} name={piece} /> : piece,
  );

/** One line of text. */
export const Inline = ({ text }: { text: string }) => withNames(keepUnits(text));

/** Paragraphs separated by blank lines, with **key terms** in bold. */
export function Prose({ text }: { text: string }) {
  return keepUnits(text)
    .split('\n\n')
    .map((paragraph) => (
      <p key={paragraph}>
        {paragraph
          .split('**')
          .map((piece, index) =>
            index % 2 === 1 ? <strong key={piece}>{withNames(piece)}</strong> : withNames(piece),
          )}
      </p>
    ));
}
