import type { FigurePart, HeightsView } from './circuit.ts';

/** What stands beside the text. */
export type View = HeightsView | CurveView | TracesView | PartialsView | BlocksView | FilterView;

/** Current against voltage, for an LED and an ordinary resistor that agree at the first mark. */
export interface CurveView {
  kind: 'curve';
  led: Extract<FigurePart, { kind: 'led' }>['color'];
  /** Voltages at which the current is marked and written. */
  marks: number[];
  /** The curves are only drawn up to this voltage. */
  upTo?: number;
  /** Marks the voltages that belong to these currents, in amps. */
  band?: [from: number, to: number];
}

export interface Trace {
  name?: string;
  /** Which of the four colours of a scope. */
  channel: 1 | 2 | 3 | 4;
  /** The height at a time in seconds. */
  at(seconds: number): number;
}

/** Something measured in a picture of traces. */
export type TraceMark =
  /** A stretch of time, drawn at a height. */
  | { kind: 'time'; from: number; to: number; at: number; label: string }
  /** A difference of height, drawn at a time. */
  | { kind: 'height'; from: number; to: number; at: number; label: string }
  /** A height that something rests at. */
  | { kind: 'level'; at: number; label: string };

/** Heights that change with time, as a scope draws them. */
export interface TracesView {
  kind: 'traces';
  traces: Trace[];
  /** Seconds from left to right. */
  span: number;
  /** Seconds between two lines of the grid. */
  division: number;
  /** Lowest and highest line of the grid, in the unit. */
  range: [low: number, high: number];
  /** Between two lines of the grid. */
  step: number;
  unit: 'V' | 'mA';
  marks?: TraceMark[];
}

/** A wave, and the pure waves that it consists of. */
export interface PartialsView {
  kind: 'partials';
  /** Of the lowest one, in hertz. */
  hz: number;
  /** Peaks of the waves with one, two, three … times this frequency. */
  peaks: number[];
  /** Without the bars and the thin waves. */
  isWhole?: true;
}

/** Rectangles whose area means something, because it is a height times a width. */
export interface BlocksView {
  kind: 'blocks';
  /** Volts times amps is power, and volts times farads is charge. */
  of: 'power' | 'charge';
  /** The highest voltage on the scale, for pictures that are compared. */
  upTo?: number;
  items: {
    volts: number;
    /** Amps or farads. */
    width: number;
    /** What stands in the block, when it is not its power. */
    label?: string;
    isVoltsAsked?: true;
    isAreaAsked?: true;
  }[];
}

/** A resistor and a capacitor in a row, and how much of each note is left between them. */
export interface FilterView {
  kind: 'filter';
  upper: 'capacitor' | 'resistor';
  ohms: number;
  farads: number;
  isCapacitorAsked?: true;
  /** The curve is what the learner has to find. */
  isCurveHidden?: true;
  /** Frequencies at which the share that is left is written. */
  marks?: number[];
}

/** One line of a calculation. See ui/math.tsx for how it is written. */
export interface Line {
  math: string;
  /** What was done to get here, in a few words. */
  why?: string;
}

interface Consequence {
  /** The idea behind this answer, and what is wrong with it. */
  because: string;
  /** The circuit as it would be if the answer were true. */
  view?: View;
}

export interface Choice {
  kind: 'choice';
  question: string;
  /** Exactly one is right. A formula is written as {math: …}. */
  options: ({ text?: string; math?: string; right?: true } & Consequence)[];
}

export interface Work {
  kind: 'work';
  question: string;
  /** The unit beside the box. A number without a unit is read in it. */
  unit: { name: string; base: string; size: number };
  /** In the base unit. */
  answer: number;
  /** The way there, shown with the answer. */
  because: string;
  /** For answers that show which idea went wrong. In the base unit. */
  mistakes: { value: number; because: string }[];
  /** For all other wrong answers. */
  hint: string;
}

/** One idea. The learner commits to an answer before the page gives the reason. */
export interface Step {
  id: string;
  title: string;
  text: string;
  view: View;
  /** What is known so far. */
  lines?: Line[];
  ask: Choice | Work;
  /** Shown with the right answer. */
  answered: { view: View; lines?: Line[] };
  /** What this step is there for, in one sentence that also makes sense later and alone. */
  insight: string;
}

export interface Lesson {
  id: string;
  title: string;
  /** The question that it answers. */
  summary: string;
  steps: Step[];
}
