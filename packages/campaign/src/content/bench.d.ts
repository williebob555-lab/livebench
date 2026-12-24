import type { ParamValue, Point } from '@livebench/catalog';
import type { ChallengeSignal, GivenPart, TerminalName } from '../model/types.ts';
/** Parts that many challenges start with. They stand upright, with their return on one rail. */
export declare const voltage: (
  plus: TerminalName,
  minus: TerminalName,
) => Extract<
  ChallengeSignal,
  {
    kind: 'voltage';
  }
>;
export declare const ground: (at: Point) => GivenPart;
/** Terminals 'out' on top and 'ref' below. */
export declare const signalSource: (
  id: string,
  role: string,
  at: Point,
  params: Record<string, ParamValue>,
) => GivenPart;
/** Terminals 'plus' on top and 'minus' below. */
export declare const supply: (
  id: string,
  role: string,
  at: Point,
  params: Record<string, ParamValue>,
) => GivenPart;
/** Terminals 'a' on top and 'b' below. */
export declare const resistor: (
  id: string,
  role: string,
  at: Point,
  params: Record<string, ParamValue>,
) => GivenPart;
