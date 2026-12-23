import { type FSWatcher, watch } from 'node:fs';
import { readdir, readFile, rm } from 'node:fs/promises';
import { basename, dirname, extname, join } from 'node:path';
import { FILE_EXTENSION } from '@livebench/protocol';
import type { OpenedFile, RecentFile, RecoveryCopy, SavedFile } from '../shared/api.ts';
import { freePath } from './bench-folder.ts';
import { JsonFile, writeFileAtomic } from './json-file.ts';
import { fromStored, toStored } from './portable-paths.ts';

const MAX_RECENT = 12;
const CHANGE_DELAY_MS = 300;

const isRecentList = (value: unknown): value is RecentFile[] =>
  Array.isArray(value) &&
  value.every((item) => typeof item?.path === 'string' && typeof item?.openedAt === 'number');

const isRecovery = (value: unknown): value is RecoveryCopy =>
  typeof (value as RecoveryCopy | null)?.documentId === 'string' &&
  typeof (value as RecoveryCopy).text === 'string';

export const isCircuitPath = (path: string): boolean =>
  extname(path).toLowerCase() === `.${FILE_EXTENSION}`;

export const withCircuitExtension = (path: string): string =>
  isCircuitPath(path) ? path : `${path}.${FILE_EXTENSION}`;

const stem = (path: string): string => path.slice(0, path.length - extname(path).length);

function otherMark(): string {
  const now = new Date();
  const two = (value: number) => String(value).padStart(2, '0');
  const day = `${now.getFullYear()}-${two(now.getMonth() + 1)}-${two(now.getDate())}`;
  return `(other version ${day} ${two(now.getHours())}.${two(now.getMinutes())})`;
}

const displayName = (path: string): string => basename(path, extname(path));

export interface FileEvents {
  used(path: string): void;
  /** Something other than this app, such as a sync service, has replaced the open file. */
  replaced(path: string): void;
  /** The folder shared between devices, if there is one. */
  sharedFolder(): string | null;
}

/** Circuit files, the list of recent ones, and recovery copies of unsaved work. */
export class CircuitFiles {
  readonly #recent: JsonFile<RecentFile[]>;
  readonly #recoveryFolder: string;
  readonly #events: FileEvents;
  /** What the open file contained when this app last read or wrote it. */
  #open: { path: string; stored: string } | null = null;
  #watcher: FSWatcher | null = null;
  #changed: NodeJS.Timeout | undefined;

  constructor(dataFolder: string, events: FileEvents) {
    this.#recent = new JsonFile(join(dataFolder, 'recent.json'), isRecentList);
    this.#recoveryFolder = join(dataFolder, 'recovery');
    this.#events = events;
  }

  async open(path: string): Promise<OpenedFile> {
    const stored = await readFile(path, 'utf8');
    this.#follow(path, stored);
    await this.#remember(path);
    return { path, name: displayName(path), text: fromStored(stored, path) };
  }

  /**
   * If the file was replaced since it was opened, by another device for example, that version is
   * kept beside it. `replace` is for a file that the user has just chosen to replace.
   */
  async save(path: string, text: string, replace = false): Promise<SavedFile> {
    const stored = toStored(text, path, this.#events.sharedFolder());
    let otherVersion: string | null = null;
    if (!replace) {
      const found = await readFile(path, 'utf8').catch(() => null);
      // Recovered work has not read its file, so whatever is there now counts as another version.
      const known = this.#open?.path === path ? this.#open.stored : null;
      if (found !== null && found !== known && found !== stored) {
        otherVersion = await freePath(withCircuitExtension(`${stem(path)} ${otherMark()}`));
        await writeFileAtomic(otherVersion, found);
      }
    }
    // Before writing, so that the watcher recognises this version as ours.
    this.#follow(path, stored);
    await writeFileAtomic(path, stored);
    await this.#remember(path);
    return { path, name: displayName(path), otherVersion };
  }

  close(): void {
    clearTimeout(this.#changed);
    this.#watcher?.close();
    this.#watcher = null;
  }

  /** Watches the open file for versions from elsewhere. */
  #follow(path: string, stored: string): void {
    const isNew = this.#open?.path !== path;
    this.#open = { path, stored };
    if (!isNew && this.#watcher) return;
    this.close();
    try {
      // The folder and not the file, because replacing a file ends the watch on it.
      this.#watcher = watch(dirname(path), (_event, name) => {
        if (name !== basename(path)) return;
        clearTimeout(this.#changed);
        this.#changed = setTimeout(() => this.#compare(path), CHANGE_DELAY_MS);
      });
      this.#watcher.on('error', () => this.close());
    } catch {
      // The folder does not exist yet. Saving still compares the versions.
    }
  }

  async #compare(path: string): Promise<void> {
    const found = await readFile(path, 'utf8').catch(() => null);
    if (found === null || this.#open?.path !== path || this.#open.stored === found) return;
    this.#events.replaced(path);
  }

  async recent(): Promise<RecentFile[]> {
    return (await this.#recent.read()) ?? [];
  }

  async forget(path: string): Promise<RecentFile[]> {
    const rest = (await this.recent()).filter((file) => file.path !== path);
    await this.#recent.write(rest);
    return rest;
  }

  async #remember(path: string): Promise<void> {
    const entry = {
      path,
      name: displayName(path),
      folder: dirname(path),
      openedAt: Date.now(),
    };
    const others = (await this.recent()).filter((file) => file.path !== path);
    await this.#recent.write([entry, ...others].slice(0, MAX_RECENT));
    this.#events.used(path);
  }

  async keepRecovery(copy: RecoveryCopy): Promise<void> {
    await writeFileAtomic(this.#recoveryPath(copy.documentId), JSON.stringify(copy));
  }

  async discardRecovery(documentId: string): Promise<void> {
    await rm(this.#recoveryPath(documentId), { force: true });
  }

  async recoverable(): Promise<RecoveryCopy[]> {
    const names = await readdir(this.#recoveryFolder).catch(() => []);
    const copies = await Promise.all(
      names
        .filter((name) => name.endsWith('.json'))
        .map((name) => new JsonFile(join(this.#recoveryFolder, name), isRecovery).read()),
    );
    return copies.filter((copy) => copy !== null).sort((a, b) => b.savedAt - a.savedAt);
  }

  #recoveryPath(documentId: string): string {
    // Ids come from files, so they must not be able to name another folder.
    return join(this.#recoveryFolder, `${documentId.replace(/[^\w-]/g, '_')}.json`);
  }
}
