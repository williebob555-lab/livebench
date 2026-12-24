import type { DeviceLogs, MusicFiles } from '@livebench/module';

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
    /** Asks for a small text file and reads it. Returns null if the user cancelled. */
    readText(request: ChooseRequest): Promise<{ name: string; text: string } | null>;
    /** Asks where to save something that is no circuit. Returns its path, or null if cancelled. */
    export(request: ExportRequest): Promise<string | null>;
    openPath(path: string): Promise<OpenedFile>;
    /**
     * `path` is relative to the LiveBench folder. `text` is written if there is no such file. With
     * `restart`, one that is there moves to the "Older versions" folder first.
     */
    openOrCreate(path: string, text: string, restart: boolean): Promise<OpenedFile>;
    /** With no path, asks where to save. Returns null if the user cancelled. */
    save(request: SaveRequest): Promise<SavedFile | null>;
    recent(): Promise<RecentFile[]>;
    forgetRecent(path: string): Promise<RecentFile[]>;
    /** Keeps a copy of unsaved work, in case the app or computer stops. */
    /** Tells that the window shows what it has just opened, so that saving may replace it. */
    accept(path: string): Promise<void>;
    /** Of the circuit that is open now. */
    keepRecovery(copy: RecoveryCopy): Promise<void>;
    discardRecovery(documentId: string): Promise<void>;
    /** Unsaved work from before. Claim it to go on with it, or drop it. */
    recoverable(): Promise<RecoverableWork[]>;
    claimRecovery(work: RecoverableWork): Promise<void>;
    dropRecovery(key: string): Promise<void>;
    /** A file opened from the desktop, including the one that started the app. */
    onOpenRequest(listener: (path: string) => void): () => void;
    /** Another program, such as a sync service, has replaced the open file. */
    onReplaced(listener: (path: string) => void): () => void;
  };

  /** The folder with all circuits and the campaign, which can be synced between devices. */
  folder: {
    state(): Promise<FolderState>;
    /** Asks for a folder. Returns null if the user cancelled. */
    choose(): Promise<FolderState | null>;
    /** Goes on with the folder that was `found`. */
    useFound(): Promise<FolderState>;
    /** Moves one version of a circuit to the "Older versions" folder. */
    setAside(path: string): Promise<void>;
    /** Does so with every circuit of a challenge from before this run of the campaign. */
    retireChallenges(run: number): Promise<void>;
    /** Moves a circuit within the folder. Fails if there already is a file at `to`. */
    rename(from: string, to: string): Promise<void>;
    /** Shows it in the system's file manager. */
    reveal(): void;
    onChange(listener: () => void): () => void;
  };

  updates: {
    state(): Promise<UpdateState>;
    onState(listener: (state: UpdateState) => void): () => void;
    check(): void;
    download(): void;
    install(): void;
  };

  logs: DeviceLogs;
  music: MusicFiles;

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
  /** There was no such file, so it was made. */
  created?: boolean;
  /** Where the circuit is now that was in its place before. */
  earlier?: string;
}

export interface ChooseRequest {
  title: string;
  fileType: string;
  extensions: string[];
}

export interface ExportRequest {
  title: string;
  /** Without the extension. */
  suggestedName: string;
  fileType: string;
  /** Without the dot. */
  extension: string;
  content: string | Uint8Array;
}

export interface SaveRequest {
  path: string | null;
  suggestedName: string;
  text: string;
}

export interface SavedFile {
  path: string;
  name: string;
  /** Where the version of another device was put, if there was one that this app had not seen. */
  otherVersion: string | null;
}

export interface FolderState {
  /** Null until the user has chosen a folder. */
  path: string | null;
  /** The folder was chosen but cannot be read now. */
  missing: boolean;
  /** Where it may be instead. */
  found: string | null;
  /** Set once after it has changed its place, so that open files are looked for in the new one. */
  moved: { from: string; to: string; byItself: boolean } | null;
  /** Newest first. */
  circuits: FolderCircuit[];
}

export interface FolderCircuit {
  path: string;
  name: string;
  /** Inside the LiveBench folder, or '' at its top. */
  folder: string;
  changedAt: number;
  /** Second versions that a sync conflict has left. */
  otherVersions: { path: string; changedAt: number }[];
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

export interface RecoverableWork extends RecoveryCopy {
  /** Tells copies of the same circuit apart. */
  key: string;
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
