import type { Trace } from '../types.ts';

/** A pure wave around a steady voltage. The lead is in degrees. */
export const wave =
  (peak: number, hertz: number, rest = 0, lead = 0): Trace['at'] =>
  (seconds) =>
    rest + peak * Math.sin(2 * Math.PI * hertz * seconds + (lead * Math.PI) / 180);
