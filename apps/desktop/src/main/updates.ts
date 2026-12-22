import electronUpdater, { type UpdateInfo } from 'electron-updater';
import type { UpdateState } from '../shared/api.ts';
import type { Settings } from './settings.ts';

const FIRST_CHECK_MS = 8_000;
const CHECK_INTERVAL_MS = 4 * 60 * 60 * 1000;

/** Finds, downloads and installs new versions from GitHub Releases. */
export class Updates {
  #state: UpdateState = { kind: 'idle', checkedAt: null };
  #listener: ((state: UpdateState) => void) | null = null;
  #found: { version: string; notes: string } | null = null;
  readonly #settings: Settings;
  readonly #updater = electronUpdater.autoUpdater;

  constructor(settings: Settings) {
    this.#settings = settings;
    const updater = this.#updater;
    if (!updater.isUpdaterActive()) {
      this.#state = {
        kind: 'unavailable',
        reason: 'This copy was started from source code. Installed copies update themselves.',
      };
      return;
    }
    updater.logger = console;
    updater.autoDownload = false;
    updater.autoInstallOnAppQuit = false;
    updater.fullChangelog = true;

    updater.on('update-available', (info) => {
      this.#found = { version: info.version, notes: notesOf(info) };
      if (this.#isAutomatic()) this.download();
      else this.#set({ kind: 'available', ...this.#found });
    });
    updater.on('update-not-available', () => this.#set({ kind: 'idle', checkedAt: Date.now() }));
    updater.on('download-progress', ({ percent }) => {
      if (this.#found) this.#set({ kind: 'downloading', ...this.#found, percent });
    });
    updater.on('update-downloaded', () => {
      if (this.#found) this.#set({ kind: 'ready', ...this.#found });
    });
    updater.on('error', (error) => {
      console.error('Update failed', error);
      this.#set({ kind: 'failed', message: explain(error) });
    });
  }

  get state(): UpdateState {
    return this.#state;
  }

  onState(listener: (state: UpdateState) => void): void {
    this.#listener = listener;
  }

  startAutomaticChecks(): void {
    const check = () => {
      if (this.#isAutomatic()) this.check();
    };
    setTimeout(check, FIRST_CHECK_MS);
    setInterval(check, CHECK_INTERVAL_MS);
  }

  check(): void {
    if (this.#state.kind !== 'idle' && this.#state.kind !== 'failed') return;
    this.#set({ kind: 'checking' });
    // Failures also arrive as 'error' events, which is where they are handled.
    this.#updater.checkForUpdates().catch(() => {});
  }

  download(): void {
    if (!this.#found) return;
    this.#set({ kind: 'downloading', ...this.#found, percent: 0 });
    this.#updater.downloadUpdate().catch(() => {});
  }

  /** Call only when the window has nothing left to save. */
  install(): void {
    if (this.#state.kind !== 'ready') return;
    this.#set({ kind: 'installing', version: this.#state.version });
    // On Fedora the package manager asks for a password and blocks this process until it is done,
    // so give the window time to show what is happening.
    setTimeout(() => this.#updater.quitAndInstall(true, true), 300);
  }

  #isAutomatic(): boolean {
    return this.#settings.get('updates.automatic') !== false;
  }

  #set(state: UpdateState): void {
    this.#state = state;
    this.#listener?.(state);
  }
}

/** Release notes as plain text. GitHub delivers them as HTML. */
function notesOf(info: UpdateInfo): string {
  const notes = info.releaseNotes ?? '';
  const html = Array.isArray(notes)
    ? notes.map((entry) => `<h3>${entry.version}</h3>${entry.note ?? ''}`).join('\n')
    : notes;
  return html
    .replace(/<li[^>]*>/g, '• ')
    .replace(/<\/(p|li|h\d|ul|ol)>/g, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&amp;/g, '&')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function explain(error: Error): string {
  const text = `${error.name} ${error.message}`;
  if (/ERR_(INTERNET|NETWORK|NAME|CONNECTION|ADDRESS|TIMED)|ENOTFOUND|ETIMEDOUT/.test(text)) {
    return 'GitHub could not be reached. Check the internet connection and try again.';
  }
  if (/404|ERR_UPDATER_(LATEST|NO_PUBLISHED|CHANNEL)/.test(text)) {
    return 'No published version was found.';
  }
  if (/pkexec|exit code|126|127/i.test(text) && process.platform === 'linux') {
    return 'The update was not installed. It needs an administrator password.';
  }
  return `The update did not work: ${error.message.split('\n')[0]}`;
}
