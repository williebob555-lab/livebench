import type { LogicCell, PartDefinition, TruthTable } from '@livebench/catalog';
import type { Frame } from '@livebench/protocol';
import type { LiveReadings } from './readings.ts';

/** '?' is an input that nothing is connected to, so it picks up whatever is in the air. */
export type Level = 'H' | 'L' | '?';

/** Below this supply voltage a chip does nothing, and there are no levels to speak of. */
const ALIVE = 1;

/**
 * The level at every input and output of a digital part. Empty while it has no supply. Like the
 * inputs of the 74HC family, it takes half the supply as the border.
 */
export function levelsOf(
  readings: LiveReadings,
  frame: Frame,
  part: string,
  { terminals }: PartDefinition,
): ReadonlyMap<string, Level> {
  const at = (id: string | undefined) =>
    id === undefined ? undefined : readings.voltage(frame, readings.terminalNet(part, id))?.now;
  const ground = at(terminals.find(({ role }) => role === 'ground')?.id);
  const supply = at(terminals.find(({ role }) => role === 'supply')?.id);
  const levels = new Map<string, Level>();
  if (ground === undefined || supply === undefined || supply - ground < ALIVE) return levels;
  for (const { id, role } of terminals) {
    if (role !== 'input' && role !== 'output' && role !== 'both') continue;
    if (role === 'input' && readings.isOpen(part, id)) {
      levels.set(id, '?');
      continue;
    }
    const voltage = at(id);
    if (voltage !== undefined) levels.set(id, voltage > (supply + ground) / 2 ? 'H' : 'L');
  }
  return levels;
}

/** Which row of its table each gate or flip-flop in a part is in, by the index of the row. */
export function currentRows(
  { rows, units }: TruthTable,
  levels: ReadonlyMap<string, Level>,
): Map<number, string[]> {
  const current = new Map<number, string[]>();
  for (const { name, inputs } of units) {
    const now = inputs.map((id) => levels.get(id));
    if (now.includes(undefined)) continue;
    // A row with an arrow is one moment, which nobody could see. The part waits in another row.
    const row = rows.findIndex((candidate) =>
      candidate.inputs.every((cell, index) => cell === 'X' || cell === now[index]),
    );
    if (row >= 0) current.set(row, [...(current.get(row) ?? []), name]);
  }
  return current;
}

/** How a cell is read out loud. */
export const cellNames: Record<LogicCell, string> = {
  H: 'high',
  L: 'low',
  X: 'either',
  '↑': 'rises',
  '↓': 'falls',
};
