import type { InstrumentLimits } from '@livebench/catalog';

/** Whether a part may be put on the bench, and if not, what opens it. */
export type Availability =
  | { available: true }
  | {
      available: false;
      /** One sentence, for example 'Unlocks with "One way only" on the Power path.' */
      reason: string;
      /** Leads to the place where it can be unlocked. */
      show(): void;
    };

/**
 * What the open circuit may use. Everything, unless it belongs to the campaign. Parts that are
 * already in a circuit keep working whatever this says.
 */
export interface BenchAccess {
  part(type: string): Availability;
  /**
   * Why a setting of a part in the open circuit is fixed, as one sentence, or null if the user may
   * change it. Without `param` it is about the part's type and model.
   */
  fixed(partId: string, param?: string): string | null;
  /** How good an instrument is, or null if it is as good as the real one. */
  limits<T extends keyof InstrumentLimits>(type: T): InstrumentLimits[T] | null;
}

export const fullAccess: BenchAccess = {
  part: () => ({ available: true }),
  fixed: () => null,
  limits: () => null,
};
