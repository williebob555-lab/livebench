import { readdir, readFile, rm } from 'node:fs/promises';
import { basename, dirname, extname, join } from 'node:path';
import { FILE_EXTENSION } from '@livebench/protocol';
import type { OpenedFile, RecentFile, RecoveryCopy, SavedFile } from '../shared/api.ts';
import { JsonFile, writeFileAtomic } from './json-file.ts';

const MAX_RECENT = 12;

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

const displayName = (path: string): string => basename(path, extname(path));

/** Circuit files, the list of recent ones, and recovery copies of unsaved work. */
export class CircuitFiles {
  readonly #recent: JsonFile<RecentFile[]>;
  readonly #recoveryFolder: string;
  readonly #onUsed: (path: string) => void;

  constructor(dataFolder: string, onUsed: (path: string) => void) {
    this.#recent = new JsonFile(join(dataFolder, 'recent.json'), isRecentList);
    this.#recoveryFolder = join(dataFolder, 'recovery');
    this.#onUsed = onUsed;
  }

  async open(path: string): Promise<OpenedFile> {
    const text = await readFile(path, 'utf8');
    await this.#remember(path);
    return { path, name: displayName(path), text };
  }

  async save(path: string, text: string): Promise<SavedFile> {
    await writeFileAtomic(path, text);
    await this.#remember(path);
    return { path, name: displayName(path) };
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
    this.#onUsed(path);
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
