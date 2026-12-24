import { join } from 'node:path';
import type { FolderState } from '../shared/api.ts';
import type { BenchFolder } from './bench-folder.ts';
import type { CircuitFiles } from './circuit-files.ts';
import type { DeviceLogFiles } from './device-logs.ts';
import { findMoved, isOnMissingDrive } from './moved-folder.ts';
import { afterMove } from './portable-paths.ts';

export interface KeeperOptions {
  folder: BenchFolder;
  files: CircuitFiles;
  logs: DeviceLogFiles;
  device: string;
  /** Where to look for a folder that is gone, besides near its old place. */
  places(): Promise<string[]>;
  onRoot(root: string): void;
  /** The window should ask for the state again. */
  onChange(): void;
}

const GONE = 'Your LiveBench folder is not where it was. Show LiveBench where it is now.';

/** Notices when the LiveBench folder has gone, looks for it, and takes everything along. */
export class FolderKeeper {
  readonly #options: KeeperOptions;
  #wasThere = true;
  #found: string | null = null;
  #moved: FolderState['moved'] = null;
  #checking: Promise<boolean> | null = null;
  #lookedPastShell = false;
  /** Places that are no more, for a window that has not heard of the move yet. */
  #former: { from: string; to: string }[] = [];

  constructor(options: KeeperOptions) {
    this.#options = options;
  }

  /** Resolves to false if the folder is gone and could not be found. */
  check(): Promise<boolean> {
    this.#checking ??= this.#check().finally(() => {
      this.#checking = null;
    });
    return this.#checking;
  }

  async #check(): Promise<boolean> {
    const { folder, device, places } = this.#options;
    const isThere = await folder.exists();
    if (isThere && !this.#wasThere) {
      folder.watchAgain();
      this.#found = null;
      this.#options.onChange();
    }
    const isShell = isThere && !this.#lookedPastShell && (await folder.isShell());
    this.#lookedPastShell = true;
    if (isThere && !isShell) {
      this.#wasThere = true;
      return true;
    }
    const mark = join('Campaign', 'Progress', `${device}.json`);
    const found = await findMoved(folder.root, mark, places);
    const [best] = found;
    // Anything less clear is for the user to decide.
    const isClear = !isThere && found.length === 1 && best?.certain;
    if (best && isClear && !(await isOnMissingDrive(folder.root))) {
      await this.use(best.path, true);
      return true;
    }
    this.#found = best && (isThere ? best.certain : true) ? best.path : null;
    if (isThere !== this.#wasThere) this.#options.onChange();
    this.#wasThere = isThere;
    return isThere;
  }

  /** Goes on with the folder that the user has picked, or that was found. */
  async use(picked: string, byItself = false): Promise<void> {
    const { folder, files, logs } = this.#options;
    const from = folder.root;
    const isGone = !(await folder.exists());
    await logs.settled();
    const to = await folder.choose(picked);
    // At once, because the app can be closed while the rest is still being done.
    this.#options.onRoot(to);
    this.#wasThere = true;
    this.#found = null;
    if (from !== to) {
      await files.moved(from, to);
      this.#former = this.#former.filter((move) => move.from !== to);
      if (isGone) this.#former.push({ from, to });
      // Two moves before the window has heard of the first are one to it.
      this.#moved = { from: this.#moved?.from ?? from, to, byItself };
    }
    logs.setRoot(to);
    this.#options.onChange();
  }

  async useFound(): Promise<void> {
    if (this.#found) await this.use(this.#found);
  }

  async state(): Promise<FolderState> {
    await this.check();
    const contents = await this.#options.folder.state();
    const moved = this.#moved;
    this.#moved = null;
    return { ...contents, found: this.#found, moved };
  }

  /** Where `path` is now. Fails instead of beginning a new folder in the place of a lost one. */
  async present(path: string): Promise<string> {
    if (this.#options.folder.contains(path)) await this.mustBeThere();
    return this.#former.reduce((old, { from, to }) => afterMove(old, from, to), path);
  }

  async mustBeThere(): Promise<void> {
    if (!(await this.check())) throw new Error(GONE);
  }
}
