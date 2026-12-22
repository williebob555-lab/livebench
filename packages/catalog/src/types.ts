import type { Sound } from '@livebench/protocol';

/** Grid units; one unit is 2.54 mm. Integer for everything that connects. */
export interface Point {
  x: number;
  y: number;
}

export type ParamValue = number | string | boolean;

export type PartCategory =
  | 'power'
  | 'passive'
  | 'semiconductor'
  | 'integrated'
  | 'electromechanical'
  | 'audio'
  | 'instrument';

export interface TerminalDefinition {
  /** Stable key used by wires, for example 'anode'. */
  id: string;
  /** Shown to the user. */
  label: string;
  /** Relative to the part's origin, before rotation. */
  at: Point;
  /** Direction in which a wire naturally leaves the terminal. */
  leaves: 'left' | 'right' | 'up' | 'down';
  /** Normal to leave open, such as an unused input. Never reported as unconnected. */
  optional?: boolean;
}

interface ParamBase {
  /** The field name the engine uses for this parameter. */
  id: string;
  label: string;
  /** One sentence on what changing this does. */
  help: string;
  /** Shown only when the user opens the full parameter list. */
  advanced?: boolean;
  /** Read by the session instead of the engine, for example which speaker to use. */
  session?: boolean;
}

export interface NumberParam extends ParamBase {
  kind: 'number';
  /** SI unit symbol, or '' for a plain number. */
  unit: string;
  default: number;
  min: number;
  max: number;
  scale: 'linear' | 'log';
  /** Offer standard component values while editing. */
  series?: 'E12' | 'E24' | 'E96';
}

export interface ChoiceParam extends ParamBase {
  kind: 'choice';
  default: string;
  options: { value: string; label: string }[];
}

export interface SwitchParam extends ParamBase {
  kind: 'switch';
  default: boolean;
}

/** The path of a file on this computer, or '' for none. */
export interface FileParam extends ParamBase {
  kind: 'file';
  default: '';
  /** What the files are, for example 'Audio files'. */
  fileType: string;
  extensions: string[];
}

export type ParamDefinition = NumberParam | ChoiceParam | SwitchParam | FileParam;

/** Vector symbol in grid units, drawn by the workspace. */
export interface SymbolDefinition {
  /** Selection and collision box. */
  bounds: { x: number; y: number; width: number; height: number };
  strokes: { d: string; fill?: 'solid' | 'body'; weight?: 'normal' | 'heavy' }[];
}

/** Explanations in layers, from a glance to the physics. Markdown. */
export interface Explanation {
  summary: string;
  howItWorks: string;
  inDepth: string;
}

/** One of the engine devices that a part such as an instrument consists of. */
export interface ModelDevice {
  /** Unique within the part. The engine knows the device as `deviceId(part, id)`. */
  id: string;
  model: string;
  /** The part's terminal for each terminal of the model, in the model's order. */
  terminals: string[];
  params: Record<string, ParamValue>;
}

export interface PartDefinition {
  type: string;
  name: string;
  /** Prefix of generated names: 'R' gives R1, R2 and so on. */
  prefix: string;
  category: PartCategory;
  /** Extra words that should find this part in search. */
  keywords: string[];
  terminals: TerminalDefinition[];
  params: ParamDefinition[];
  symbol: SymbolDefinition;
  explanation: Explanation;
  /**
   * How the part enters the simulation. 'ground' ties its terminal's net to net 0.
   * 'devices' is for a part made of several models. `earthed` terminals are joined to mains earth,
   * which is net 0, inside the part. 'none' is for parts that only annotate or measure.
   */
  simulation:
    | {
        kind: 'model';
        model: string;
        /** What a sound part is joined to. Pure. */
        sound?(params: Record<string, ParamValue>): Sound;
      }
    | {
        kind: 'devices';
        earthed: string[];
        /** Pure. Runs again whenever a parameter changes. */
        devices(params: Record<string, ParamValue>): ModelDevice[];
      }
    | { kind: 'ground' }
    | { kind: 'none' };
}
