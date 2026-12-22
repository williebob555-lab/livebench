import { randomUUID } from 'node:crypto';
import { type FSWatcher, mkdirSync, watch } from 'node:fs';
import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { writeFileAtomic } from './json-file.ts';

const EXTENSION = '.json';
const CHANGE_DELAY_MS = 300;

/**
 * The main process side of `DeviceLogs`: `<root>/<kind>/<device>.json`. Every device only writes
 * its own file.
 */
export class DeviceLogFiles {
  readonly #device: string;
  readonly #onChange: () => void;
  #root: string;
  #writing: Promise<void> = Promise.resolve();
  readonly #watchers = new Map<string, FSWatcher>();
  #changed: NodeJS.Timeout | undefined;

  constructor(root: string, device: string, onChange: () => void) {
    this.#root = root;
    this.#device = device;
    this.#onChange = onChange;
  }

  /** Call when the user chooses another folder. */
  setRoot(root: string): void {
    if (root === this.#root) return;
    this.close();
    this.#root = root;
    this.#onChange();
  }

  async read(kind: string): Promise<{ own: string | null; others: string[] }> {
    const folder = this.#folder(kind);
    this.#watch(folder);
    const names = await readdir(folder).catch(() => [] as string[]);
    const own = `${this.#device}${EXTENSION}`;
    // A sync service may leave a "conflicted copy" beside a file. Reading it too loses nothing.
    const texts = await Promise.all(
      names
        .filter((name) => name.endsWith(EXTENSION) && name !== own)
        .map((name) => readFile(join(folder, name), 'utf8').catch(() => null)),
    );
    const ownText = await readFile(join(folder, own), 'utf8').catch((error) => {
      if (error.code === 'ENOENT') return null;
      // Treating an unreadable file as missing would replace it with an empty one.
      throw error;
    });
    return { own: ownText, others: texts.filter((text) => text !== null) };
  }

  write(kind: string, text: string): Promise<void> {
    const path = join(this.#folder(kind), `${this.#device}${EXTENSION}`);
    this.#writing = this.#writing.catch(() => {}).then(() => writeFileAtomic(path, text));
    return this.#writing;
  }

  async settled(): Promise<void> {
    await this.#writing.catch(() => {});
  }

  close(): void {
    clearTimeout(this.#changed);
    for (const watcher of this.#watchers.values()) watcher.close();
    this.#watchers.clear();
  }

  #folder(kind: string): string {
    if (!/^[\w -]+(\/[\w -]+)*$/.test(kind)) throw new Error(`'${kind}' is not a kind of log`);
    return join(this.#root, kind);
  }

  #watch(folder: string): void {
    if (this.#watchers.has(folder)) return;
    try {
      mkdirSync(folder, { recursive: true });
      const watcher = watch(folder, (_event, name) => {
        if (!name?.endsWith(EXTENSION) || name === `${this.#device}${EXTENSION}`) return;
        clearTimeout(this.#changed);
        this.#changed = setTimeout(this.#onChange, CHANGE_DELAY_MS);
      });
      watcher.on('error', () => {
        watcher.close();
        this.#watchers.delete(folder);
      });
      this.#watchers.set(folder, watcher);
    } catch (error) {
      console.warn('Changes from other devices will be seen at the next start', error);
    }
  }
}

/** A name for this installation that stays the same, and says nothing about its owner. */
export function deviceName(saved: unknown): string {
  return typeof saved === 'string' && /^[\w-]{8,}$/.test(saved) ? saved : randomUUID();
}
