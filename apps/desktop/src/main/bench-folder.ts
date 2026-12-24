import { type FSWatcher, watch } from 'node:fs';
import { copyFile, mkdir, readdir, readFile, rename, stat, utimes } from 'node:fs/promises';
import { basename, dirname, extname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import { FILE_EXTENSION, PRODUCT_NAME } from '@livebench/protocol';
import type { FolderCircuit } from '../shared/api.ts';
import { isUnfinished } from './json-file.ts';
import { MUSIC } from './music.ts';

const CIRCUITS = 'Circuits';
const CAMPAIGN = 'Campaign';
const SET_ASIDE = 'Older versions';
const SUFFIX = `.${FILE_EXTENSION}`;
const CHANGE_DELAY_MS = 400;
const DEEPEST = 6;

interface Contents {
  path: string | null;
  missing: boolean;
  circuits: FolderCircuit[];
}

/**
 * The folder that holds circuits and campaign progress. The user can choose one that a sync
 * service shares between devices.
 */
export class BenchFolder {
  readonly #fallback: string;
  readonly #onChange: () => void;
  #chosen: string | null;
  #watcher: FSWatcher | null = null;
  #changed: NodeJS.Timeout | undefined;

  /** `fallback` is used until the user has chosen a folder. */
  constructor(chosen: string | null, fallback: string, onChange: () => void) {
    this.#chosen = chosen;
    this.#fallback = fallback;
    this.#onChange = onChange;
    this.#watch();
  }

  get root(): string {
    return this.#chosen ?? this.#fallback;
  }

  /** Where new circuits are saved, or null before a folder was chosen. */
  get circuits(): string | null {
    return this.#chosen && join(this.#chosen, CIRCUITS);
  }

  contains(path: string): boolean {
    return isInside(path, this.root);
  }

  /** False if the user has moved or deleted the folder, or its drive is not connected. */
  async exists(): Promise<boolean> {
    if (!this.#chosen) return true;
    const info = await stat(this.#chosen).catch(() => null);
    return info?.isDirectory() ?? false;
  }

  /**
   * True if it holds nothing that a user has put there. Up to version 0.4.0, the app made such a
   * folder in the old place of one that had been moved.
   */
  async isShell(): Promise<boolean> {
    if (!this.#chosen) return false;
    const names = await readdir(this.#chosen).catch(() => null);
    return names?.every((name) => name === CAMPAIGN) ?? false;
  }

  /** Call when the folder is back after it was gone. */
  watchAgain(): void {
    this.#watch();
  }

  isChallenge(path: string): boolean {
    return path.startsWith(join(this.root, CAMPAIGN) + sep);
  }

  /**
   * Uses `picked` if it is a LiveBench folder, and otherwise makes one inside it. Everything made
   * before comes along. Returns the folder. The caller saves the choice before it tells the window.
   */
  async choose(picked: string): Promise<string> {
    const before = this.root;
    const names = await readdir(picked);
    const isOurs =
      basename(picked) === PRODUCT_NAME || names.includes(CIRCUITS) || names.includes(CAMPAIGN);
    const root = isOurs ? picked : join(picked, PRODUCT_NAME);
    if (isInside(root, before)) {
      throw new Error('This is inside your present LiveBench folder. Choose a place outside it.');
    }
    await mkdir(join(root, CIRCUITS), { recursive: true });
    if (before !== root) {
      const older = join(root, SET_ASIDE);
      await bringAlong(join(before, CAMPAIGN), join(root, CAMPAIGN), older, true);
      await bringAlong(join(before, CIRCUITS), join(root, CIRCUITS), older, false);
      await bringAlong(join(before, MUSIC), join(root, MUSIC), older, false);
    }
    this.#chosen = root;
    this.#watch();
    return root;
  }

  async state(): Promise<Contents> {
    if (!this.#chosen) return { path: null, missing: false, circuits: [] };
    const files = await this.#list(this.#chosen, 0).catch(() => null);
    // A drive that is not connected, or a sync service that is not running.
    if (!files) return { path: this.#chosen, missing: true, circuits: [] };
    const campaign = join(this.#chosen, CAMPAIGN) + sep;
    // Challenges are opened from the campaign, so here they only show up if there is a choice.
    const circuits = (await groupVersions(files)).filter(
      (circuit) => !circuit.path.startsWith(campaign) || circuit.otherVersions.length > 0,
    );
    return { path: this.#chosen, missing: false, circuits };
  }

  /** Moves a file out of the way without deleting it. Returns its new place, or null without one. */
  async setAside(path: string): Promise<string | null> {
    this.#mustOwn(path);
    const folder = join(this.root, SET_ASIDE);
    await mkdir(folder, { recursive: true });
    const place = await freePath(join(folder, basename(path)));
    try {
      await rename(path, place);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null;
      throw error;
    }
    this.#onChange();
    return place;
  }

  /**
   * Sets aside the circuits of challenges that were begun before this run of the campaign. What
   * else the user keeps beside them stays.
   */
  async retireChallenges(run: number): Promise<void> {
    const files = await this.#list(join(this.root, CAMPAIGN), 0).catch(() => []);
    for (const { path } of files) {
      const begunIn = await runOf(path);
      if (begunIn !== null && begunIn < run) await this.setAside(path);
    }
  }

  async rename(from: string, to: string): Promise<void> {
    this.#mustOwn(from);
    this.#mustOwn(to);
    if ((await freePath(to)) !== to) throw new Error(`There already is a file called ${to}.`);
    await rename(from, to);
    this.#onChange();
  }

  /** Paths come from the window, which must not reach other files. */
  #mustOwn(path: string): void {
    if (resolve(path) !== path || !this.contains(path) || extname(path) !== SUFFIX) {
      throw new Error('This is not a circuit in the LiveBench folder.');
    }
  }

  close(): void {
    clearTimeout(this.#changed);
    this.#watcher?.close();
    this.#watcher = null;
  }

  async #list(folder: string, depth: number): Promise<FolderCircuit[]> {
    const entries = await readdir(folder, { withFileTypes: true });
    const found = await Promise.all(
      entries.map(async (entry): Promise<FolderCircuit[]> => {
        const path = join(folder, entry.name);
        if (entry.isDirectory()) {
          const skipped = depth === 0 && entry.name === SET_ASIDE;
          if (skipped || entry.name.startsWith('.') || depth === DEEPEST) return [];
          return this.#list(path, depth + 1).catch(() => []);
        }
        if (extname(entry.name) !== SUFFIX) return [];
        // It can disappear between listing and looking.
        const info = await stat(path).catch(() => null);
        if (!info) return [];
        const inside = relative(this.root, folder);
        return [
          {
            path,
            name: basename(path, SUFFIX),
            folder: inside === CIRCUITS ? '' : inside.replace(CIRCUITS + sep, ''),
            changedAt: info.mtimeMs,
            otherVersions: [],
          },
        ];
      }),
    );
    return found.flat();
  }

  #watch(): void {
    this.close();
    if (!this.#chosen) return;
    try {
      this.#watcher = watch(this.#chosen, { recursive: true }, (_event, name) => {
        if (name && !name.endsWith(SUFFIX)) return;
        clearTimeout(this.#changed);
        this.#changed = setTimeout(this.#onChange, CHANGE_DELAY_MS);
      });
      this.#watcher.on('error', () => this.close());
    } catch (error) {
      console.warn('The LiveBench folder cannot be watched', error);
    }
  }
}

/** How sync services, and this app, name the second version of a file. */
const CONFLICT_MARK = /conflict|\((other version|version from) /i;
/** Names that people also use, so these files must hold the same circuit to count. */
const POSSIBLE_MARK = /^(-[A-Z][A-Z\d-]{2,}(-\d+)?| ?\(\d+\))$/;

/** Puts second versions of a circuit, left by a sync conflict, under the circuit itself. */
export async function groupVersions(files: FolderCircuit[]): Promise<FolderCircuit[]> {
  const byLength = [...files].sort((a, b) => a.name.length - b.name.length);
  const circuits: FolderCircuit[] = [];
  for (const file of byLength) {
    const original = circuits.find(
      (other) => dirname(other.path) === dirname(file.path) && file.name.startsWith(other.name),
    );
    const mark = original && file.name.slice(original.name.length);
    const isVersion =
      original &&
      mark &&
      (CONFLICT_MARK.test(mark) ||
        (POSSIBLE_MARK.test(mark) && (await sameCircuit(original.path, file.path))));
    if (isVersion) original.otherVersions.push({ path: file.path, changedAt: file.changedAt });
    else circuits.push(file);
  }
  return circuits.sort((a, b) => b.changedAt - a.changedAt);
}

async function sameCircuit(a: string, b: string): Promise<boolean> {
  const id = async (path: string) => JSON.parse(await readFile(path, 'utf8')).id;
  try {
    return (await id(a)) === (await id(b));
  } catch {
    return false;
  }
}

/** The run of the campaign that a challenge belongs to, or null if the circuit is none. */
async function runOf(path: string): Promise<number | null> {
  try {
    const { campaign } = JSON.parse(await readFile(path, 'utf8'));
    return campaign ? (campaign.run ?? 0) : null;
  } catch {
    return null;
  }
}

/** The path itself, or one with a number if there already is such a file. */
export async function freePath(path: string): Promise<string> {
  const extension = extname(path);
  const stem = path.slice(0, path.length - extension.length);
  for (let count = 1; ; count += 1) {
    const candidate = count === 1 ? path : `${stem} ${count}${extension}`;
    if (!(await stat(candidate).catch(() => null))) return candidate;
  }
}

/** `path` is somewhere below `folder`. */
export function isInside(path: string, folder: string): boolean {
  const way = relative(folder, path);
  return way !== '' && way.split(sep)[0] !== '..' && !isAbsolute(way);
}

/**
 * Copies a folder into one that may have files already, and loses none of either. Of two versions
 * of one circuit the newer stays, and the other goes to `older`. In the campaign the name says
 * which circuit it is, so what is in the chosen folder stays if they were begun separately.
 */
async function bringAlong(from: string, to: string, older: string, isCampaign: boolean) {
  const entries = await readdir(from, { withFileTypes: true }).catch(() => []);
  if (entries.length === 0) return;
  await mkdir(to, { recursive: true });
  for (const entry of entries) {
    // It is about to become the file beside it, or is what a crash has left behind.
    if (isUnfinished(entry.name)) continue;
    const source = join(from, entry.name);
    const target = join(to, entry.name);
    if (entry.isDirectory()) await bringAlong(source, target, older, isCampaign);
    if (!entry.isFile()) continue;
    const there = await stat(target).catch(() => null);
    if (!there) await copyWithDate(source, target);
    else if (await sameContent(source, target)) continue;
    else if (extname(target) !== SUFFIX) await copyWithDate(source, await freePath(target));
    else {
      const isSame = await sameCircuit(source, target);
      if (!isSame && !isCampaign) {
        await copyWithDate(source, await freePath(target));
        continue;
      }
      await mkdir(older, { recursive: true });
      const aside = await freePath(join(older, entry.name));
      if (isSame && (await stat(source)).mtimeMs > there.mtimeMs) {
        await copyWithDate(target, aside);
        await copyWithDate(source, target);
      } else await copyWithDate(source, aside);
    }
  }
}

/** Keeps the date, because it tells which of two versions is newer. */
async function copyWithDate(from: string, to: string): Promise<void> {
  const { atime, mtime } = await stat(from);
  await copyFile(from, to);
  await utimes(to, atime, mtime);
}

async function sameContent(a: string, b: string): Promise<boolean> {
  const [one, other] = await Promise.all([stat(a), stat(b)]);
  return one.size === other.size && (await readFile(a)).equals(await readFile(b));
}
