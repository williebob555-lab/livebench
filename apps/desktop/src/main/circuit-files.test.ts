import { mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, test } from 'vitest';
import { CircuitFiles, withCircuitExtension } from './circuit-files.ts';
import { Settings } from './settings.ts';

let folder: string;
let files: CircuitFiles;
beforeEach(async () => {
  folder = await mkdtemp(join(tmpdir(), 'livebench-'));
  files = new CircuitFiles(folder, () => {});
});
afterEach(() => rm(folder, { recursive: true }));

test('saves, reopens and lists recent files without duplicates', async () => {
  const path = join(folder, 'Amp.livebench');
  await files.save(path, 'one');
  await files.save(join(folder, 'Other.livebench'), 'x');
  await files.save(path, 'two');
  expect(await files.open(path)).toMatchObject({ name: 'Amp', text: 'two' });
  expect((await files.recent()).map((file) => file.name)).toEqual(['Amp', 'Other']);
  expect((await files.forget(path)).map((file) => file.name)).toEqual(['Other']);
  expect((await readdir(folder)).filter((name) => name.endsWith('.tmp'))).toEqual([]);
});

test('keeps recovery copies inside its own folder', async () => {
  const copy = { documentId: '../../escape', title: 'T', path: null, text: '{}', savedAt: 1 };
  await files.keepRecovery(copy);
  expect(await files.recoverable()).toEqual([copy]);
  expect(await readdir(join(folder, 'recovery'))).toHaveLength(1);
  await files.discardRecovery(copy.documentId);
  expect(await files.recoverable()).toEqual([]);
});

test('ignores damaged lists instead of failing', async () => {
  await writeFile(join(folder, 'recent.json'), '{ not json');
  expect(await files.recent()).toEqual([]);
});

test('settings keep the last of several quick changes', async () => {
  const path = join(folder, 'settings.json');
  const settings = new Settings(path);
  await settings.load();
  for (let value = 0; value < 20; value += 1) settings.set('a', value);
  await settings.settled();
  expect(JSON.parse(await readFile(path, 'utf8'))).toEqual({ a: 19 });
});

test('adds the extension only when it is missing', () => {
  expect(withCircuitExtension('/a/Amp')).toBe('/a/Amp.livebench');
  expect(withCircuitExtension('/a/Amp.LiveBench')).toBe('/a/Amp.LiveBench');
  expect(withCircuitExtension('/a/v1.2')).toBe('/a/v1.2.livebench');
});
