import type { ParamValue, Point } from '@livebench/catalog';

export type { ParamValue, Point };

export type PartId = string;
export type JunctionId = string;
export type WireId = string;
export type NoteId = string;
export type Rotation = 0 | 90 | 180 | 270;

export interface Part {
  id: PartId;
  /** Catalog type, for example 'resistor'. */
  type: string;
  /** Unique label on the bench, for example 'R1'. */
  name: string;
  at: Point;
  rotation: Rotation;
  mirrored: boolean;
  /** A real part such as '2N3904'. Its values apply where `params` has none. */
  preset?: string;
  /** Which model of an instrument it is. Missing means the best one. */
  model?: string;
  /** Values the user set, in SI base units. */
  params: Record<string, ParamValue>;
  /**
   * Formulas for some of the `params`, which follow the settings of other parts. '2 * {r1/resistance}'
   * has the part's id in it, so it survives a new name. `params` always has the result.
   */
  links?: Record<string, string>;
  /** On a breadboard, where it is its real package with real pins and not a symbol. */
  onBoard?: boolean;
  /** Width on the bench in grid units, for parts with a front panel. Their `at` is the top left. */
  width?: number;
  /** Where the ends of an instrument's cables are, by terminal. Missing ones hang at the socket. */
  leads?: Record<string, Lead>;
}

/** What a probe or clip touches. */
export type LeadTarget = Endpoint | { wire: WireId };

/** The free end of an instrument's cable. Unlike a wire it can be moved while everything runs. */
export interface Lead {
  /** Position of the tip on the bench. It need not be on the grid. */
  at: Point;
  /** Missing while the tip lies on the bench without touching anything. */
  on?: LeadTarget;
}

/** A point where wires join without a part. */
export interface Junction {
  id: JunctionId;
  at: Point;
}

export type Endpoint = { part: PartId; terminal: string } | { junction: JunctionId };

export interface Wire {
  id: WireId;
  from: Endpoint;
  to: Endpoint;
  /** Corners between the ends, in order. */
  via: Point[];
  /** Set once the user shaped the path. Other wires find a new path when their ends move. */
  shaped?: boolean;
  /** Set if its pieces may be slanted. Other wires only turn in right angles. */
  direct?: boolean;
  /** A pin in a hole of a breadboard. It has no length and goes when the part is pulled out. */
  plugged?: boolean;
  /** Insulation colour token chosen by the user. */
  color?: string;
}

export interface Note {
  id: NoteId;
  at: Point;
  text: string;
}

export interface CircuitDocument {
  format: 'livebench';
  version: 1;
  id: string;
  title: string;
  parts: Record<PartId, Part>;
  junctions: Record<JunctionId, Junction>;
  wires: Record<WireId, Wire>;
  notes: Record<NoteId, Note>;
  /** Present if the circuit belongs to the campaign, with the skill that it was started for. */
  campaign?: {
    skill: string;
    /** How often the campaign had been reset by then. Never, if it is left out. */
    run?: number;
  };
}

export function createDocument(title: string): CircuitDocument {
  return {
    format: 'livebench',
    version: 1,
    id: crypto.randomUUID(),
    title,
    parts: {},
    junctions: {},
    wires: {},
    notes: {},
  };
}
