import type { LiveCircuit, PinOfPart } from '@livebench/module';
import type { Frame } from '@livebench/protocol';
import type {
  Goal,
  Guide,
  GuideStep,
  Meaning,
  Skill,
  Sum,
  TerminalName,
  TheoryStep,
  Watch,
} from './types.ts';
/** The bonus for solving the exercise at the end of a challenge. */
export declare const AGAIN = 'again';
export declare const guideOf: (skill: Skill) => Guide | undefined;
export declare const theoryOf: (skill: Skill, step: GuideStep) => TheoryStep | undefined;
export declare const sumOf: (skill: Skill, step: GuideStep) => Sum | undefined;
/** A number to put into a formula. */
export interface Token {
  key: string;
  value: number;
  unit: string;
  /** What it is, or nothing where the learner has to know. */
  about: string | null;
}
/**
 * The numbers to choose from. They lie in another order than in the formula, which is always the
 * same for the same sum.
 */
export declare function tokensOf(sum: Sum, decoys?: [number, string][]): Token[];
/**
 * The places that are left to the learner. In a step, the rest is filled in already, so that only
 * the part that matters takes a thought. The exercise at the end leaves all of them.
 */
export declare const openPlaces: (sum: Sum, isExercise: boolean) => string[];
/** Whether a token belongs into a place of the formula. */
export declare const belongs: (sum: Sum, name: string, token: Token) => boolean;
/** Whether something else than this kind of quantity is asked for there. */
export declare const isOtherKind: (sum: Sum, name: string, token: Token) => boolean;
export declare const quantityOf: (unit: string) => string;
/** Where a terminal of the challenge or of its solution is on the bench. */
export type FindPin = (name: TerminalName) => PinOfPart | undefined;
/** What a frame shows at the place of a watch. Undefined if there is nothing to read. */
export declare function readWatch(
  watch: Watch,
  live: LiveCircuit,
  frame: Frame,
  find: FindPin,
): number | undefined;
/** What a measured value that misses its goal says about the circuit. */
export declare function meaningOf(
  meaning: Meaning | undefined,
  value: number | null,
  { min, max }: Pick<Goal, 'min' | 'max'>,
): string | undefined;
/** How a reading compares with what was worked out. */
export type Verdict = 'good' | 'near' | 'far';
/** Where a goal measures the same, its limits decide. */
export declare function judgeReading(
  { expect, goal: id }: Watch,
  value: number,
  goals: readonly Goal[],
): Verdict | undefined;
/** What the learner has worked out so far for goals that the test measures, by goal. */
export declare function predictionsOf(
  skill: Skill,
  worked: ReadonlySet<string>,
): ReadonlyMap<string, number>;
