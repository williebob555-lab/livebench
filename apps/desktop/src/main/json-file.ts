import { randomUUID } from 'node:crypto';
import { mkdir, open, readFile, rename, rm } from 'node:fs/promises';
import { dirname } from 'node:path';

/**
 * Replaces a file in one step, so that a crash or power cut leaves either the old content or the
 * new content, never half of each.
 */
export async function writeFileAtomic(path: string, text: string): Promise<void> {
  await mkdir(dirname(path), { recursive: true });
  const temporary = `${path}.${randomUUID().slice(0, 8)}.tmp`;
  try {
    const file = await open(temporary, 'w');
    try {
      await file.writeFile(text, 'utf8');
      await file.sync();
    } finally {
      await file.close();
    }
    await rename(temporary, path);
  } catch (error) {
    await rm(temporary, { force: true });
    throw error;
  }
}

/** A small JSON file that this app owns. Writes are queued, so they never overlap. */
export class JsonFile<T> {
  readonly #path: string;
  readonly #accepts: (value: unknown) => value is T;
  #writing: Promise<void> = Promise.resolve();

  constructor(path: string, accepts: (value: unknown) => value is T) {
    this.#path = path;
    this.#accepts = accepts;
  }

  /** The content, or null if the file is missing or unusable. */
  async read(): Promise<T | null> {
    try {
      const value: unknown = JSON.parse(await readFile(this.#path, 'utf8'));
      return this.#accepts(value) ? value : null;
    } catch {
      return null;
    }
  }

  write(value: T): Promise<void> {
    const text = JSON.stringify(value, null, 2);
    this.#writing = this.#writing.catch(() => {}).then(() => writeFileAtomic(this.#path, text));
    return this.#writing;
  }

  /** Resolves when everything written so far is on disk. */
  async settled(): Promise<void> {
    await this.#writing.catch(() => {});
  }
}
