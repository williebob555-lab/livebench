import { type Catalog, type ParamDefinition, type ParamValue } from '@livebench/catalog';
import { type CircuitDocument, type Part } from '@livebench/document';
import type { Challenge, GivenPart } from './types.ts';
/** A given part as the challenge defines it. */
export declare function pristinePart(given: GivenPart, catalog: Catalog): Part;
/** The settings of a given part that the user may change. The others are the challenge's. */
export declare function adjustableParams(
  given: GivenPart,
  challenge: Challenge,
  catalog: Catalog,
): ReadonlySet<string>;
/**
 * Gives the parts of the challenge back their own values, so that the bench shows the circuit that
 * is tested. Returns the names of those that had others.
 */
export declare function restoreSettings(
  draft: CircuitDocument,
  challenge: Challenge,
  catalog: Catalog,
): string[];
/** A setting that a test uses although the bench has another. */
export interface Condition {
  part: string;
  param: ParamDefinition;
  tested: ParamValue;
  bench: ParamValue;
}
/** Why a reading of this test can differ from what the bench shows. */
export declare function conditionsOf(
  challenge: Challenge,
  testId: string,
  document: CircuitDocument,
  catalog: Catalog,
): Condition[];
