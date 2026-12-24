import {
  mkdir,
  mkdtemp,
  readdir,
  readFile,
  realpath,
  rename,
  rm,
  stat,
  utimes,
  writeFile,
} from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach, beforeEach, expect, test } from 'vitest';
import { BenchFolder } from './bench-folder.ts';
import { CircuitFiles } from './circuit-files.ts';
import { DeviceLogFiles } from './device-logs.ts';
import { FolderKeeper } from './folder-keeper.ts';

const DEVICE = 'this-device';
const PROGRESS = 'Campaign/Progress';

let place: string;
let root: string;
let open: { folder: BenchFolder; files: CircuitFiles; logs: DeviceLogFiles }[];
let saved: string;
let events: string[];

beforeEach(async () => {
  place = await realpath(await mkdtemp(join(tmpdir(), 'livebench-')));
  root = join(place, 'Sync/Electronics/LiveBench');
  open = [];
  events = [];
  await put(join(root, 'Circuits/Amp.livebench'), 'amp');
  await put(join(root, 'Campaign/Close the loop.livebench'), 'loop');
  await put(join(root, PROGRESS, `${DEVICE}.json`), 'progress');
});
afterEach(async () => {
  for (const { folder, files, logs } of open) {
    folder.close();
    files.close();
    logs.close();
  }
  await rm(place, { recursive: true });
});

async function put(path: string, text: string): Promise<void> {
  await mkdir(dirname(path), { recursive: true });
  await writeFile(path, text);
}

function start(chosen = root) {
  const folder = new BenchFolder(chosen, join(place, 'fallback'), () => events.push('announced'));
  const files = new CircuitFiles(join(place, 'data'), {
    used: () => {},
    replaced: () => {},
    sharedFolder: () => folder.root,
    isChallenge: (path) => folder.isChallenge(path),
  });
  const logs = new DeviceLogFiles(folder.root, DEVICE, () => {});
  open.push({ folder, files, logs });
  const keeper = new FolderKeeper({
    folder,
    files,
    logs,
    device: DEVICE,
    places: async () => [],
    onRoot: (path) => {
      saved = path;
      events.push('saved');
    },
    onChange: () => events.push('announced'),
  });
  return { folder, files, logs, keeper };
}

test('saves the choice of a folder before anything else hears of it', async () => {
  const { files, keeper } = start();
  const moved = files.moved.bind(files);
  files.moved = async (from, to) => {
    events.push('files moved');
    await moved(from, to);
  };
  await keeper.use(join(place, 'Sync'));
  expect(events).toEqual(['saved', 'files moved', 'announced']);
});

test('finds a folder that was moved while the app was closed', async () => {
  const { files } = start();
  await files.open(join(root, 'Circuits/Amp.livebench'));
  await files.keepRecovery({
    documentId: 'loop',
    title: 'Close the loop',
    path: join(root, 'Campaign/Close the loop.livebench'),
    text: 'unsaved',
    savedAt: 1,
  });

  // With the folder around it, as somebody would tidy up.
  await rename(join(place, 'Sync/Electronics'), join(place, 'Hobby'));
  const now = join(place, 'Hobby/LiveBench');
  const next = start();
  expect(await next.keeper.state()).toMatchObject({
    path: now,
    missing: false,
    moved: { from: root, to: now, byItself: true },
  });
  expect(saved).toBe(now);
  expect((await next.keeper.state()).moved).toBeNull();
  expect((await next.logs.read(PROGRESS)).own).toBe('progress');
  expect((await next.files.recent()).map(({ path }) => path)).toEqual([
    join(now, 'Circuits/Amp.livebench'),
  ]);
  expect(await next.files.recoverable()).toMatchObject([
    { path: join(now, 'Campaign/Close the loop.livebench'), text: 'unsaved' },
  ]);
});

test('saves the open circuit in the new place, and makes nothing in the old one', async () => {
  const { files, keeper } = start();
  const path = join(root, 'Campaign/Close the loop.livebench');
  await files.open(path);
  files.accept(path);
  await rename(root, join(place, 'LiveBench'));
  const present = await keeper.present(path);
  expect(present).toBe(join(place, 'LiveBench/Campaign/Close the loop.livebench'));
  expect((await files.save(present, 'more')).otherVersion).toBeNull();
  // The window may not know yet.
  expect(await keeper.present(path)).toBe(present);
  expect(await stat(root).catch(() => null)).toBeNull();
});

test('begins no new folder in the place of a lost one', async () => {
  const { keeper } = start();
  await rm(root, { recursive: true });
  expect(await keeper.state()).toMatchObject({ path: root, missing: true, found: null });
  await expect(keeper.mustBeThere()).rejects.toThrow('not where it was');
  expect(await stat(root).catch(() => null)).toBeNull();
  // Back again, for example with its drive.
  await put(join(root, 'Circuits/Amp.livebench'), 'amp');
  expect(await keeper.state()).toMatchObject({ missing: false, circuits: [{ name: 'Amp' }] });
});

test('asks when there are two possible places', async () => {
  const { keeper } = start();
  for (const name of ['One', 'Two']) {
    await put(join(place, name, 'LiveBench', PROGRESS, `${DEVICE}.json`), name);
  }
  await utimes(join(place, 'Two/LiveBench', PROGRESS, `${DEVICE}.json`), 9e9, 9e9);
  await rm(root, { recursive: true });
  const found = join(place, 'Two/LiveBench');
  expect(await keeper.state()).toMatchObject({ missing: true, found });
  await keeper.useFound();
  expect(await keeper.state()).toMatchObject({ path: found, missing: false, found: null });
});

test('offers the real folder instead of the empty one that 0.4.0 left in its old place', async () => {
  await rename(root, join(place, 'LiveBench'));
  await put(join(root, 'Campaign/Close the loop.livebench'), 'begun again');
  await put(join(root, PROGRESS, `${DEVICE}.json`), 'since then');
  const { keeper, logs } = start();
  const found = join(place, 'LiveBench');
  expect(await keeper.state()).toMatchObject({ path: root, missing: false, found });
  await keeper.useFound();
  // What was there before stays, and nothing is lost.
  const loop = 'Close the loop.livebench';
  expect(await readFile(join(found, 'Campaign', loop), 'utf8')).toBe('loop');
  expect(await readFile(join(found, 'Older versions', loop), 'utf8')).toBe('begun again');
  expect(await logs.read(PROGRESS)).toEqual({ own: 'progress', others: ['since then'] });
});

test('takes the newer version along, there and back again', async () => {
  const { keeper, folder } = start();
  const circuit = (text: string) => JSON.stringify({ id: 'amp', text });
  const first = join(root, 'Circuits/Amp.livebench');
  await put(first, circuit('one'));
  await utimes(first, 1000, 1000);
  await mkdir(join(place, 'Other'));
  await keeper.use(join(place, 'Other'));
  const second = join(place, 'Other/LiveBench/Circuits/Amp.livebench');
  expect(await readFile(second, 'utf8')).toBe(circuit('one'));
  await put(second, circuit('two'));
  await keeper.use(root);
  expect(await readFile(first, 'utf8')).toBe(circuit('two'));
  expect(await readdir(join(root, 'Circuits'))).toEqual(['Amp.livebench']);
  expect(await readdir(join(root, PROGRESS))).toEqual([`${DEVICE}.json`]);
  expect(await readFile(join(root, 'Older versions/Amp.livebench'), 'utf8')).toBe(circuit('one'));
  await expect(folder.choose(join(root, 'Circuits'))).rejects.toThrow('inside your present');
});
