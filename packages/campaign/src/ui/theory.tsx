import { parseFormula } from '../model/formula.ts';
import type { TheoryStep } from '../model/types.ts';
import { Typeset, Working } from './formula.tsx';
import { keepUnits, Prose } from './text.tsx';

/** More about a step of the way through a challenge, for those who want to know. */
export function Background({ step }: { step: TheoryStep }) {
  return (
    <details className="challenge-lesson">
      <summary>More about this</summary>
      <div className="step">
        <Theory step={step} />
        <Prose text={step.use} />
      </div>
    </details>
  );
}

/** What a part is for, and the law behind it. */
function Theory({ step: { purpose, law, table } }: { step: TheoryStep }) {
  return (
    <>
      <Prose text={purpose} />
      {law && (
        <figure className="step-law">
          <figcaption>{law.name}</figcaption>
          <Law source={law.formula} />
        </figure>
      )}
      {table && (
        <table>
          <thead>
            <tr>
              {table.head.map((text) => (
                <th key={text}>{text}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {table.rows.map((row) => (
              <tr key={row.join()}>
                {row.map((text, column) => (
                  <td key={table.head[column]}>{keepUnits(text)}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </>
  );
}

function Law({ source }: { source: string }) {
  const { result, expression } = parseFormula(source);
  return (
    <Working result={result} lines={[<Typeset key="law" of={expression} />]} spoken={source} />
  );
}
