import type { ParamValue, Point } from '@livebench/catalog';
import type { ChallengeSignal, GivenPart, TerminalName } from '../model/types.ts';

/** Parts that many challenges start with. They stand upright, with their return on one rail. */

export const voltage = (
  plus: TerminalName,
  minus: TerminalName,
): Extract<ChallengeSignal, { kind: 'voltage' }> => ({
  kind: 'voltage',
  plus,
  minus,
});

export const ground = (at: Point): GivenPart => ({
  id: 'ground',
  type: 'ground',
  role: 'Ground',
  at,
});

const upright =
  (type: string) =>
  (id: string, role: string, at: Point, params: Record<string, ParamValue>): GivenPart => ({
    id,
    type,
    role,
    at,
    rotation: 90,
    params,
  });

/** Terminals 'out' on top and 'ref' below. */
export const signalSource = upright('signal-source');
/** Terminals 'plus' on top and 'minus' below. */
export const supply = upright('voltage-source');
/** Terminals 'a' on top and 'b' below. */
export const resistor = upright('resistor');
