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
}

interface ParamBase {
  /** The field name the engine uses for this parameter. */
  id: string;
  label: string;
  /** One sentence on what changing this does. */
  help: string;
  /** Shown only when the user opens the full parameter list. */
  advanced?: boolean;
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

export type ParamDefinition = NumberParam | ChoiceParam | SwitchParam;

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
   * 'none' is for parts that only annotate or measure.
   */
  simulation: { kind: 'model'; model: string } | { kind: 'ground' } | { kind: 'none' };
}
