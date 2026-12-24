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
  | 'logic'
  | 'electromechanical'
  | 'audio'
  | 'instrument';

/** What a terminal of a digital part is for. 'both' is an input or an output, by turns. */
export type TerminalRole = 'input' | 'output' | 'both' | 'supply' | 'ground';

export interface TerminalDefinition {
  /** Stable key used by wires, for example 'anode'. */
  id: string;
  /** Shown to the user. */
  label: string;
  /** What it does, in one sentence. */
  help?: string;
  role?: TerminalRole;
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
  /** Not for the engine, for example which speaker to use or how large an LED is. */
  session?: boolean;
}

export interface NumberParam extends ParamBase {
  kind: 'number';
  /** SI unit symbol, or '' for a plain number. */
  unit: string;
  default: number;
  /** What the engine accepts. */
  min: number;
  max: number;
  /** The span worth exploring, offered as a slider. Without it only a number can be entered. */
  range?: [number, number];
  scale: 'linear' | 'log';
  /** Offer standard component values while editing. */
  series?: 'E12' | 'E24' | 'E96';
}

export interface ChoiceParam extends ParamBase {
  kind: 'choice';
  /** Numbers where the engine takes a number, which it does for all its own parameters. */
  default: string | number;
  options: { value: string | number; label: string }[];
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

/** One cycle of a waveform that was drawn. Read it with `readWave`. */
export interface WaveParam extends ParamBase {
  kind: 'wave';
  default: '';
}

export type ParamDefinition = NumberParam | ChoiceParam | SwitchParam | FileParam | WaveParam;

/** A path inside a part along which current visibly flows. One continuous SVG path. */
export interface Conductor {
  d: string;
  /** The terminal at the start of the path. Its current is the one shown. */
  from: string;
  /** The terminal at the end. The colour then shows the voltage falling along the path. */
  to?: string;
}

export interface Stroke {
  d: string;
  fill?: 'solid' | 'body';
  weight?: 'normal' | 'heavy' | 'fine';
}

/** Vector symbol in grid units, drawn by the workspace. */
export interface SymbolDefinition {
  /** Selection and collision box. */
  bounds: { x: number; y: number; width: number; height: number };
  conductors?: Conductor[];
  strokes?: Stroke[];
  /** Short text inside the symbol. It stays upright when the part turns. */
  marks?: { text: string; at: Point }[];
  /** Conductors that depend on an engine reading, such as a relay's contact. */
  states?: { reading: string; off: Conductor[]; on: Conductor[] };
  lights?: Light[];
}

/** Light given off, driven by an engine reading from 0 to 1. */
export interface Light {
  reading: string;
  color: string;
  at: Point;
  /** How far it shines. */
  radius: number;
  /** The shape of the glowing area. Without it the light comes from a point. */
  d?: string;
}

/** The real part seen from above, for use on a breadboard. */
export interface PackageDefinition {
  outline:
    | 'TO-92'
    | 'TO-220'
    | 'DIP'
    | 'slide-switch'
    | 'DIP-switch'
    | 'LED-bar'
    | 'digit'
    | 'tactile';
  /** Pin positions, relative to the part's origin, by terminal. Every terminal has one. */
  terminals: Record<string, Point>;
  /** All legs of a chip in pin order, those the model does not use included. */
  legs?: Point[];
  symbol: SymbolDefinition;
  /** Where its controls are, if it has any. */
  controls?: PartControl[];
}

export interface BoardHole {
  /** The terminal of the board that this hole is. */
  id: string;
  at: Point;
  /** Index into `joined`: the strip of metal under it. */
  strip: number;
}

/** What other parts are plugged into, with what is printed on it, in grid units. */
export interface BoardDefinition {
  holes: BoardHole[];
  /** It is an object of its own, not plain plastic in the colours of the theme. */
  hasOwnLook?: boolean;
  /** Parts and wires are soldered into its holes, instead of pushed in. */
  isSoldered?: boolean;
  /** What is plugged in is measured on its own, so it needs no ground. */
  needsNoGround?: boolean;
  labels: { text: string; at: Point }[];
  rails: { sign: 'plus' | 'minus'; from: Point; to: Point }[];
  /** The groove between the halves of a breadboard. */
  channel?: { x: number; y: number; width: number; height: number };
  /** Holes for screws. */
  mounts?: Point[];
}

interface Pressed {
  /** Where it is pressed. The middle of the part if this is left out. */
  area?: { x: number; y: number; width: number; height: number };
}

/** How a part is operated directly on the bench. */
export type PartControl =
  | ({ kind: 'toggle'; param: string } & Pressed)
  /** On only while it is held down. */
  | ({ kind: 'push'; param: string } & Pressed)
  /** Counts one up with every click. */
  | ({ kind: 'pulse'; param: string } & Pressed)
  /** Starts something that is not part of the circuit. See `BenchModule.devices`. */
  | ({ kind: 'press' } & Pressed)
  /** A handle that moves between two points as a number parameter goes from min to max. */
  | { kind: 'slide'; param: string; from: Point; to: Point }
  /** A knob that is turned by the end of its pointer, from KNOB.from over KNOB.sweep degrees. */
  | { kind: 'turn'; param: string; at: Point; radius: number };

/** How far knobs turn, in degrees clockwise from pointing right. */
export const KNOB = { from: -240, sweep: 300 };

/** A real part whose values the engine knows by this name. */
export interface PartPreset {
  id: string;
  /** What sets it apart from the others, in one line. */
  description: string;
  /** Its values. The engine uses its own copy; this one is for showing them. */
  params: Record<string, number>;
}

/** A connector on the front of an instrument. */
export interface FaceSocket {
  /** Centre of the connector, as fractions of the face's width and height. */
  at: Point;
  /**
   * What is at the loose end of its cable. Without it there is no cable, only a place where a
   * probe can be put. A clip at the same place as a probe is that probe's ground clip.
   */
  lead?: 'probe' | 'clip' | 'plug';
  /** How the cable plugs in. A probe on a 'bnc' is an oscilloscope's, with a spring hook. */
  connector?: 'bnc' | 'banana';
  /** The switch parameter that a slide switch on the probe shows, on for 10X. */
  switch?: string;
  /** As #rrggbb. */
  color?: string;
}

/**
 * For parts that show a live front panel on the bench instead of a symbol. The panel itself is a
 * component that a BenchModule registers in `faces`. Such a part is connected with its leads, not
 * with wires, and never turns.
 */
export interface FaceDefinition {
  /** Width divided by height. */
  aspect: number;
  /**
   * The body that casts a shadow, where the drawing does not fill its rectangle. The radius of its
   * corners and the space on each side, from the top clockwise, as fractions of the width.
   */
  body?: { radius: number; inset: [number, number, number, number] };
  /** In grid units. The user can resize the part between these. */
  width: { default: number; min: number; max: number };
  /** By terminal id. */
  sockets: Record<string, FaceSocket>;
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

/** H and L are high and low, X is either, and an arrow is the moment a clock changes. */
export type LogicCell = 'H' | 'L' | 'X' | '↑' | '↓';

/** What a digital part does, as in its data sheet. */
export interface TruthTable {
  /** Headings of the inputs and of what comes out. */
  inputs: string[];
  results: string[];
  rows: { inputs: LogicCell[]; results: string[] }[];
  /** The gates or flip-flops in the chip that all work like this, with their input terminals. */
  units: { name: string; inputs: string[] }[];
}

export interface PartDefinition {
  type: string;
  name: string;
  /** Prefix of generated names: 'R' gives R1, R2 and so on. */
  prefix: string;
  category: PartCategory;
  /** Extra words that should find this part in search. */
  keywords: string[];
  /** Only comes with a challenge, so the parts list does not offer it. */
  isUnlisted?: boolean;
  terminals: TerminalDefinition[];
  params: ParamDefinition[];
  symbol: SymbolDefinition;
  /** For parts that look different depending on their settings, such as a switch. */
  symbolFor?(params: Record<string, ParamValue>, preset?: string): SymbolDefinition;
  /** Parameters written next to the part on the bench. */
  label?: string[];
  /** For parts whose settings decide which of them matter. */
  labelFor?(params: Record<string, ParamValue>): string[];
  presets?: PartPreset[];
  /** The real part a new one starts as. */
  defaultPreset?: string;
  controls?: PartControl[];
  /** All there is to see is on its face, such as a display. Its case does not turn to glass. */
  readFromOutside?: boolean;
  face?: FaceDefinition;
  /** Other front panels, for the simpler models of an instrument. Read them with `faceOf`. */
  models?: Record<string, FaceDefinition>;
  /** Groups of terminals that are one piece of metal inside the part. */
  joined?: string[][];
  /** It holds a voltage between its first two terminals, so a wire from one to the other is a short. */
  isSupply?: boolean;
  /** It is meant to be hot, like the filament of a lamp, so heat is not shown as a danger. */
  isHeater?: boolean;
  /** For a breadboard or socket. Its holes are its terminals, and other parts are plugged into them. */
  board?: BoardDefinition;
  /** Where its screen is, in grid units. A module fills it, see `BenchModule.devices`. */
  screen?: { x: number; y: number; width: number; height: number };
  /**
   * The real part, if its pins are not where the symbol has them. Pins can differ between presets.
   * A part changes to it while it is on a breadboard. Undefined if it does not fit on one.
   */
  packageFor?(params: Record<string, ParamValue>, preset?: string): PackageDefinition | undefined;
  /** For digital parts: what their outputs do. The inspector marks where the part is right now. */
  truth?: TruthTable;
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
        /** Whether it tests a part with a current of its own, which then needs no ground. */
        testsParts?(params: Record<string, ParamValue>): boolean;
      }
    | { kind: 'ground' }
    | { kind: 'none' };
}
