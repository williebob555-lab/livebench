import type { PartCategory, TruthTable } from '@livebench/catalog';

/** A manufacturer's document that values were taken from. */
export interface Source {
  maker: string;
  title: string;
  /** Revision or date as printed on the document. */
  edition: string;
  url: string;
}

/** What can be read from the part of this kind that is on the bench. */
export type Probe =
  /** Voltage from the first to the second terminal. */
  | { across: [string, string] }
  /** Current into a terminal. */
  | { into: string }
  | { reading: 'power' | 'temperature' };

/** A measurement at a data sheet's test conditions, made on the part's model by the engine. */
export type Check =
  | { measure: 'forward'; current: number }
  | { measure: 'zener'; current: number }
  /** Current while it blocks this voltage. */
  | { measure: 'leakage'; voltage: number }
  | { measure: 'gain' | 'vbe'; vce: number; ic: number }
  | { measure: 'vce-sat' | 'vbe-sat'; ic: number; ib: number }
  | { measure: 'threshold'; id: number }
  | { measure: 'on-resistance'; vgs: number; id: number }
  | { measure: 'regulated'; vin: number; load: number }
  /** A value that the model has directly, times `factor`. */
  | { measure: 'param'; param: string; factor?: number };

interface Row {
  name: string;
  /** As printed in data sheets. `_` starts a subscript: 'V_CEO'. */
  symbol?: string;
  /** Test conditions: 'I_C = 10 mA, V_CE = 1 V'. */
  at?: string;
  unit: string;
  /** What it means for someone who builds with the part. */
  meaning?: string;
  /** Index into the sheet's sources. The first one if left out. */
  source?: number;
}

/** An absolute maximum. Beyond it the part may be damaged. */
export interface Rating extends Row {
  max: number;
  min?: number;
  probe?: Probe;
}

/** Something measured. At least one of min, typ and max is there. */
export interface Characteristic extends Row {
  min?: number;
  typ?: number;
  max?: number;
  check?: Check;
}

export interface Pin {
  number: number;
  /** Short, as in a data sheet: 'V_CC'. */
  name: string;
  /** The terminal of the part in the catalog. */
  terminal?: string;
  does: string;
}

export type Drawing =
  | { kind: 'TO-92' | 'TO-220' | 'TO-126' }
  | { kind: 'DIP' }
  /** Lengths in millimetres. The band is at pin 2. */
  | {
      kind: 'axial';
      body: 'glass' | 'plastic' | 'coated';
      length: number;
      diameter: number;
      lead: number;
      hasBand?: boolean;
    }
  /** Something round or flat that stands on two or three legs. */
  | { kind: 'upright'; body: UprightBody; width: number; height: number; pitch: number };

export type UprightBody =
  | 'can'
  | 'disc'
  | 'led'
  | 'photoresistor'
  | 'crystal'
  | 'tube'
  | 'trimmer'
  | 'potentiometer'
  | 'button'
  | 'slide'
  | 'toggle';

/** The same type number with its pins in another order, or with other limits. */
export interface Variant {
  what: string;
  source?: number;
}

export interface Lesson {
  title: string;
  /** Paragraphs are separated by blank lines. */
  text: string;
}

export interface DataSheet {
  /** The type number, or the name of an assortment. */
  id: string;
  /** What is printed on the part, if the id does not fit on it. */
  marking?: string;
  kind: string;
  category: PartCategory;
  /** What stands for it on the bench. Left out while the simulation does not have it. */
  part?: { type: string; preset?: string };
  /** Other names that lead here. */
  aliases?: string[];
  /** What it is for, in one or two sentences. */
  lead: string;
  drawing?: Drawing;
  packageName: string;
  /** Size and spacing of the legs, for getting it into a breadboard. */
  fit?: string;
  pins: Pin[];
  /** Terminal that the voltages of the pins are given against, if it is not the usual one. */
  against?: string;
  /** How to find pin 1, or the marked end. */
  orientation: string;
  variants?: Variant[];
  ratings: Rating[];
  characteristics: Characteristic[];
  truth?: TruthTable;
  lessons: Lesson[];
  /** How to check a real one with the instruments on the bench. */
  test: string;
  sources: Source[];
}
