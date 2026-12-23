import { join } from 'node:path';
import { catalog } from '@livebench/catalog';
import { createDocument, parseDocument, serializeDocument } from '@livebench/document';
import { expect, test } from 'vitest';
import { fromStored, toStored } from './portable-paths.ts';

const player = catalog.all().find((part) => part.params.some((param) => param.kind === 'file'));
const param = player?.params.find((candidate) => candidate.kind === 'file')?.id ?? '';

function circuit(recording: string): string {
  const document = createDocument('Test');
  const part = {
    id: 'p',
    type: player?.type ?? '',
    name: 'P1',
    at: { x: 0, y: 0 },
    rotation: 0,
    mirrored: false,
    params: { [param]: recording },
  } as const;
  return serializeDocument({ ...document, parts: { p: part } });
}
const recording = (text: string) => parseDocument(text).parts.p?.params[param];

const root = join('/home/a/Sync/LiveBench');
const file = join(root, 'Circuits/Amp.livebench');

test('a recording in the shared folder is found on a device with another path', () => {
  const stored = toStored(circuit(join(root, 'Recordings/song.wav')), file, root);
  expect(recording(stored)).toBe('../Recordings/song.wav');
  const elsewhere = '/run/media/b/LiveBench/Circuits/Amp.livebench';
  expect(recording(fromStored(stored, elsewhere))).toBe(
    join('/run/media/b/LiveBench/Recordings/song.wav'),
  );
});

test('a recording elsewhere keeps its path, also one from another system', () => {
  expect(recording(toStored(circuit('/music/song.wav'), file, root))).toBe('/music/song.wav');
  const windows = 'C:\\Users\\a\\song.wav';
  expect(recording(fromStored(circuit(windows), file))).toBe(windows);
});

test('leaves files that it cannot read as they are', () => {
  expect(toStored('{ broken', file, root)).toBe('{ broken');
});
