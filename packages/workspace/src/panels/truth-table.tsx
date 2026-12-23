import type { PartDefinition, TruthTable } from '@livebench/catalog';
import type { Part } from '@livebench/document';
import { cellNames, currentRows, levelsOf } from '../live/logic.ts';
import { useLive } from './hooks.ts';

/** What a digital part does in every case, with a mark at the case it is in. */
export function TruthTableSection({
  part,
  definition,
  truth,
}: {
  part: Part;
  definition: PartDefinition;
  truth: TruthTable;
}) {
  const live = useLive();
  const levels = live ? levelsOf(live.readings, live.frame, part.id, definition) : new Map();
  const now = currentRows(truth, levels);
  const isOne = truth.units.length === 1;
  const hasEdge = truth.rows.some((_, row) => hasArrow(truth, row));
  const hasEither = truth.rows.some(({ inputs }) => inputs.includes('X'));
  return (
    <section>
      <h3 className="lb-section-title">Truth table</h3>
      <table className="ws-truth">
        <thead>
          <tr>
            {truth.inputs.map((name) => (
              <th key={name} scope="col">
                <PinName name={name} />
              </th>
            ))}
            {truth.results.map((name) => (
              <th key={name} scope="col" className="ws-truth-result">
                <PinName name={name} />
              </th>
            ))}
            {!isOne && <th scope="col">Now</th>}
          </tr>
        </thead>
        <tbody>
          {truth.rows.map(({ inputs, results }, index) => {
            const here = now.get(index);
            return (
              <tr key={[...inputs, ...results].join(' ')} aria-current={here ? 'true' : undefined}>
                {inputs.map((cell, column) => (
                  <td key={truth.inputs[column]} data-level={cell} title={cellNames[cell]}>
                    {cell}
                  </td>
                ))}
                {results.map((cell, column) => (
                  <td key={truth.results[column]} className="ws-truth-result" data-level={cell}>
                    <PinName name={cell} />
                  </td>
                ))}
                {!isOne && <td>{here?.map((name) => name.split(' ').at(-1)).join(' ')}</td>}
              </tr>
            );
          })}
        </tbody>
      </table>
      <p className="ws-truth-key">
        H is high, L is low{hasEither && ', X is either'}
        {hasEdge && ', and an arrow is the moment the clock changes'}.
        {[...now.keys()].some((row) => hasArrow(truth, row)) &&
          ' The marked row is what it does at the next edge.'}
        {!isOne && ` The last column shows which ${unitKind(truth)} is there now.`}
        {[...levels.values()].includes('?') &&
          ' An input marked ? is not connected, so its level is chance. Join it to ground or the supply.'}
        {levels.size === 0 && ' It needs its supply and a running simulation to show where it is.'}
      </p>
    </section>
  );
}

const hasArrow = ({ rows }: TruthTable, row: number): boolean =>
  rows[row]?.inputs.some((cell) => /[↑↓]/.test(cell)) ?? false;

const unitKind = ({ units }: TruthTable): string =>
  (units[0]?.name.split(' ')[0] ?? 'gate').toLowerCase();

/** A name with a line above it works while it is low. */
function PinName({ name }: { name: string }) {
  if (!name.startsWith('/')) return name;
  return (
    <span className="ws-low" title={`${name.slice(1)}, active while low`}>
      {name.slice(1)}
    </span>
  );
}
