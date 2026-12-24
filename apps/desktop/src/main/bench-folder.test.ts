import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { BenchFolder } from './bench-folder.ts';

let place: string;
let shared: string;
let folder: BenchFolder;
const changed = vi.fn();

beforeEach(async () => {
  place = await mkdtemp(join(tmpdir(), 'livebench-'));
  shared = join(place, 'Electronics');
  await mkdir(shared);
  folder = new BenchFolder(null, join(place, 'fallback'), changed);
});
afterEach(async () => {
  folder.close();
  changed.mockClear();
  await rm(place, { recursive: true });
});

const circuit = (id: string) => JSON.stringify({ id });
const inCircuits = (name: string) => join(folder.root, 'Circuits', name);

test('makes its folder inside the chosen one, and recognises it on the next device', async () => {
  const root = await folder.choose(shared);
  expect(root).toBe(join(shared, 'LiveBench'));
  expect(await folder.choose(shared)).toBe(root);
  expect(await folder.choose(root)).toBe(root);
  expect(await readdir(shared)).toEqual(['LiveBench']);
});

test('brings campaign progress along without replacing what is there', async () => {
  const old = join(place, 'fallback/Campaign/Progress');
  const target = join(shared, 'LiveBench/Campaign/Progress');
  await mkdir(old, { recursive: true });
  await mkdir(target, { recursive: true });
  await writeFile(join(old, 'laptop.jsonl'), 'here');
  await writeFile(join(target, 'laptop.jsonl'), 'there');
  await folder.choose(shared);
  expect(await readFile(join(target, 'laptop.jsonl'), 'utf8')).toBe('there');
  expect(await readFile(join(target, 'laptop 2.jsonl'), 'utf8')).toBe('here');
  expect(await readdir(old)).toEqual(['laptop.jsonl']);
});

test('leaves files behind that are still being written', async () => {
  const old = join(place, 'fallback/Campaign');
  await mkdir(old, { recursive: true });
  await writeFile(join(old, 'One.livebench'), circuit('one'));
  await writeFile(join(old, 'One.livebench.0a1b2c3d.tmp'), circuit('half'));
  const root = await folder.choose(shared);
  expect(await readdir(join(root, 'Campaign'))).toEqual(['One.livebench']);
});

test('lists a challenge only while there are two versions of it', async () => {
  const challenges = join(await folder.choose(shared), 'Campaign/Circuits');
  await mkdir(challenges, { recursive: true });
  await writeFile(join(challenges, 'Divider.livebench'), circuit('a'));
  await writeFile(join(challenges, 'Mixer.livebench'), circuit('b'));
  await writeFile(
    join(challenges, 'Mixer (other version 2026-12-23 08.00).livebench'),
    circuit('b'),
  );
  const { circuits } = await folder.state();
  expect(circuits).toHaveLength(1);
  expect(circuits[0]).toMatchObject({ name: 'Mixer', otherVersions: [{}] });
});

test('puts the versions of a sync conflict together, and only those', async () => {
  await folder.choose(shared);
  const files = {
    'Amp.livebench': circuit('amp'),
    'Amp (other version 2026-12-22 21.30).livebench': circuit('amp'),
    'Amp (conflicted copy 2026-12-22).livebench': circuit('amp'),
    'Amp.sync-conflict-20261222-213000-ABCDEFG.livebench': circuit('amp'),
    'Amp-LAPTOP.livebench': circuit('amp'),
    'Amp (1).livebench': circuit('another'),
    'Amp two.livebench': circuit('two'),
  };
  for (const [name, text] of Object.entries(files)) await writeFile(inCircuits(name), text);
  const { circuits } = await folder.state();
  const found = Object.fromEntries(circuits.map((c) => [c.name, c.otherVersions.length]));
  expect(found).toEqual({ Amp: 4, 'Amp (1)': 0, 'Amp two': 0 });
});

test('setting a version aside keeps it, also when that name is taken', async () => {
  await folder.choose(shared);
  for (const text of ['first', 'second']) {
    await writeFile(inCircuits('Amp.livebench'), text);
    await folder.setAside(inCircuits('Amp.livebench'));
  }
  const older = join(folder.root, 'Older versions');
  expect(await readFile(join(older, 'Amp.livebench'), 'utf8')).toBe('first');
  expect(await readFile(join(older, 'Amp 2.livebench'), 'utf8')).toBe('second');
  expect((await folder.state()).circuits).toEqual([]);
});

test('puts away the challenges of earlier runs, and nothing else', async () => {
  await folder.choose(shared);
  const campaign = join(folder.root, 'Campaign');
  await mkdir(join(campaign, 'Progress'), { recursive: true });
  const challenge = (run?: number) => JSON.stringify({ id: 'c', campaign: { skill: 's', run } });
  const files = {
    [join(campaign, 'Old.livebench')]: challenge(),
    [join(campaign, 'New.livebench')]: challenge(1),
    [join(campaign, 'My own.livebench')]: circuit('mine'),
    [join(campaign, 'Progress/laptop.json')]: '{}',
    [inCircuits('Copy of a challenge.livebench')]: challenge(),
  };
  for (const [path, text] of Object.entries(files)) await writeFile(path, text);
  await folder.retireChallenges(1);
  expect((await readdir(campaign)).sort()).toEqual([
    'My own.livebench',
    'New.livebench',
    'Progress',
  ]);
  expect(await readdir(join(campaign, 'Progress'))).toEqual(['laptop.json']);
  expect(await readdir(join(folder.root, 'Circuits'))).toHaveLength(1);
  expect(await readdir(join(folder.root, 'Older versions'))).toEqual(['Old.livebench']);
});

test('does not touch files outside the folder, or replace one by renaming', async () => {
  await folder.choose(shared);
  const outside = join(place, 'Private.livebench');
  await writeFile(outside, 'x');
  await expect(folder.setAside(outside)).rejects.toThrow('not a circuit');
  await expect(folder.setAside(`${folder.root}/../../Private.livebench`)).rejects.toThrow();
  await writeFile(inCircuits('A.livebench'), 'a');
  await writeFile(inCircuits('B.livebench'), 'b');
  await expect(folder.rename(inCircuits('A.livebench'), inCircuits('B.livebench'))).rejects.toThrow(
    'already is a file',
  );
});

test('says when the folder cannot be reached, and notices new files', async () => {
  await folder.choose(shared);
  changed.mockClear();
  await writeFile(inCircuits('New.livebench'), circuit('new'));
  await vi.waitFor(() => expect(changed).toHaveBeenCalled(), 3000);
  await rm(folder.root, { recursive: true });
  expect(await folder.state()).toMatchObject({ missing: true });
});
