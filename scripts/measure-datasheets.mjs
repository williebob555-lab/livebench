/**
 * Measures the simulated parts at the test conditions of their data sheets, and writes the results
 * and curves that the data sheets show. Run it after a change to a model or to a sheet:
 *
 *   node scripts/measure-datasheets.mjs [--check]
 *
 * With --check it writes nothing, and fails if the file is not up to date.
 */
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { catalog } from '../packages/catalog/src/index.ts';
import { isOnBench, sheets } from '../packages/datasheets/src/library.ts';

const root = join(import.meta.dirname, '..');
const file = join(root, 'packages/datasheets/src/measured.json');

const requests = sheets.flatMap((sheet) => {
  if (!isOnBench(sheet)) return [];
  const { simulation } = catalog.get(sheet.part.type);
  if (simulation.kind !== 'model') return [];
  const checks = sheet.characteristics.flatMap(({ check }) => check ?? []);
  return [{ id: sheet.id, model: simulation.model, part: sheet.part.preset ?? null, checks }];
});

const output = execFileSync(
  'cargo',
  ['run', '--release', '--quiet', '--locked', '-p', 'bench-engine', '--example', 'measure_parts'],
  { cwd: root, input: JSON.stringify(requests), maxBuffer: 1 << 26 },
);
const answers = JSON.parse(output.toString());
const lines = requests.map(
  ({ id }, index) => `${JSON.stringify(id)}:${JSON.stringify(answers[index])}`,
);
const text = `{\n${lines.join(',\n')}\n}\n`;

if (process.argv.includes('--check')) {
  if (readFileSync(file, 'utf8') !== text) {
    console.error('Out of date. Run: node scripts/measure-datasheets.mjs');
    process.exit(1);
  }
} else {
  writeFileSync(file, text);
}
