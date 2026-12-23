import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, test } from 'vitest';
import { MusicLibrary, parseRange } from './music.ts';

let place: string;
let library: MusicLibrary;

beforeEach(async () => {
  place = await mkdtemp(join(tmpdir(), 'livebench-'));
  await mkdir(join(place, 'app'));
  library = new MusicLibrary(join(place, 'app'), () => join(place, 'LiveBench'));
  await library.prepare();
});
afterEach(() => rm(place, { recursive: true }));

const inApp = (name: string, text = 'app') => writeFile(join(place, 'app', name), text);
const inFolder = (name: string, text = 'own') => writeFile(join(library.folder, name), text);
const get = (url: string, headers: Record<string, string> = {}) =>
  library.serve(new Request(url, { headers }));

test('lists recordings only, and prefers those of the user', async () => {
  await inApp('Menu.ogg');
  await inApp('Workspace 10.ogg');
  await inApp('Workspace 2.ogg');
  await inApp('README.md');
  await inFolder('menu.wav');
  await inFolder('Half synced.wav', '');
  const files = await library.list();
  expect(files.map(({ name, own }) => [name, own])).toEqual([
    ['menu.wav', true],
    ['Workspace 2.ogg', false],
    ['Workspace 10.ogg', false],
  ]);
});

test('has nothing without the folders', async () => {
  const nowhere = new MusicLibrary(join(place, 'no'), () => join(place, 'none'));
  expect(await nowhere.list()).toEqual([]);
});

test('sends a recording, or the part that is asked for', async () => {
  await inFolder('Work & play #1.wav', '0123456789');
  const [file] = await library.list();
  const whole = await get(file?.url ?? '');
  expect(whole.status).toBe(200);
  expect(await whole.text()).toBe('0123456789');
  const part = await get(file?.url ?? '', { range: 'bytes=4-' });
  expect(part.status).toBe(206);
  expect(part.headers.get('content-range')).toBe('bytes 4-9/10');
  expect(await part.text()).toBe('456789');
  expect((await get(file?.url ?? '', { range: 'bytes=10-' })).status).toBe(416);
});

test('sends nothing else', async () => {
  await writeFile(join(place, 'secret.wav'), 'secret');
  await inApp('README.md');
  for (const name of ['..%2Fsecret.wav', '..%5Csecret.wav', 'README.md', 'missing.wav', '']) {
    expect((await get(`livebench-music://app/${name}`)).status).toBe(404);
  }
});

test('reads ranges', () => {
  expect(parseRange(null, 10)).toBeNull();
  expect(parseRange('bytes=2-5', 10)).toEqual({ start: 2, end: 5 });
  expect(parseRange('bytes=2-99', 10)).toEqual({ start: 2, end: 9 });
});
