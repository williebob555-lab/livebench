import type { CircuitDocument, CompiledCircuit, DocumentStore } from '@livebench/document';
import type { CircuitStatus, CoreError } from '@livebench/protocol';
import type { Materials, Observable, Readable } from '@livebench/ui';
import { createContext, useContext } from 'react';
import type { BenchAccess } from './access.ts';
import type { AudioLink } from './audio-link.ts';
import type { Controls } from './controls.ts';
import type { CoreClient } from './core-client.ts';
import type { Cues } from './cues.ts';
import type { DeviceLogs } from './device-logs.ts';
import type {
  DeviceContribution,
  FaceComponent,
  LessonInfo,
  PictureComponent,
  PinContribution,
  ToolDisplay,
} from './module.ts';
import type { MusicFiles } from './music.ts';
import type { Pins } from './pins.ts';
import type { References } from './references.ts';
import type { SettingsStore } from './settings.ts';
import type { ValueInHand } from './value-in-hand.ts';

export interface Notice {
  tone: 'info' | 'problem';
  title: string;
  detail?: string;
  action?: { label: string; run(): void };
}

export interface FileRequest {
  title: string;
  /** What the files are, for example 'Audio files'. */
  fileType: string;
  /** Without the dot. */
  extensions: string[];
}

export interface SaveFileRequest {
  title: string;
  /** Without the extension. */
  suggestedName: string;
  /** What the file is, for example 'Picture'. */
  fileType: string;
  /** Without the dot. */
  extension: string;
  content: string | Uint8Array;
}

/**
 * The circuit as the core is simulating it. It can be older than the open document for a moment,
 * so frames must always be read against this one.
 */
export interface LiveCircuit {
  document: CircuitDocument;
  compiled: CompiledCircuit;
  /** Names of each device's readings, in frame order. Devices are in netlist order. */
  readings: string[][];
}

export interface DataSheets {
  has(type: string, preset?: string): boolean;
  /** Opens the sheet beside the bench. */
  open(type: string, preset?: string): void;
}

export interface Lessons {
  /** Empty if no module has any. */
  all: readonly LessonInfo[];
  /** How many steps of each lesson are done, by its id. */
  reached: Readable<Readonly<Record<string, number>>>;
  open(id: string): void;
}

/** What the shell offers to every feature. */
export interface BenchContext {
  /** The open circuit, or null on the start screen. Watch it: opening a file replaces it. */
  circuit: Readable<DocumentStore | null>;
  core: CoreClient;
  /** Sound devices, their settings and live levels. */
  audio: AudioLink;
  /** Tells whoever makes sounds about moments that are not visible in the circuit. */
  cues: Cues;
  /** Recordings to play as music, apart from any circuit. */
  music: MusicFiles;
  /** What the core has accepted and is simulating. Null while nothing is loaded. */
  live: Readable<LiveCircuit | null>;
  /** Why the newest version of the circuit cannot be simulated, or null if it can. */
  circuitError: Readable<CoreError | null>;
  /** Parts that have failed by the moment shown, and why time stopped, if it did. */
  status: Readable<CircuitStatus | null>;
  /** Ids of the selected parts, wires, junctions and notes. Set by the workspace. */
  selection: Observable<ReadonlySet<string>>;
  /** What the open circuit may use. Set by the campaign, read by everything that offers parts. */
  access: Observable<BenchAccess>;
  settings: SettingsStore;
  /** A value that is being dragged onto a part, or was just copied for one. */
  valueInHand: ValueInHand;
  /** What the parts of the open circuit are set to and what is measured on them, by name. */
  references: References;
  /** Which key or mouse gesture does what, as the user has it. */
  controls: Controls;
  /** Small files that modules share between devices through the LiveBench folder. */
  logs: DeviceLogs;
  /** The front panels of all modules, by part type. Shown by the bench. */
  faces: Readonly<Record<string, FaceComponent>>;
  /** What modules add to the inspector, by part type. */
  insights: Readonly<Record<string, FaceComponent>>;
  /** Still pictures of instruments, by part type. For the shop and other places without a circuit. */
  pictures: Readonly<Record<string, PictureComponent>>;
  /** Data sheets of real parts, by part type and preset. */
  dataSheets: DataSheets;
  /** Pages that explain one idea each. */
  lessons: Lessons;
  /** Where instruments have their displays, by part type. */
  displays: Readonly<Record<string, (model: string | undefined) => ToolDisplay | undefined>>;
  /** What brings parts that the bench draws itself to life, by part type. */
  devices: Readonly<Record<string, DeviceContribution>>;
  /** What the user has pinned over the bench. */
  pins: Pins;
  /** What modules offer to be pinned, by id. */
  pinnable: Readonly<Record<string, PinContribution>>;
  /** The theme in effect, after resolving 'follow the system'. */
  theme: Readable<'dark' | 'light'>;
  /** What the workbench is made of. A canvas reads its colours again when this or the theme changes. */
  materials: Readable<Materials>;
  runCommand(id: string): void;
  /** Opens a panel, or brings it to the front. */
  showPanel(id: string): void;
  /** Brings a panel to the front for a moment. The function puts back what was there before. */
  peekPanel(id: string): () => void;
  /** The module's screen that covers the bench or start screen, if any. */
  screen: Readable<{ id: string; title: string } | null>;
  /** Covers the bench with a module's screen, or goes back to the bench with null. */
  showScreen(id: string | null): void;
  /**
   * Opens a circuit file below the LiveBench folder, with forward slashes in its path, and creates
   * it first if there is none. Resolves to null if the user cancelled or it was not possible. With
   * `restart`, one that is there moves to the "Older versions" folder, and the user is told.
   */
  openCircuit(
    path: string,
    create: () => CircuitDocument,
    options?: { restart?: boolean },
  ): Promise<'opened' | 'created' | null>;
  /**
   * Moves the circuits of challenges from before this run of the campaign to the "Older versions"
   * folder. If one of them is open, it is saved and closed first. Circuits of the user's own stay.
   */
  retireChallenges(run: number): Promise<void>;
  /**
   * Opens a prepared circuit as a new one that has not been saved. Resolves to false if the user
   * cancelled.
   */
  startCircuit(document: CircuitDocument): Promise<boolean>;
  notify(notice: Notice): void;
  /** Lets the user pick a file on this computer. Returns its path, or null if they cancelled. */
  chooseFile(request: FileRequest): Promise<string | null>;
  /** Lets the user pick a small text file and reads it. Null if they cancelled, fails if too large. */
  readTextFile(request: FileRequest): Promise<{ name: string; text: string } | null>;
  /** Lets the user save something on this computer. Returns its path, or null if they cancelled. */
  saveFile(request: SaveFileRequest): Promise<string | null>;
}

const Context = createContext<BenchContext | null>(null);

export const BenchProvider = Context.Provider;

export function useBench(): BenchContext {
  const context = useContext(Context);
  if (!context) throw new Error('useBench needs a BenchProvider above it');
  return context;
}
