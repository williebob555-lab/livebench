import type { LogicCell, TruthTable } from './types.ts';

// Truth tables, written the way data sheets do.

type Unit = TruthTable['units'][number];

/** Every combination of two inputs, or of one. */
export function gateTable(high: (inputs: boolean[]) => boolean, units: Unit[]): TruthTable {
  const count = units[0]?.inputs.length ?? 0;
  const names = [...'ABCDEFGH'].slice(0, count);
  const rows = Array.from({ length: 2 ** count }, (_, number) => {
    const inputs = names.map((_, index) => ((number >> (count - 1 - index)) & 1) === 1);
    return { inputs: inputs.map(cell), results: [cell(high(inputs))] };
  });
  return { inputs: names, results: ['Y'], rows, units };
}

/** For gates with many inputs: all of them high, or any one of them low. */
export function wideGateTable(allHigh: LogicCell, anyLow: LogicCell, units: Unit[]): TruthTable {
  const count = units[0]?.inputs.length ?? 0;
  const names = [...'ABCDEFGH'].slice(0, count);
  return {
    inputs: names,
    results: ['Y'],
    rows: [
      { inputs: names.map((): LogicCell => 'H'), results: [allHigh] },
      ...names.map((_, low) => ({
        inputs: names.map((_, index): LogicCell => (index === low ? 'L' : 'X')),
        results: [anyLow],
      })),
    ],
    units,
  };
}

/** Rows as text: 'H L ↑ | loads A to D'. Columns after the bar are results, split by commas. */
export function table(
  inputs: string,
  results: string,
  rows: readonly string[],
  units: Unit[],
): TruthTable {
  return {
    inputs: inputs.split(' '),
    results: results.split(', '),
    rows: rows.map((row) => {
      const [before = '', after = ''] = row.split(' | ');
      return { inputs: before.split(' ') as LogicCell[], results: after.split(', ') };
    }),
    units,
  };
}

const cell = (high: boolean): LogicCell => (high ? 'H' : 'L');
