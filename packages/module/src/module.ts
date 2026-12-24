import type { CircuitDocument } from '@livebench/document';
import type { Readable } from '@livebench/ui';
import type { ComponentType, FunctionComponent } from 'react';
import type { BenchContext } from './context.ts';
import type { Corner } from './pins.ts';

/** What a feature package adds to the app. See docs/ARCHITECTURE.md, section 8. */
export interface BenchModule {
  id: string;
  panels?: PanelContribution[];
  screens?: ScreenContribution[];
  /** Sections of the start screen. */
  home?: HomeContribution[];
  commands?: CommandContribution[];
  gestures?: GestureContribution[];
  settings?: SettingsContribution[];
  status?: StatusContribution[];
  /** What has to be at hand everywhere: buttons in the title bar, which is above every page. */
  tools?: ToolContribution[];
  /**
   * Live front panels, by part type. The bench shows one for every such part, in a box with the
   * size and aspect ratio of the part's `face` in the catalog. The panel fills that box. A press
   * that it leaves alone moves the part; a wheel event it leaves alone zooms the bench.
   */
  faces?: Record<string, FaceComponent>;
  /** Shown in the inspector under the readings of a selected part, by part type. */
  insights?: Record<string, FaceComponent>;
  /** Still pictures of the models of a part, by part type. They fill the width they are given. */
  pictures?: Record<string, PictureComponent>;
  /** Shows what is known about real parts. At most one module has it. */
  dataSheets?: DataSheetsContribution;
  /** Pages that explain one idea each. At most one module has them. */
  lessons?: LessonsContribution;
  /**
   * Where the display of an instrument is on its front panel, by part type, so that the user can pin
   * it to the screen. Undefined for a model without one.
   */
  displays?: Record<string, (model: string | undefined) => ToolDisplay | undefined>;
  /** Parts that the bench draws itself, but a module brings to life. By part type. */
  devices?: Record<string, DeviceContribution>;
  /** Cards that the user can pin over the bench. Put them up with `BenchContext.pins.toggle`. */
  pins?: PinContribution[];
  /** Runs once after the window has opened. The returned function runs before it closes. */
  start?(context: BenchContext): (() => void) | undefined;
}

export type FaceComponent = ComponentType<{ partId: string }>;
/** `model` is one of the part's `models` in the catalog, or anything else for its best one. */
export type PictureComponent = ComponentType<{ model: string }>;

export interface DeviceContribution {
  /**
   * What the part's `screen` in the catalog shows. Gives the same picture for the same part of the
   * open circuit every time.
   */
  picture?(context: BenchContext, partId: string): LivePicture;
  /** Its control of the kind 'press' was clicked. */
  press?(context: BenchContext, partId: string): void;
}

export interface LivePicture {
  /** With the aspect ratio of the screen. Its size never changes. */
  canvas: HTMLCanvasElement;
  /** Calls back whenever something else is on the canvas. Returns how to stop. */
  subscribe(listener: () => void): () => void;
}

/** A part of a front panel, in fractions of its width and height. */
export interface ToolDisplay {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface PinContribution {
  id: string;
  title: string;
  /** It sets the height of its card. While it returns null, there is no card. */
  component: ComponentType;
  /** Where the card goes the first time. */
  corner: Corner;
}

export interface PanelContribution {
  id: string;
  title: string;
  component: FunctionComponent;
  /**
   * Where it appears in the default layout. The user can move it anywhere afterwards. A floating
   * one is closed at first, and its command also closes it again. When it opens, the text cursor
   * goes to its element with `data-first-focus`. Away from the bench, it opens beside the page.
   */
  placement: 'centre' | 'left' | 'right' | 'below' | 'closed' | 'floating';
  /** Where a closed panel opens, next to the centre. Below it if this is left out. */
  opens?: 'left' | 'right' | 'below';
  /** Preferred width at the sides and floating, or height below, in pixels. */
  size?: number;
  /** The narrowest that it can be used, in pixels. */
  minimumWidth?: number;
  /** Whether the panel has something to say about this circuit. Without it, always. */
  suits?: (circuit: CircuitDocument) => boolean;
  /** For the command that shows the panel, where 'Show' and its title do not say enough. */
  command?: Partial<Pick<CommandContribution, 'title' | 'description' | 'keywords' | 'shortcut'>>;
}

export interface DataSheetsContribution {
  has(type: string, preset?: string): boolean;
  open(context: BenchContext, type: string, preset?: string): void;
}

export interface LessonInfo {
  id: string;
  title: string;
  /** The question that it answers. */
  summary: string;
  steps: number;
}

export interface LessonsContribution {
  /** In the order in which they build on each other. */
  all: readonly LessonInfo[];
  /** How many steps of each lesson are done, by its id. Lessons that were not begun are missing. */
  reached(context: BenchContext): Readable<Readonly<Record<string, number>>>;
  /** The lesson leads back to the screen that it was opened from. */
  open(context: BenchContext, id: string): void;
}

/** A page that fills the window below the title bar, in place of the bench or start screen. */
export interface ScreenContribution {
  id: string;
  title: string;
  component: FunctionComponent;
}

export interface HomeContribution {
  id: string;
  component: FunctionComponent;
}

export type MenuName = 'File' | 'Edit' | 'View' | 'Simulation' | 'Help';

export interface CommandContribution {
  /** Namespaced, for example 'workspace.rotate'. */
  id: string;
  title: string;
  /** One sentence for people who do not know the term yet. Shown in tooltips and search. */
  description: string;
  icon?: ComponentType;
  /** Extra words that should find it in search. */
  keywords?: string[];
  /**
   * For example 'Mod+Shift+Z' or 'R'. Mod is Ctrl. Without a modifier it is ignored while typing.
   * The user can change it, so ask `BenchContext.controls` for the key to show.
   */
  shortcut?: string | string[];
  menu?: { name: MenuName; group: number };
  /** The heading among the keys that the user can change. The name of its menu if left out. */
  group?: string;
  /** Evaluated whenever the command is shown or run. */
  enabled?(context: BenchContext): boolean;
  run(context: BenchContext): void | Promise<void>;
}

/** A mouse action that the user can assign. Ask `BenchContext.controls.isGesture` for it. */
export interface GestureContribution {
  id: string;
  title: string;
  description: string;
  /**
   * Modifiers and Wheel, or a button with Drag or Click: 'Shift+Wheel', 'MiddleDrag',
   * 'Shift+LeftClick', 'Space+LeftDrag'. A modifier alone, such as 'Alt', is one to hold meanwhile.
   */
  defaults: string[];
}

export interface SettingsContribution {
  id: string;
  title: string;
  component: ComponentType;
}

export interface ToolContribution {
  id: string;
  component: ComponentType;
}

export interface StatusContribution {
  id: string;
  side: 'left' | 'right';
  component: ComponentType;
}
