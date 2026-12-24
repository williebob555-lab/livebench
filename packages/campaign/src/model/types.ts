import type { InstrumentLimits, ParamValue, Point } from '@livebench/catalog';
import type { SignalQuantity } from '@livebench/protocol';

export type PathId = 'power' | 'tone' | 'amplifiers' | 'distortion' | 'speakers' | 'logic';

export interface Path {
  id: PathId;
  title: string;
  /** What the learner can do at the end of it. */
  promise: string;
  /** The device that the last challenge builds. */
  build: string;
  /** Where its name is printed on the map, on the same grid as the skills. */
  sign: Point;
  /** Colour of its wires and its name on the map, as #rrggbb. */
  color: string;
}

/** Where a lesson lies on the skill tree. Lessons are always open, and no skill requires one. */
export interface LessonPlace {
  /** Its id in the lessons module. */
  id: string;
  at: Point;
  /** The skills that use its idea, by id. */
  for: [string, ...string[]];
}

export interface PartPicture {
  type: string;
  preset?: string;
  params?: Record<string, ParamValue>;
  /** Default 1, which fills the place. */
  scale?: number;
  /** Lies the other way round. */
  turned?: boolean;
  /** Colour that it shines in once the skill is passed. */
  light?: string;
}

/** The devices at the end of the paths. They are drawn in ui/map/builds.ts. */
export type Build =
  'bench-supply' | 'tone-stack' | 'headphone-amp' | 'overdrive' | 'powered-speaker' | 'sequencer';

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
  /** The real thing that stands for it on the map: one or two parts, a chip, or what gets built. */
  picture: PartPicture[] | { chip: string } | Build;
  /** Catalog types. On loan while working on the challenge, and kept after passing it. */
  parts: string[];
  /** Equipment that comes with passing. */
  gift?: string;
  /** Missing while the challenge is still being written. */
  challenge?: Challenge;
}

export interface Recall {
  /** The lessons that teach it, by their ids in the lessons module, in the order to read them. */
  lessons: [string, ...string[]];
  text: string;
}

export interface Challenge {
  /** What to build and why it matters. Paragraphs, with **bold** for the key terms. */
  brief: string;
  /** What its lesson teaches, in a sentence or two. The challenge itself teaches nothing anew. */
  recall?: Recall;
  /** The idea behind it, for reading aside, as long as no lesson teaches it. Same format. */
  lesson?: string;
  /** Shown one at a time, from a nudge to nearly the answer. */
  hints: string[];
  /** How to do something on the bench that this challenge needs for the first time. */
  tip?: string;
  /** Shown after passing. */
  debrief: Debrief;
  /** Where to listen, for challenges whose result can be heard. */
  listen?: Listening[];
  /** Parts that are on the bench from the start. The checks refer to them. */
  given: GivenPart[];
  /** Connections that are made from the start. */
  wired: [TerminalName, TerminalName][];
  /** Parts that come with passing and are not on loan, because they would skip the idea. */
  later?: string[];
  tests: ChallengeTest[];
  goals: Goal[];
  bonuses: Bonus[];
  reward: number;
  /**
   * One circuit that meets all goals, and one that also earns every bonus. The first is what the
   * guide builds, step by step.
   */
  solutions: { goals: Solution; bonuses?: Solution };
}

export interface Debrief {
  /** What the learner has just proved, and where it turns up in real equipment. */
  shown: string;
  /** Changes to the finished circuit that show something new. */
  tries: string[];
  /** What to mind when building it from real parts. */
  real?: string;
}

/**
 * One optional step of working a circuit out: what a part is there for, the law behind it, and how
 * to use that law with the values of this challenge.
 */
export interface TheoryStep {
  /** Kept in the progress of players, so it never changes. */
  id: string;
  title: string;
  /** What the part does here, and what would go wrong without it. Prose, as in a brief. */
  purpose: string;
  /** The general law, in the notation of model/formula.ts. */
  law?: { name: string; formula: string };
  sum?: Sum;
  /** For rules that are not numbers, such as what a gate answers. */
  table?: { head: string[]; rows: string[][] };
  /** What to do with it on the bench. */
  use: string;
}

/** A calculation with the values of the challenge, which the learner can do or look at. */
export interface Sum {
  question: string;
  /** The law, solved for what is asked. Default: the law as it is. */
  formula?: string;
  gives: [meaning: string, unit: string];
  /** Everything in the formula, by name, in the order in which to list it. In SI units. */
  known: Record<string, [value: number, unit: string, meaning: string]>;
  /** The standard value to take, in the unit of the result. One of the solutions uses it. */
  choose?: number;
  /** A goal that measures the same. Tests hold the formula against the simulation. */
  measuredBy?: Prediction;
}

export interface Prediction {
  goal: string;
  /** The bonus that the goal belongs to. */
  bonus?: string;
  /** How far simulation and formula may be apart, as a share of the measured value. */
  within: number;
}

/**
 * The way through a challenge, one short step at a time. Each step does something on the bench:
 * what there is to understand and to calculate belongs to the lessons.
 */
export interface Guide {
  /** None where a lesson teaches the idea. */
  steps: GuideStep[];
  /** What a measured value says about the circuit, by goal: '<goal>' or '<bonus>/<goal>'. */
  meaning: Record<string, Meaning>;
  /** What to look at first if a part that the learner has added burns, by its type. */
  broken?: Record<string, string>;
  /** The same idea with other numbers, once the challenge is passed. */
  again?: Exercise;
}

/**
 * Everything but `why` is left out where a step does not need it. It is shown in this order, one
 * thing to do at a time. In texts, '{r1}' stands for a part of the solution. It becomes the name on
 * the learner's bench, or what the part is for as long as it is not there.
 */
export interface GuideStep {
  /**
   * The step of the theory that says more about this. If its sum ends in a value to `choose`, the
   * learner is asked for it before the part is handed out.
   */
  id: string;
  title: string;
  /** What the part is there for, in two or three short sentences. */
  why: string;
  sum?: Sum | false;
  /** Parts to put on the bench now, ready with their values. */
  take?: Take[];
  /** A new value for a part of an earlier step. */
  change?: { part: string; params: Record<string, ParamValue> };
  /** Laying the wires is what this step teaches, so the app does not offer to do it. */
  byHand?: boolean;
  /** The connection that carries the idea. The app builds everything else and leaves it open. */
  yours?: Yours;
  /** What to do on the bench. */
  act?: string;
  watch?: Watch;
}

export interface Yours {
  /** Wires of the challenge's own solution. */
  wires: [TerminalName, TerminalName][];
  /** What the connection has to achieve, without naming the place. */
  ask: string;
  /** Why it belongs there, for when it is laid. */
  because: string;
}

export interface Take {
  /** The part of the challenge's own solution that it is. Says what it is, and its wires. */
  part: string;
  /** What it is for, such as 'lower resistor'. */
  as: string;
  /** As in the formula, such as 'R1'. */
  name?: string;
  /** Values that differ from the solution, because a later step changes them. */
  params?: Record<string, ParamValue>;
  /** Where it goes if the app puts it in. */
  at: Point;
  rotation?: 0 | 90 | 180 | 270;
  mirrored?: boolean;
}

/** What the running circuit shows at one place, beside what was worked out for it. */
export interface Watch {
  /** Such as 'Across the lamp'. */
  about: string;
  signal: Extract<ChallengeSignal, { kind: 'voltage' | 'current' }>;
  /** 'steady' is the average, and 'swing' the size of a wave from peak to peak. */
  as?: 'steady' | 'swing';
  expect?: number;
  /** The goal that measures the same. Its limits say what is close enough. */
  goal?: string;
  /** Why it is a little off although all is well. */
  near?: string;
  /** What to look at first if it is far off. */
  far?: string;
}

export interface Meaning {
  /** Below what the goal asks for. */
  low?: string;
  /** Above it. */
  high?: string;
}

export interface Exercise {
  /** Holds every number that is needed, and at least one that is not. */
  story: string;
  sum: Sum;
  /** Numbers from the story that do not belong in the formula. */
  decoys: [value: number, unit: string][];
  /** What the result shows. */
  because: string;
}

/** A speaker output that the learner can add with one click. */
export interface Listening {
  signal: TerminalName;
  /** The highest voltage to expect there. It plays at full volume. */
  loudest: number;
  side?: 'left' | 'right';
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
  /** Settings to explore, besides knobs, the notes of sources, and what the tests change. */
  adjustable?: string[];
  /** Settings that only the tests change, so that the bench always shows one known case. */
  fixed?: string[];
}

export interface ChallengeTest {
  id: string;
  /** Changes to given parts for this test. */
  set?: { part: string; param: string; value: number | boolean }[];
  /**
   * Changes a setting of all parts that the learner has added, such as the current gain of
   * transistors. A circuit that only works with one lucky part does not pass.
   */
  vary?: { param: string; factor: number };
  /** Default: as if the circuit had been on for a long time. */
  begin?: 'power_on' | 'settled';
  settle: number;
  window: number;
  /** What happens to given parts meanwhile, in seconds after the power comes on. */
  actions?: { at: number; part: string; param: string; value: number | boolean }[];
}

export type ChallengeSignal =
  | { kind: 'voltage'; plus: TerminalName; minus: TerminalName }
  /** Current into a terminal of a given part. */
  | { kind: 'current'; into: TerminalName }
  | { kind: 'power'; part: string }
  | { kind: 'state'; part: string; state: string };

export type Measure = SignalQuantity<ChallengeSignal>;

export interface Goal {
  id: string;
  /** What has to be true, in the learner's words. */
  text: string;
  test: string;
  /** What has to be within the limits. With several named places, every one of them has to be. */
  measure: Measure | Record<string, Measure>;
  min?: number;
  max?: number;
  /** SI unit, or '%' and '×' for ratios. */
  unit: string;
  /** The loop that this current flows in. With it, a miss is explained by where the voltage goes. */
  loop?: Loop;
}

type LiveSignal = Watch['signal'];

/** A source, a part that keeps a nearly fixed voltage, and a resistor that gets what is left. */
export interface Loop {
  source: { name: string; signal: LiveSignal };
  /** Such as an LED. */
  keeper: { name: string; signal: LiveSignal };
  current: LiveSignal;
  /** The current to aim for. */
  wanted: number;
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

/** Instruments in the shop. Those with grades have limits, and the others come in one kind only. */
export type InstrumentType = keyof InstrumentLimits | 'logic-analyzer';

/** Something in the shop. */
export interface Equipment<T extends InstrumentType = InstrumentType> {
  id: string;
  instrument: T;
  /** Position in the row of grades, from 1. The best one owned is used. */
  grade: number;
  name: string;
  summary: string;
  price: number;
  /** Null for an instrument that can do everything, as the best grade does. */
  limits: T extends keyof InstrumentLimits ? InstrumentLimits[T] | null : null;
  /** What this grade can do, for comparing. */
  specs: [label: string, value: string][];
}
