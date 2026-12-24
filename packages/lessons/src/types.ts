import type { FigurePart, HeightsView } from './circuit.ts';

/** What stands beside the text. */
export type View = HeightsView | CurveView;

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
