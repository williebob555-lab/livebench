/**
 * Prints what CHANGELOG.md says about a version. The app shows this text with the update.
 *
 *   node scripts/release-notes.mjs v0.2.0
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const version = process.argv[2]?.replace(/^v/, '');
const changelog = readFileSync(join(import.meta.dirname, '../CHANGELOG.md'), 'utf8');
const section = changelog.split(/^## /m).find((part) => part.split(/\s/, 1)[0] === version);
if (!section) throw new Error(`CHANGELOG.md has no section '## ${version}'`);
process.stdout.write(`${section.slice(section.indexOf('\n')).trim()}\n`);
