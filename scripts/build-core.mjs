/**
 * Builds the native simulation core and puts it where the app looks for it.
 *
 *   node scripts/build-core.mjs [--target <rust target>]
 */
import { execFileSync } from 'node:child_process';
import { copyFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { parseArgs } from 'node:util';

const root = join(import.meta.dirname, '..');
const { values } = parseArgs({ options: { target: { type: 'string' } } });

const target = values.target ? ['--target', values.target] : [];
execFileSync('cargo', ['build', '--release', '--locked', '-p', 'bench-node', ...target], {
  cwd: root,
  stdio: 'inherit',
});

const isWindows = values.target?.includes('windows') ?? process.platform === 'win32';
const library = isWindows ? 'bench_node.dll' : 'libbench_node.so';
// The folder names are the values of ${os} in electron-builder.yml.
const folder = join(root, 'apps/desktop/build/core', isWindows ? 'win' : 'linux');
mkdirSync(folder, { recursive: true });
copyFileSync(
  join(root, 'target', values.target ?? '', 'release', library),
  join(folder, 'bench_core.node'),
);
