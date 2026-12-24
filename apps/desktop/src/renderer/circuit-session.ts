import {
  type CircuitDocument,
  createDocument,
  DocumentStore,
  parseDocument,
  serializeDocument,
} from '@livebench/document';
import type { Notice } from '@livebench/module';
import { Observable } from '@livebench/ui';
import type { DesktopApi, FolderState, RecentFile, RecoverableWork } from '../shared/api.ts';

const RECOVERY_DELAY_MS = 2000;

export type LeaveAnswer = 'save' | 'discard' | 'cancel';

/** The open circuit and its file: new, open, save, close and recovery after a crash. */
export class CircuitSession {
  /** Where the open circuit is saved, or null if it has never been saved. */
  readonly path = new Observable<string | null>(null);
  readonly recent = new Observable<RecentFile[]>([]);
  /** The LiveBench folder and the circuits in it. */
  readonly folder = new Observable<FolderState | null>(null);
  readonly recoverable = new Observable<RecoverableWork[]>([]);
  /** Set while the user is being asked what to do with unsaved changes. */
  readonly question = new Observable<{ title: string; answer(choice: LeaveAnswer): void } | null>(
    null,
  );

  readonly #desktop: DesktopApi;
  readonly #circuit: Observable<DocumentStore | null>;
  readonly #notify: (notice: Notice) => void;
  #stopWatching: () => void = () => {};
  #recoveryTimer: ReturnType<typeof setTimeout> | undefined;
  #saving: Promise<unknown> = Promise.resolve();
  /** Pending while the circuits go to another folder. Then nothing may be written to the old one. */
  #changingFolder: Promise<unknown> | null = null;

  constructor(
    desktop: DesktopApi,
    circuit: Observable<DocumentStore | null>,
    notify: (notice: Notice) => void,
  ) {
    this.#desktop = desktop;
    this.#circuit = circuit;
    this.#notify = notify;
  }

  start(): void {
    this.#desktop.files.recent().then((files) => this.recent.set(files));
    this.#desktop.files.recoverable().then((copies) => this.recoverable.set(copies));
    this.#refreshFolder();
    this.#desktop.folder.onChange(() => this.#refreshFolder());
    this.#desktop.files.onReplaced((path) => this.#takeOtherVersion(path));
    this.#desktop.files.onOpenRequest((path) => this.openPath(path));
    this.#desktop.window.onCloseRequest(async () => {
      if (await this.leave()) this.#desktop.window.close();
    });
  }

  async create(): Promise<void> {
    await this.begin(createDocument('Untitled circuit'));
  }

  /** Opens a new circuit that has no file yet. Returns false if the user cancelled. */
  async begin(document: CircuitDocument): Promise<boolean> {
    if (!(await this.leave())) return false;
    this.#show(new DocumentStore(document), null);
    return true;
  }

  async open(): Promise<void> {
    if (!(await this.leave())) return;
    await this.#load(() => this.#desktop.files.open());
  }

  async openPath(path: string): Promise<void> {
    if (!(await this.leave())) return;
    await this.#load(() => this.#desktop.files.openPath(path), path);
  }

  /**
   * `path` is relative to the LiveBench folder. Null if the user cancelled or it failed. With
   * `restart`, a circuit that is there moves to the "Older versions" folder.
   */
  async openOrCreate(
    path: string,
    create: () => CircuitDocument,
    { restart = false } = {},
  ): Promise<'opened' | 'created' | null> {
    if (!(await this.leave())) return null;
    // A save that is under way would put the old circuit back.
    await this.#saving;
    let created = false;
    let earlier: string | undefined;
    const isOpen = await this.#load(async () => {
      const file = await this.#desktop.files.openOrCreate(
        path,
        serializeDocument(create()),
        restart,
      );
      created = file.created ?? false;
      earlier = file.earlier;
      return file;
    });
    if (earlier) {
      const kept = earlier;
      this.#notify({
        tone: 'info',
        title: 'You have a new bench for this challenge',
        detail: 'Your earlier circuit is kept in the "Older versions" folder.',
        action: { label: 'Open the earlier one', run: () => this.openPath(kept) },
      });
    }
    return isOpen ? (created ? 'created' : 'opened') : null;
  }

  /** Puts away the circuits of challenges that were begun before this run of the campaign. */
  async retireChallenges(run: number): Promise<void> {
    const mark = this.#circuit.get()?.get().campaign;
    if (mark && (mark.run ?? 0) < run) {
      if (!(await this.leave())) throw new Error('The open challenge could not be closed.');
      await this.#saving;
      this.#show(null, null);
    }
    try {
      await this.#desktop.folder.retireChallenges(run);
    } catch (error) {
      throw new Error(explainFileError(error));
    }
  }

  /** Returns false if the user cancelled or the file could not be written. */
  save(options: { as?: boolean } = {}): Promise<boolean> {
    const saving = this.#save(options);
    this.#saving = saving;
    return saving;
  }

  async #save(options: { as?: boolean }): Promise<boolean> {
    const store = this.#circuit.get();
    if (this.#changingFolder) await this.#changingFolder;
    if (!store || this.#circuit.get() !== store) return false;
    const document = store.get();
    try {
      const saved = await this.#desktop.files.save({
        path: options.as ? null : this.path.get(),
        suggestedName: document.title,
        text: serializeDocument(document),
      });
      if (!saved) return false;
      store.markSaved(document, saved.name);
      // Writing takes a moment. By now, another circuit with a place of its own may be open.
      if (this.#circuit.get() !== store) {
        if (!store.isModified()) await this.#desktop.files.discardRecovery(document.id);
        return true;
      }
      this.path.set(saved.path);
      clearTimeout(this.#recoveryTimer);
      if (store.isModified()) this.#scheduleRecovery(store);
      else await this.#desktop.files.discardRecovery(document.id);
      this.recent.set(await this.#desktop.files.recent());
      if (saved.otherVersion) this.#explainOtherVersion(saved.otherVersion);
      return true;
    } catch (error) {
      this.#notify({
        tone: 'problem',
        title: 'The circuit was not saved',
        detail: explainFileError(error),
        ...(this.#circuit.get() === store && {
          action: { label: 'Save as…', run: () => this.save({ as: true }) },
        }),
      });
      return false;
    }
  }

  /** Back to the start screen. */
  async close(): Promise<void> {
    if (await this.leave()) this.#show(null, null);
  }

  /**
   * Asks about unsaved changes. Returns true if the open circuit may be replaced. The circuits of
   * challenges have a fixed place, so they are saved without asking.
   */
  async leave(): Promise<boolean> {
    const store = this.#circuit.get();
    if (!store?.isModified()) return true;
    clearTimeout(this.#recoveryTimer);
    if (store.get().campaign && this.path.get() && (await this.save())) return true;
    // Asked again, for example by closing the window twice: the earlier question is void.
    this.question.get()?.answer('cancel');
    const choice = await new Promise<LeaveAnswer>((resolve) => {
      this.question.set({
        title: store.get().title,
        answer: (answer) => {
          this.question.set(null);
          resolve(answer);
        },
      });
    });
    if (choice === 'cancel') {
      this.#scheduleRecovery(store);
      return false;
    }
    if (choice === 'save') return this.save();
    clearTimeout(this.#recoveryTimer);
    await this.#desktop.files.discardRecovery(store.get().id);
    return true;
  }

  async recover(copy: RecoverableWork): Promise<void> {
    if (!(await this.leave())) return;
    try {
      const store = new DocumentStore(parseDocument(copy.text), { saved: false });
      await this.#desktop.files.claimRecovery(copy);
      this.recoverable.set(this.recoverable.get().filter((other) => other !== copy));
      this.#show(store, copy.path);
    } catch (error) {
      this.#notify({
        tone: 'problem',
        title: `"${copy.title}" could not be recovered`,
        detail: explainFileError(error),
      });
    }
  }

  async discardRecovery(copy: RecoverableWork): Promise<void> {
    this.recoverable.set(this.recoverable.get().filter((other) => other !== copy));
    await this.#desktop.files.dropRecovery(copy.key);
  }

  async chooseFolder(): Promise<void> {
    try {
      await this.#changeFolder(() => this.#desktop.folder.choose());
    } catch (error) {
      this.#notify({
        tone: 'problem',
        title: 'This folder cannot be used',
        detail: explainFileError(error),
      });
    }
  }

  /** Goes on with the folder that was found in another place. */
  async useFoundFolder(): Promise<void> {
    try {
      await this.#changeFolder(() => this.#desktop.folder.useFound());
    } catch (error) {
      this.#notify({
        tone: 'problem',
        title: 'This folder cannot be used',
        detail: explainFileError(error),
      });
    }
  }

  /** Keeps `path` as the only version. The others move to the "Older versions" folder. */
  async keepVersion(path: string, versions: string[]): Promise<void> {
    try {
      const [main = path] = versions;
      for (const other of versions) {
        if (other !== path) await this.#desktop.folder.setAside(other);
      }
      if (path !== main) await this.#desktop.folder.rename(path, main);
      await this.#refreshFolder();
    } catch (error) {
      this.#notify({
        tone: 'problem',
        title: 'The versions were not changed',
        detail: explainFileError(error),
      });
    }
  }

  /** What is still to be written goes to the old folder first, and what comes next to the new one. */
  async #changeFolder(change: () => Promise<FolderState | null>): Promise<void> {
    const store = this.#circuit.get();
    if (store?.isModified() && this.#savesItself(store)) await this.save();
    await this.#saving;
    const changing = change().then((state) => state && this.#takeFolder(state));
    this.#changingFolder = changing.catch(() => {});
    try {
      await changing;
    } finally {
      this.#changingFolder = null;
    }
  }

  /** Challenges have a fixed place, so their file itself is kept up to date. */
  #savesItself(store: DocumentStore): boolean {
    return Boolean(store.get().campaign && this.path.get() && !this.folder.get()?.missing);
  }

  async #refreshFolder(): Promise<void> {
    await this.#takeFolder(await this.#desktop.folder.state());
  }

  async #takeFolder(state: FolderState): Promise<void> {
    const before = this.folder.get();
    this.folder.set(state);
    if (state.moved) {
      const { from, to, byItself } = state.moved;
      const now = (path: string | null) =>
        path && /^[\\/]/.test(path.slice(from.length)) && path.startsWith(from)
          ? to + path.slice(from.length)
          : path;
      this.path.set(now(this.path.get()));
      this.recoverable.set(
        this.recoverable.get().map((copy) => ({ ...copy, path: now(copy.path) })),
      );
      this.recent.set(await this.#desktop.files.recent());
      if (byItself) {
        this.#notify({
          tone: 'info',
          title: 'Your LiveBench folder has moved, and was found again',
          detail: `It is ${to} now. Your circuits and your campaign go on from there.`,
        });
      }
    }
    // When the app starts, the start screen says it.
    if (state.missing && before && !before.missing) {
      this.#notify({
        tone: 'problem',
        title: 'Your LiveBench folder is gone',
        detail: state.found
          ? `It was ${state.path}. It may be ${state.found} now.`
          : `It was ${state.path}. If you have moved it, show LiveBench where it is now. Nothing in it is changed until then.`,
        action: state.found
          ? { label: 'Use this one', run: () => this.useFoundFolder() }
          : { label: 'Find it…', run: () => this.chooseFolder() },
      });
    }
  }

  /** The open file was replaced, usually because another device has saved it. */
  async #takeOtherVersion(path: string): Promise<void> {
    const store = this.#circuit.get();
    if (!store || path !== this.path.get()) return;
    const explain = () =>
      this.#notify({
        tone: 'info',
        title: `"${store.get().title}" was also changed on another device`,
        detail: 'Go on working. When you save, both versions are kept.',
      });
    if (store.isModified()) return explain();
    // Reading takes a moment, in which the user can go on editing or open something else.
    const mayReplace = () => {
      if (this.#circuit.get() !== store) return false;
      if (store.isModified()) explain();
      return !store.isModified();
    };
    if (await this.#load(() => this.#desktop.files.openPath(path), path, mayReplace)) {
      this.#notify({
        tone: 'info',
        title: 'Updated to the newest version',
        detail: 'This circuit was saved on another device.',
      });
    }
  }

  #explainOtherVersion(path: string): void {
    this.#notify({
      tone: 'problem',
      title: 'Another device had changed this circuit too',
      detail: 'Yours is saved, and the other version is kept beside it.',
      action: { label: 'Open the other version', run: () => this.openPath(path) },
    });
  }

  async #load(
    read: () => Promise<{ path: string; text: string; name: string } | null>,
    path?: string,
    mayReplace: () => boolean = () => true,
  ): Promise<boolean> {
    try {
      const file = await read();
      if (!file) return false;
      // The file's name is the title people see in their folders, so it wins.
      let lost = 0;
      const parsed = parseDocument(file.text, (wires) => (lost = wires));
      const document = { ...parsed, title: file.name };
      if (!mayReplace()) return false;
      this.#show(new DocumentStore(document), file.path);
      if (lost > 0) {
        this.#notify({
          tone: 'problem',
          title: lost === 1 ? 'One wire is missing' : `${lost} wires are missing`,
          detail:
            'They led nowhere in the file, so they were left out. The rest of the circuit is fine.',
        });
      }
      await this.#desktop.files.accept(file.path);
      this.recent.set(await this.#desktop.files.recent());
      return true;
    } catch (error) {
      this.#notify({
        tone: 'problem',
        title: 'The circuit could not be opened',
        detail: explainFileError(error),
      });
      if (path && isMissing(error)) this.recent.set(await this.#desktop.files.forgetRecent(path));
      return false;
    }
  }

  #show(store: DocumentStore | null, path: string | null): void {
    this.#stopWatching();
    clearTimeout(this.#recoveryTimer);
    this.path.set(path);
    if (store) {
      this.#stopWatching = store.subscribe(() => this.#scheduleRecovery(store));
    }
    this.#circuit.set(store);
  }

  #scheduleRecovery(store: DocumentStore): void {
    clearTimeout(this.#recoveryTimer);
    this.#recoveryTimer = setTimeout(async () => {
      if (store.isModified() && this.#savesItself(store) && (await this.save())) return;
      if (this.#circuit.get() !== store) return;
      const document = store.get();
      const keeping = store.isModified()
        ? this.#desktop.files.keepRecovery({
            documentId: document.id,
            title: document.title,
            path: this.path.get(),
            text: serializeDocument(document),
            savedAt: Date.now(),
          })
        : this.#desktop.files.discardRecovery(document.id);
      keeping.catch((error) => console.error('Recovery copy not written', error));
    }, RECOVERY_DELAY_MS);
  }
}

const isMissing = (error: unknown): boolean => String(error).includes('ENOENT');

function explainFileError(error: unknown): string {
  const text = error instanceof Error ? error.message : String(error);
  if (text.includes('ENOENT'))
    return 'The file no longer exists. It may have been moved or deleted.';
  if (/EACCES|EPERM|EROFS/.test(text))
    return 'This folder does not allow it. Choose another place.';
  if (text.includes('ENOSPC')) return 'The disk is full.';
  // Errors from the main process arrive with a technical prefix.
  return text.replace(/^Error invoking remote method '[^']+': (\w*Error: )?/, '');
}
