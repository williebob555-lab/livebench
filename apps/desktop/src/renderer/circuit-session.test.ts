import { createDocument, type DocumentStore } from '@livebench/document';
import { Observable } from '@livebench/ui';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import type { DesktopApi } from '../shared/api.ts';
import { CircuitSession } from './circuit-session.ts';

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

const wait = (time: number) => new Promise((resolve) => setTimeout(resolve, time));

/** A disk on which every write takes this many milliseconds. */
function openOn(writeTime: number) {
  const written: string[] = [];
  const files = {
    save: async ({ path }: { path: string | null }) => {
      await wait(writeTime);
      if (path) written.push(path);
      return path && { path, name: path, otherVersion: null };
    },
    openPath: async (path: string) => {
      const document = createDocument(path);
      const text = JSON.stringify({ ...document, campaign: { skill: path } });
      return { path, name: path, text };
    },
    accept: async () => {},
    recent: async () => [],
    keepRecovery: async () => {},
    discardRecovery: async () => {},
  };
  const folder = {
    choose: async () => {
      written.push('copying');
      await wait(1000);
      written.push('copied');
      const moved = { from: '/old', to: '/new', byItself: false };
      return { path: '/new', missing: false, circuits: [], found: null, moved };
    },
  };
  const circuit = new Observable<DocumentStore | null>(null);
  const session = new CircuitSession({ files, folder } as unknown as DesktopApi, circuit, () => {});
  const change = () =>
    circuit.get()?.edit('Change', (draft) => {
      draft.title = 'changed';
    });
  return { session, circuit, written, change };
}

test('a challenge saves itself', async () => {
  const { session, circuit, written, change } = openOn(10);
  await session.openPath('One');
  change();
  await vi.advanceTimersByTimeAsync(3000);
  expect(written).toEqual(['One']);
  expect(circuit.get()?.isModified()).toBe(false);
});

test('a save that ends late does not give its place to the next circuit', async () => {
  // Left at every moment around the one in which the challenge saves itself.
  for (const leftAfter of [0, 1500, 1900, 1990, 2000, 2050]) {
    const { session, written, change } = openOn(300);
    await session.openPath('One');
    change();
    await vi.advanceTimersByTimeAsync(leftAfter);
    const opened = session.create();
    await vi.advanceTimersByTimeAsync(5000);
    await opened;
    expect(session.path.get()).toBe(null);
    expect(written).toContain('One');
  }
});

test('nothing is written to the old folder once it is being copied', async () => {
  for (const changedAgainAfter of [0, 100, 299, 400, 1200]) {
    const { session, circuit, written, change } = openOn(300);
    await session.openPath('/old/One');
    change();
    const chosen = session.chooseFolder();
    await vi.advanceTimersByTimeAsync(changedAgainAfter);
    circuit.get()?.edit('Change again', (draft) => {
      draft.title = 'changed again';
    });
    const saved = session.save();
    await vi.advanceTimersByTimeAsync(5000);
    await Promise.all([chosen, saved]);
    const copying = written.indexOf('copying');
    expect(written.slice(0, copying)).toContain('/old/One');
    expect(written.slice(copying)).not.toContain('/old/One');
    expect(session.path.get()).toBe('/new/One');
    expect(written.at(-1)).toBe('/new/One');
    expect(circuit.get()?.isModified()).toBe(false);
  }
});
