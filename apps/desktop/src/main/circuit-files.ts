import { randomUUID } from 'node:crypto';
import { type FSWatcher, watch } from 'node:fs';
import { readdir, readFile, rename, rm, stat } from 'node:fs/promises';
import { basename, dirname, extname, join } from 'node:path';
import { FILE_EXTENSION } from '@livebench/protocol';
import type {
  OpenedFile,
  RecentFile,
  RecoverableWork,
  RecoveryCopy,
  SavedFile,
} from '../shared/api.ts';
import { freePath } from './bench-folder.ts';
import { JsonFile, writeFileAtomic } from './json-file.ts';
import { afterMove, fromStored, toStored, withMovedFiles } from './portable-paths.ts';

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
  /** Challenges are opened from the campaign, and not from the list of recent files. */
  isChallenge(path: string): boolean;
}

interface Version {
  path: string;
  stored: string;
}

/** Circuit files, the list of recent ones, and recovery copies of unsaved work. */
export class CircuitFiles {
  readonly #recent: JsonFile<RecentFile[]>;
  readonly #recoveryFolder: string;
  readonly #events: FileEvents;
  /** What the open file contained when the window last took it over, or this app last wrote it. */
  #open: Version | null = null;
  /** Read, but not yet taken over by the window. */
  #offered: Version | null = null;
  /** What is being written now. */
  #writing: string | null = null;
  #saving: Promise<unknown> = Promise.resolve();
  /** Folders that have moved while the open circuit may know files by their old paths. */
  #moves: { from: string; to: string }[] = [];
  /** Tells the recovery copies of the present window from those of earlier ones. */
  #run = randomUUID().slice(0, 8);
  #watcher: FSWatcher | null = null;
  #changed: NodeJS.Timeout | undefined;

  constructor(dataFolder: string, events: FileEvents) {
    this.#recent = new JsonFile(join(dataFolder, 'recent.json'), isRecentList);
    this.#recoveryFolder = join(dataFolder, 'recovery');
    this.#events = events;
  }

  /** The window has to `accept` the file once it could make sense of it. */
  async open(path: string): Promise<OpenedFile> {
    const stored = await readFile(path, 'utf8');
    this.#offered = { path, stored };
    await this.#remember(path);
    return { path, name: displayName(path), text: fromStored(stored, path) };
  }

  /**
   * From now on, saving replaces the version that was opened last. Without this, a version that the
   * window cannot read, such as one from a newer app, still counts as somebody else's.
   */
  accept(path: string): void {
    if (this.#offered?.path !== path) return;
    this.#follow(this.#offered);
    this.#offered = null;
  }

  /**
   * If the file was replaced since it was opened, by another device for example, that version is
   * kept beside it. `replace` is for a file that the user has just chosen to replace.
   */
  save(path: string, text: string, replace = false): Promise<SavedFile> {
    // One after the other, or the second would take the first for a version from elsewhere.
    const saved = this.#saving.catch(() => {}).then(() => this.#save(path, text, replace));
    this.#saving = saved;
    return saved;
  }

  async #save(path: string, text: string, replace: boolean): Promise<SavedFile> {
    const current = this.#moves.reduce((old, { from, to }) => withMovedFiles(old, from, to), text);
    const stored = toStored(current, path, this.#events.sharedFolder());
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
    this.#writing = stored;
    try {
      await writeFileAtomic(path, stored);
      this.#follow({ path, stored });
    } finally {
      this.#writing = null;
    }
    await this.#remember(path);
    return { path, name: displayName(path), otherVersion };
  }

  /** The LiveBench folder is at `to` now, with what was in it. */
  async moved(from: string, to: string): Promise<void> {
    await this.#saving.catch(() => {});
    // Back in a former place, the earlier moves would lead away from it.
    this.#moves = [...this.#moves.filter((move) => move.from !== to), { from, to }];
    if (this.#open) this.#follow({ ...this.#open, path: afterMove(this.#open.path, from, to) });

    const recent = await this.recent();
    const present = await Promise.all(
      recent.map(async (file) => {
        const path = afterMove(file.path, from, to);
        const isThere = path !== file.path && (await stat(path).catch(() => null));
        return isThere ? { ...file, path, folder: dirname(path) } : file;
      }),
    );
    // Moving back can bring two entries of one file together.
    await this.#recent.write(
      present.filter(({ path }, index) => present.findIndex((f) => f.path === path) === index),
    );

    for (const name of await readdir(this.#recoveryFolder).catch(() => [])) {
      if (!name.endsWith('.json')) continue;
      const file = new JsonFile(join(this.#recoveryFolder, name), isRecovery);
      const copy = await file.read();
      if (!copy) continue;
      const path = copy.path && afterMove(copy.path, from, to);
      await file.write({ ...copy, path, text: withMovedFiles(copy.text, from, to) });
    }
  }

  close(): void {
    clearTimeout(this.#changed);
    this.#watcher?.close();
    this.#watcher = null;
  }

  /** Watches the open file for versions from elsewhere. */
  #follow(version: Version): void {
    const { path } = version;
    const isNew = this.#open?.path !== path;
    this.#open = version;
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
    if (found === null || this.#open?.path !== path) return;
    if (found === this.#open.stored || found === this.#writing) return;
    this.#events.replaced(path);
  }

  async recent(): Promise<RecentFile[]> {
    const files = (await this.#recent.read()) ?? [];
    return files.filter(({ path }) => !this.#events.isChallenge(path));
  }

  async forget(path: string): Promise<RecentFile[]> {
    const rest = (await this.recent()).filter((file) => file.path !== path);
    await this.#recent.write(rest);
    return rest;
  }

  async #remember(path: string): Promise<void> {
    if (this.#events.isChallenge(path)) return;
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

  /**
   * Unsaved work that an earlier window left behind. It stays apart from the copies that are kept
   * from now on, even those of the same circuit, until it is claimed or dropped.
   */
  async recoverable(): Promise<RecoverableWork[]> {
    this.#run = randomUUID().slice(0, 8);
    const names = await readdir(this.#recoveryFolder).catch(() => []);
    const copies = await Promise.all(
      names
        .filter((name) => name.endsWith('.json'))
        .map(async (key) => {
          const copy = await new JsonFile(join(this.#recoveryFolder, key), isRecovery).read();
          return copy && { ...copy, key };
        }),
    );
    return copies.filter((copy) => copy !== null).sort((a, b) => b.savedAt - a.savedAt);
  }

  /** The window goes on with this work, so its copy is replaced and discarded like any other. */
  async claimRecovery(work: RecoverableWork): Promise<void> {
    await rename(this.#keptPath(work.key), this.#recoveryPath(work.documentId));
  }

  async dropRecovery(key: string): Promise<void> {
    await rm(this.#keptPath(key), { force: true });
  }

  #recoveryPath(documentId: string): string {
    // Ids come from files, so they must not be able to name another folder.
    return join(this.#recoveryFolder, `${documentId.replace(/[^\w-]/g, '_')}.${this.#run}.json`);
  }

  #keptPath(key: string): string {
    return join(this.#recoveryFolder, basename(key));
  }
}
