import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { CircuitFiles, withCircuitExtension } from './circuit-files.ts';
import { Settings } from './settings.ts';

let folder: string;
let files: CircuitFiles;
const replaced = vi.fn();
const events = {
  used: () => {},
  replaced,
  sharedFolder: () => null,
  isChallenge: (path: string) => path.includes('Campaign'),
};
beforeEach(async () => {
  folder = await mkdtemp(join(tmpdir(), 'livebench-'));
  files = new CircuitFiles(folder, events);
});
afterEach(async () => {
  files.close();
  replaced.mockClear();
  await rm(folder, { recursive: true });
});

test('challenges stay out of the recent files', async () => {
  await files.save(join(folder, 'Campaign', 'Close the loop.livebench'), 'one');
  await files.save(join(folder, 'Amp.livebench'), 'two');
  expect((await files.recent()).map((file) => file.name)).toEqual(['Amp']);
});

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

test('keeps the version that another device saved in the meantime', async () => {
  const path = join(folder, 'Amp.livebench');
  await writeFile(path, 'before');
  await files.open(path);
  files.accept(path);
  expect((await files.save(path, 'mine')).otherVersion).toBeNull();
  expect((await files.save(path, 'mine again')).otherVersion).toBeNull();
  await writeFile(path, 'theirs');
  await vi.waitFor(() => expect(replaced).toHaveBeenCalledWith(path), 3000);
  const { otherVersion } = await files.save(path, 'mine, newer');
  expect(otherVersion).toContain('Amp (other version ');
  expect(await readFile(otherVersion ?? '', 'utf8')).toBe('theirs');
  expect(await readFile(path, 'utf8')).toBe('mine, newer');
});

test('recovered work does not replace a file unseen', async () => {
  const path = join(folder, 'Amp.livebench');
  await writeFile(path, 'saved elsewhere');
  const { otherVersion } = await files.save(path, 'recovered');
  expect(await readFile(otherVersion ?? '', 'utf8')).toBe('saved elsewhere');
});

test('a file that the user chose to replace is replaced', async () => {
  const path = join(folder, 'Amp.livebench');
  await writeFile(path, 'old');
  expect((await files.save(path, 'new', true)).otherVersion).toBeNull();
});

test('a version that the window could not read is kept when saving', async () => {
  const path = join(folder, 'Amp.livebench');
  await files.save(path, 'mine');
  await writeFile(path, 'from a newer app');
  await files.open(path);
  const { otherVersion } = await files.save(path, 'mine, newer');
  expect(await readFile(otherVersion ?? '', 'utf8')).toBe('from a newer app');
});

test('saving quickly again and again makes no other version', async () => {
  const path = join(folder, 'Amp.livebench');
  const saves = Array.from({ length: 12 }, (_, i) => files.save(path, `version ${i}`));
  expect((await Promise.all(saves)).every((saved) => saved.otherVersion === null)).toBe(true);
  expect(await readFile(path, 'utf8')).toBe('version 11');
  await new Promise((resolve) => setTimeout(resolve, 500));
  expect(replaced).not.toHaveBeenCalled();
});

test('a save that failed can be repeated', async () => {
  const path = join(folder, 'Amp.livebench');
  await files.save(path, 'before');
  // Something in the way makes replacing the file fail.
  await rm(path);
  await mkdir(path);
  await expect(files.save(path, 'after')).rejects.toThrow();
  await rm(path, { recursive: true });
  await writeFile(path, 'before');
  expect((await files.save(path, 'after')).otherVersion).toBeNull();
});

test('keeps recovery copies inside its own folder', async () => {
  const copy = { documentId: '../../escape', title: 'T', path: null, text: '{}', savedAt: 1 };
  await files.keepRecovery(copy);
  await files.discardRecovery(copy.documentId);
  expect(await files.recoverable()).toEqual([]);
  await files.keepRecovery(copy);
  expect(await readdir(join(folder, 'recovery'))).toHaveLength(1);
  const [work] = await files.recoverable();
  expect(work).toMatchObject(copy);
  await files.dropRecovery(work?.key ?? '');
  expect(await files.recoverable()).toEqual([]);
});

test('work from before a crash survives new work on the same circuit', async () => {
  const copy = { documentId: 'amp', title: 'T', path: null, text: 'lost', savedAt: 1 };
  await files.keepRecovery(copy);
  const [work] = await files.recoverable();
  await files.keepRecovery({ ...copy, text: 'a small edit', savedAt: 2 });
  await files.discardRecovery('amp');
  expect(await files.recoverable()).toEqual([work]);

  await files.claimRecovery(work as NonNullable<typeof work>);
  await files.discardRecovery('amp');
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
