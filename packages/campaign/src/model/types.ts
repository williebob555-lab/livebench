import type { InstrumentLimits, ParamValue, Point } from '@livebench/catalog';
import type { SignalQuantity } from '@livebench/protocol';

export type PathId = 'power' | 'tone' | 'amplifiers' | 'distortion' | 'speakers';

export interface Path {
  id: PathId;
  title: string;
  /** What the learner can do at the end of it. */
  promise: string;
  /** The device that the last challenge builds. */
  build: string;
  /** Where its name is printed on the map, on the same grid as the skills. */
  sign: Point;
  /** Colour of its region on the map, like the solder mask of a circuit board. */
  mask: string;
}

/** One stop on the skill tree: an idea, the parts it needs, and a challenge that proves it. */
export interface Skill {
  id: string;
  /** Null for the introduction, which comes before the paths. */
  path: PathId | null;
  title: string;
  /** The idea in one sentence. */
  summary: string;
  /** Opens as soon as one of these is passed. Empty for the very first skill. */
  after: string[];
  /**
   * Place on the map. The centre is 0, 0, where the introduction ends and the paths begin. Leave
   * three or more units to the neighbours. Everything else on the map follows from this.
   */
  at: Point;
  /** Line drawing in a 24 by 24 box. */
  glyph: string;
  /** Catalog types. On loan while working on the challenge, and kept after passing it. */
  parts: string[];
  /** Equipment that comes with passing. */
  gift?: string;
  /** Missing while the challenge is still being written. */
  challenge?: Challenge;
}

export interface Challenge {
  /** What to build and why it matters. Paragraphs, with **bold** for the key terms. */
  brief: string;
  /** The idea behind it, for reading before, during or after. Same format. */
  lesson: string;
  /** Shown one at a time, from a nudge to nearly the answer. */
  hints: string[];
  /** Parts that are on the bench from the start. The checks refer to them. */
  given: GivenPart[];
  /** Connections that are made from the start. */
  wired: [TerminalName, TerminalName][];
  tests: ChallengeTest[];
  goals: Goal[];
  bonuses: Bonus[];
  reward: number;
  /** One circuit that meets all goals, and one that also earns every bonus. For tests only. */
  solutions: { goals: Solution; bonuses?: Solution };
}

/** '<given part>.<terminal>', for example 'lamp.a'. */
export type TerminalName = `${string}.${string}`;

export interface GivenPart {
  /** Also the part's id in the circuit, so the checks find it again. */
  id: string;
  type: string;
  /** What it stands for in this challenge, for example 'Music player'. Also its name. */
  role: string;
  at: Point;
  rotation?: 0 | 90 | 180 | 270;
  preset?: string;
  params?: Record<string, ParamValue>;
}

export interface ChallengeTest {
  id: string;
  /** Changes to given parts for this test. */
  set?: { part: string; param: string; value: number | boolean }[];
  /** Default: as if the circuit had been on for a long time. */
  begin?: 'power_on' | 'settled';
  settle: number;
  window: number;
}

export type ChallengeSignal =
  | { kind: 'voltage'; plus: TerminalName; minus: TerminalName }
  /** Current into a terminal of a given part. */
  | { kind: 'current'; into: TerminalName }
  | { kind: 'power'; part: string }
  | { kind: 'state'; part: string; state: string };

export interface Goal {
  id: string;
  /** What has to be true, in the learner's words. */
  text: string;
  test: string;
  measure: SignalQuantity<ChallengeSignal>;
  min?: number;
  max?: number;
  /** SI unit, or '%' and '×' for ratios. */
  unit: string;
}

export interface Bonus {
  id: string;
  text: string;
  reward: number;
  goals: Omit<Goal, 'text'>[];
}

export interface Solution {
  parts: Record<string, { type: string; preset?: string; params?: Record<string, ParamValue> }>;
  /** Connections from the start that the solution takes away. */
  removes?: [TerminalName, TerminalName][];
  wires: [TerminalName, TerminalName][];
}

export type InstrumentType = keyof InstrumentLimits;

/** Something in the shop. */
export interface Equipment<T extends InstrumentType = InstrumentType> {
  id: string;
  instrument: T;
  /** Position in the row of grades, from 1. The best one owned is used. */
  grade: number;
  name: string;
  summary: string;
  price: number;
  /** Null for the grade that matches the real instrument. */
  limits: InstrumentLimits[T] | null;
  /** What this grade can do, for comparing. */
  specs: [label: string, value: string][];
}
