import {
  type Catalog,
  effectiveParams,
  type ParamDefinition,
  type ParamValue,
} from '@livebench/catalog';
import { addPart, type CircuitDocument, createDocument, type Part } from '@livebench/document';
import type { Challenge, GivenPart } from './types.ts';

/** What makes the note of a source. Everybody may play with that. */
const NOTE: Record<string, string[]> = {
  'signal-source': ['frequency', 'amplitude'],
  'logic-clock': ['frequency'],
};

/** A given part as the challenge defines it. */
export function pristinePart(given: GivenPart, catalog: Catalog): Part {
  const definition = catalog.get(given.type);
  if (!definition) throw new Error(`Unknown part type '${given.type}'`);
  const { id: _, ...part } = addPart(createDocument(''), definition, given.at, {
    ...(given.rotation === undefined ? {} : { rotation: given.rotation }),
    ...(given.preset === undefined ? {} : { preset: given.preset }),
    ...(given.params === undefined ? {} : { params: given.params }),
  });
  return { ...part, id: given.id, ...(given.role && { name: given.role }) };
}

/** The settings of a given part that the user may change. The others are the challenge's. */
export function adjustableParams(
  given: GivenPart,
  challenge: Challenge,
  catalog: Catalog,
): ReadonlySet<string> {
  const changes = challenge.tests.flatMap((test) => [...(test.set ?? []), ...(test.actions ?? [])]);
  const free = new Set([
    ...changes.filter(({ part }) => part === given.id).map(({ param }) => param),
    ...(catalog.get(given.type)?.controls ?? []).flatMap((control) =>
      'param' in control ? [control.param] : [],
    ),
    ...(NOTE[given.type] ?? []),
    ...(given.adjustable ?? []),
  ]);
  for (const param of given.fixed ?? []) free.delete(param);
  return free;
}

const isSame = (a: ParamValue | undefined, b: ParamValue | undefined): boolean =>
  a === b || Number(a) === Number(b);

/**
 * Gives the parts of the challenge back their own values, so that the bench shows the circuit that
 * is tested. Returns the names of those that had others.
 */
export function restoreSettings(
  draft: CircuitDocument,
  challenge: Challenge,
  catalog: Catalog,
): string[] {
  const restored: string[] = [];
  for (const given of challenge.given) {
    const part = draft.parts[given.id];
    const definition = catalog.get(given.type);
    if (!definition || part?.type !== given.type) continue;
    const pristine = pristinePart(given, catalog);
    const free = adjustableParams(given, challenge, catalog);
    const [now, wanted] = [part, pristine].map((one) => effectiveParams(definition, one));
    const isChanged =
      part.preset !== pristine.preset ||
      definition.params.some(({ id }) => !free.has(id) && !isSame(now?.[id], wanted?.[id]));
    if (!isChanged) continue;
    const kept = Object.entries(part.params).filter(([id]) => free.has(id));
    part.params = { ...pristine.params, ...Object.fromEntries(kept) };
    if (pristine.preset === undefined) delete part.preset;
    else part.preset = pristine.preset;
    restored.push(part.name);
  }
  return restored;
}

/** A setting that a test uses although the bench has another. */
export interface Condition {
  part: string;
  param: ParamDefinition;
  tested: ParamValue;
  bench: ParamValue;
}

/** Why a reading of this test can differ from what the bench shows. */
export function conditionsOf(
  challenge: Challenge,
  testId: string,
  document: CircuitDocument,
  catalog: Catalog,
): Condition[] {
  const test = challenge.tests.find(({ id }) => id === testId);
  return challenge.given.flatMap((given) => {
    const part = document.parts[given.id];
    const definition = catalog.get(given.type);
    if (!part || !definition) return [];
    const wanted = effectiveParams(definition, pristinePart(given, catalog));
    for (const { part: id, param, value } of test?.set ?? []) {
      if (id === given.id) wanted[param] = value;
    }
    // What the test operates while it runs has no single value to compare.
    const moving = new Set(
      (test?.actions ?? []).filter(({ part: id }) => id === given.id).map(({ param }) => param),
    );
    const now = effectiveParams(definition, part);
    return definition.params.flatMap((param) => {
      const [tested, bench] = [wanted[param.id], now[param.id]];
      if (tested === undefined || bench === undefined) return [];
      if (moving.has(param.id) || isSame(tested, bench)) return [];
      return [{ part: part.name, param, tested, bench }];
    });
  });
}
