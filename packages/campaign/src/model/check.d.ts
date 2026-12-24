import { type Catalog } from '@livebench/catalog';
import { type CircuitDocument, type CompiledCircuit } from '@livebench/document';
import type { Trial, TrialFailure, TrialReport } from '@livebench/protocol';
import type { Challenge, Goal, Listening, Skill, Solution } from './types.ts';
/** The bench as it looks when a challenge is opened for the first time. */
export declare function startingCircuit(
  skill: Skill,
  challenge: Challenge,
  catalog: Catalog,
  run?: number,
): CircuitDocument;
/** Puts back given parts that were deleted, with the wires that they had at the start. */
export declare function restoreGiven(
  draft: CircuitDocument,
  challenge: Challenge,
  catalog: Catalog,
): void;
export declare const hasListening: (document: CircuitDocument) => boolean;
/** Connects the computer's speakers to the places worth hearing, beside everything on the bench. */
export declare function addListening(
  draft: CircuitDocument,
  places: Listening[],
  catalog: Catalog,
): void;
/** Adds the parts and wires of a solution. Lets tests prove that a challenge can be passed. */
export declare function applySolution(
  document: CircuitDocument,
  solution: Solution,
  catalog: Catalog,
): void;
/** Something to fix before a circuit can be checked at all. */
export type Obstacle =
  | {
      kind: 'missing-given';
      roles: string[];
    }
  | {
      kind: 'locked-parts';
      types: string[];
    }
  | {
      kind: 'no-ground';
    }
  | {
      kind: 'unpowered';
      chips: UnpoweredChip[];
    };
export interface UnpoweredChip {
  name: string;
  type: string;
  /** The names of its supply pins that lead nowhere. */
  pins: string[];
}
export interface PreparedCheck {
  trial: Trial;
  compiled: CompiledCircuit;
}
/** Turns a circuit into the tests of a challenge, or says what is in the way. */
export declare function prepareCheck(
  document: CircuitDocument,
  challenge: Challenge,
  catalog: Catalog,
  mayUse: (type: string) => boolean,
): PreparedCheck | Obstacle;
export declare const goalKey: (goal: Pick<Goal, 'id'>, bonus?: string) => string;
export interface GoalResult {
  met: boolean;
  /** Null if it could not be measured. */
  value: number | null;
  /** Where that was, if the goal has several places. It is the first one that misses the goal. */
  place?: string;
  /** A part broke during this test, so what came after says nothing about the circuit. */
  cutShort: boolean;
}
export interface DestroyedPart {
  part: string;
  name: string;
  type: string;
  preset: string | undefined;
  given: boolean;
  failure: TrialFailure;
  /** It lasted for the test, but would not for long. */
  later: boolean;
}
export interface CheckResult {
  passed: boolean;
  goals: Record<string, GoalResult>;
  /** Bonuses only count when all goals are met. */
  bonuses: Record<
    string,
    {
      met: boolean;
      goals: Record<string, GoalResult>;
    }
  >;
  /** Each part once, the first to fail first. */
  destroyed: DestroyedPart[];
  /** Why the circuit could not be simulated. */
  error: {
    message: string;
    parts: string[];
  } | null;
}
export declare function gradeReport(
  report: TrialReport,
  challenge: Challenge,
  document: CircuitDocument,
): CheckResult;
export declare const isWithin: (value: number, { min, max }: Pick<Goal, 'min' | 'max'>) => boolean;
