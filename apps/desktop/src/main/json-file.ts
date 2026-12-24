import { randomUUID } from 'node:crypto';
import { mkdir, open, readFile, rename, rm } from 'node:fs/promises';
import { dirname } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';

/** How long sync services and virus scanners may keep a file busy before that is a failure. */
const BUSY_MS = 2000;

/** Whether a file of this name is still being written by `writeFileAtomic`. */
export const isUnfinished = (name: string): boolean => /\.[0-9a-f]{8}\.tmp$/.test(name);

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
    await replaceFile(temporary, path);
  } catch (error) {
    await rm(temporary, { force: true });
    throw error;
  }
}

/** Windows refuses to replace a file that another program is reading at that moment. */
async function replaceFile(from: string, to: string): Promise<void> {
  const deadline = Date.now() + BUSY_MS;
  for (;;) {
    try {
      return await rename(from, to);
    } catch (error) {
      const { code = '' } = error as NodeJS.ErrnoException;
      const busy = process.platform === 'win32' && ['EPERM', 'EBUSY', 'EACCES'].includes(code);
      if (!busy || Date.now() > deadline) throw error;
      await sleep(50);
    }
  }
}

interface Write {
  text: string;
  done: Promise<void>;
}

/**
 * A small JSON file that this app owns. Writes never overlap. While one runs, only the newest
 * value waits behind it, so that a burst of changes is on disk after two writes.
 */
export class JsonFile<T> {
  readonly #path: string;
  readonly #accepts: (value: unknown) => value is T;
  #writing: Promise<void> = Promise.resolve();
  #waiting: Write | null = null;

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

  /** Resolves when this value, or a newer one, is on disk. */
  write(value: T): Promise<void> {
    const text = JSON.stringify(value, null, 2);
    if (this.#waiting) {
      this.#waiting.text = text;
      return this.#waiting.done;
    }
    const start = () => {
      this.#waiting = null;
      return writeFileAtomic(this.#path, write.text);
    };
    const write: Write = { text, done: this.#writing.catch(() => {}).then(start) };
    this.#waiting = write;
    this.#writing = write.done;
    return write.done;
  }

  /** Resolves when everything written so far is on disk. */
  async settled(): Promise<void> {
    await this.#writing.catch(() => {});
  }
}
