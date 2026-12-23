import { mkdtemp, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test } from 'vitest';
import { JsonFile } from './json-file.ts';

const isNumber = (value: unknown): value is number => typeof value === 'number';

const newPath = async () => join(await mkdtemp(join(tmpdir(), 'livebench-json-')), 'file.json');

test('of a burst of changes the last one is on disk, and every caller is told', async () => {
  const path = await newPath();
  const file = new JsonFile(path, isNumber);
  await Promise.all(Array.from({ length: 200 }, (_, value) => file.write(value)));
  expect(await file.read()).toBe(199);
});

test('a value written while another is being saved is not lost', async () => {
  const path = await newPath();
  const file = new JsonFile(path, isNumber);
  const first = file.write(1);
  await Promise.resolve();
  file.write(2);
  await first;
  file.write(3);
  await file.settled();
  expect(await readFile(path, 'utf8')).toBe('3');
});

test('a write that fails does not stop the next one', async () => {
  const path = await newPath();
  const file = new JsonFile(join(path, '\0'), isNumber);
  await expect(file.write(1)).rejects.toThrow();
  await expect(file.write(2)).rejects.toThrow();
  await file.settled();
});
