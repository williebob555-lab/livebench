import type { DeviceLogs } from '@livebench/module';

/** The complete surface between the sandboxed window and the main process. */
export interface DesktopApi {
  platform: 'win32' | 'linux' | 'darwin';
  appVersion: string;
  /** Preferences as they were when the window opened. */
  initialSettings: Record<string, unknown>;

  setSetting(key: string, value: unknown): void;
  setTheme(theme: ThemeChoice, titleBar: TitleBarColors): void;
  openExternal(link: ExternalLink): void;

  files: {
    open(): Promise<OpenedFile | null>;
    /** Asks for a file that a circuit uses, such as a recording, and returns only its path. */
    choose(request: ChooseRequest): Promise<string | null>;
    openPath(path: string): Promise<OpenedFile>;
    /** `path` is relative to the LiveBench folder. `text` is written if there is no such file. */
    openOrCreate(path: string, text: string): Promise<OpenedFile>;
    /** With no path, asks where to save. Returns null if the user cancelled. */
    save(request: SaveRequest): Promise<SavedFile | null>;
    recent(): Promise<RecentFile[]>;
    forgetRecent(path: string): Promise<RecentFile[]>;
    /** Keeps a copy of unsaved work, in case the app or computer stops. */
    keepRecovery(copy: RecoveryCopy): Promise<void>;
    discardRecovery(documentId: string): Promise<void>;
    recoverable(): Promise<RecoveryCopy[]>;
    /** A file opened from the desktop, including the one that started the app. */
    onOpenRequest(listener: (path: string) => void): () => void;
  };

  updates: {
    state(): Promise<UpdateState>;
    onState(listener: (state: UpdateState) => void): () => void;
    check(): void;
    download(): void;
    install(): void;
  };

  logs: DeviceLogs;

  core: {
    /** The port itself arrives as a window message, because ports cannot cross the bridge. */
    connect(): void;
    onStopped(listener: (final: boolean) => void): () => void;
  };

  window: {
    onCloseRequest(listener: () => void): () => void;
    close(): void;
    toggleFullScreen(): void;
    zoom(change: 'in' | 'out' | 'reset'): void;
    toggleDevTools(): void;
  };
}

export type ThemeChoice = 'system' | 'dark' | 'light';
export type ExternalLink = 'releases' | 'issues';

export interface TitleBarColors {
  background: string;
  ink: string;
}

export interface OpenedFile {
  path: string;
  name: string;
  text: string;
}

export interface ChooseRequest {
  title: string;
  fileType: string;
  extensions: string[];
}

export interface SaveRequest {
  path: string | null;
  suggestedName: string;
  text: string;
}

export interface SavedFile {
  path: string;
  name: string;
}

export interface RecentFile {
  path: string;
  name: string;
  folder: string;
  openedAt: number;
}

export interface RecoveryCopy {
  documentId: string;
  title: string;
  path: string | null;
  text: string;
  savedAt: number;
}

export type UpdateState =
  | { kind: 'unavailable'; reason: string }
  | { kind: 'idle'; checkedAt: number | null }
  | { kind: 'checking' }
  | { kind: 'available'; version: string; notes: string }
  | { kind: 'downloading'; version: string; notes: string; percent: number }
  | { kind: 'ready'; version: string; notes: string }
  | { kind: 'installing'; version: string }
  | { kind: 'failed'; message: string };

/** Marks the window message that carries the core's port. */
export const CORE_PORT_MESSAGE = 'livebench:core-port';
