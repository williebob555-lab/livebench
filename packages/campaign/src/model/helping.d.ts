import type { Catalog } from '@livebench/catalog';
import { type CircuitDocument } from '@livebench/document';
import type { Assembly } from '@livebench/module';
import type { FindPin } from './guide.ts';
import type { Challenge, Guide, GuideStep, Take } from './types.ts';
/** A part that a step hands out, with everything that the challenge's own solution says of it. */
export type Handout = Take & Assembly['parts'][number];
export declare function handoutOf(challenge: Challenge, take: Take): Handout;
export interface Help {
  assembly: Assembly;
  /** A part that is there and gets a new value. */
  change: {
    id: string;
    params: NonNullable<Take['params']>;
  } | null;
  /** Parts of the solution that are on the bench with the right value. */
  present: ReadonlySet<string>;
  find: FindPin;
}
/**
 * Finds out what is still to be done for a step: parts to put in, wires to lay and a value to
 * change. What the learner has built is recognized by what is connected with what, and stays.
 */
export declare function helpWith(
  document: CircuitDocument,
  challenge: Challenge,
  guide: Guide,
  step: GuideStep,
  catalog: Catalog,
): Help;
export declare const isDone: ({ assembly, change }: Help) => boolean;
