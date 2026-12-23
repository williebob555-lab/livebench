import type { AudioStatus } from '@livebench/protocol';
import { expect, test } from 'vitest';
import { Shuffle, sortTracks } from './library.ts';
import { sceneFor, usesSound } from './music.ts';

const file = (name: string) => ({ name, url: name, own: true });
const files = (...names: string[]) => sortTracks(names.map(file));

test('names say where a track is played', () => {
  const { tracks, unused } = files(
    'Main menu.wav',
    'workspace.night.flac',
    'Workspace 2.wav',
    'x.wav',
  );
  expect(tracks.menu.map(({ title }) => title)).toEqual(['Main menu']);
  expect(tracks.workspace.map(({ title }) => title)).toEqual(['workspace.night', 'Workspace 2']);
  expect(unused).toEqual(['x.wav']);
});

test('plays every track before one comes again, and never the same twice in a row', () => {
  const { workspace } = files('Workspace 1.wav', 'Workspace 2.wav', 'Workspace 3.wav').tracks;
  for (const random of [() => 0, () => 0.99, Math.random]) {
    const shuffle = new Shuffle(random);
    const order = Array.from({ length: 9 }, () => shuffle.next(workspace)?.title);
    expect(new Set(order.slice(0, 3)).size).toBe(3);
    expect(order.some((title, i) => title === order[i + 1])).toBe(false);
  }
});

test('repeats the only track, and has nothing without one', () => {
  const [only] = files('Menu.wav').tracks.menu;
  const shuffle = new Shuffle();
  expect([shuffle.next([only as never]), shuffle.next([only as never])]).toEqual([only, only]);
  expect(shuffle.next([])).toBeNull();
});

test('the campaign has its own music only if there is some', () => {
  const some = files('Menu.wav', 'Workspace.wav');
  const all = files('Menu.wav', 'Workspace.wav', 'Campaign.wav');
  expect(sceneFor({ circuit: false, screen: false }, all)).toBe('menu');
  expect(sceneFor({ circuit: true, screen: false }, all)).toBe('workspace');
  expect(sceneFor({ circuit: true, screen: true }, all)).toBe('campaign');
  expect(sceneFor({ circuit: false, screen: true }, some)).toBe('menu');
  expect(sceneFor({ circuit: true, screen: false }, files('Menu.wav'))).toBeNull();
});

test('makes room for sound that is really used', () => {
  const status = (output: string, input: string) =>
    ({ output: { state: output }, input: { state: input } }) as AudioStatus;
  const paused = { hasSpeaker: true, timeRuns: false };
  expect(usesSound(null, paused)).toBe(false);
  expect(usesSound(status('running', 'closed'), paused)).toBe(false);
  expect(usesSound(status('running', 'closed'), { ...paused, timeRuns: true })).toBe(true);
  expect(usesSound(status('closed', 'running'), paused)).toBe(true);
  // The test sound.
  expect(usesSound(status('running', 'closed'), { hasSpeaker: false, timeRuns: false })).toBe(true);
});
