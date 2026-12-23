import type { Dirent } from 'node:fs';
import { readdir, stat } from 'node:fs/promises';
import { basename, dirname, join, parse } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';

/** Limits the search, which must not go through a whole disk. */
const DEEPEST = 4;
const MOST_FOLDERS = 6000;
const LONGEST_MS = 3000;
const AT_ONCE = 32;

/** Folders of systems and tools, where nobody keeps circuits. */
const SKIPPED =
  /^([.$].*|node_modules|Windows|Program Files.*|ProgramData|AppData|Library|proc|sys|dev|Older versions)$/i;

export interface FoundFolder {
  path: string;
  /** It holds what this very device has written, so it is no namesake. */
  certain: boolean;
}

/**
 * Looks for a LiveBench folder that was moved with the file manager: near its old place and in
 * `places`. `mark` is a file that this device keeps in it, relative to the folder.
 */
export async function findMoved(
  old: string,
  mark: string,
  places: () => Promise<readonly string[]>,
): Promise<FoundFolder[]> {
  const found: Candidate[] = [];
  const isOver = new AbortController();
  // A network drive that does not answer must not hold up the app either.
  await Promise.race([
    search(old, mark, places, found, isOver.signal),
    sleep(LONGEST_MS, undefined, { ref: false }),
  ]);
  isOver.abort();
  const certain = found.filter((folder) => folder.certain);
  return (certain.length > 0 ? certain : found)
    .sort((a, b) => b.changedAt - a.changedAt)
    .map(({ path, certain }) => ({ path, certain }));
}

type Candidate = FoundFolder & { changedAt: number };

async function search(
  old: string,
  mark: string,
  places: () => Promise<readonly string[]>,
  found: Candidate[],
  isOver: AbortSignal,
): Promise<void> {
  const seen = new Set<string>();
  let level = [...new Set([...ancestors(old), ...(await places())])];
  for (let depth = 0; depth <= DEEPEST && level.length > 0; depth += 1) {
    const next: string[] = [];
    for (let index = 0; index < level.length; index += AT_ONCE) {
      if (isOver.aborted || seen.size > MOST_FOLDERS) return;
      const batch = level.slice(index, index + AT_ONCE).filter((path) => !seen.has(path));
      for (const path of batch) seen.add(path);
      const lists = await Promise.all(
        batch.map((path) => readdir(path, { withFileTypes: true }).catch((): Dirent[] => [])),
      );
      for (const [place, entries] of lists.entries()) {
        const path = batch[place] as string;
        const folders = entries.filter((entry) => entry.isDirectory()).map(({ name }) => name);
        const known = path === old ? null : await recognise(path, folders, old, mark);
        if (known) found.push(known);
        else for (const name of folders) if (!SKIPPED.test(name)) next.push(join(path, name));
      }
    }
    level = next;
  }
}

async function recognise(path: string, folders: string[], old: string, mark: string) {
  if (folders.includes('Campaign')) {
    const info = await stat(join(path, mark)).catch(() => null);
    if (info) return { path, certain: true, changedAt: info.mtimeMs };
  }
  if (basename(path) !== basename(old) || !folders.includes('Circuits')) return null;
  return { path, certain: false, changedAt: 0 };
}

/** The three folders above, but never a whole file system. */
function ancestors(path: string): string[] {
  const above: string[] = [];
  for (let folder = dirname(path); above.length < 3; folder = dirname(folder)) {
    if (folder === parse(folder).root) break;
    above.push(folder);
  }
  return above;
}

/** A folder on a drive that may only be unplugged has not moved, whatever else there is. */
export async function isOnMissingDrive(path: string): Promise<boolean> {
  if (/^\/(run\/media|media|mnt|Volumes)\//.test(path)) return true;
  return !(await stat(parse(path).root).catch(() => null));
}

/** On Windows, people move folders to another drive. Elsewhere, drives appear as folders. */
export async function driveRoots(): Promise<string[]> {
  if (process.platform !== 'win32') return [];
  const roots = [...'CDEFGHIJKLMNOPQRSTUVWXYZ'].map((letter) => `${letter}:\\`);
  const there = await Promise.all(roots.map((root) => stat(root).catch(() => null)));
  return roots.filter((_, index) => there[index]);
}
