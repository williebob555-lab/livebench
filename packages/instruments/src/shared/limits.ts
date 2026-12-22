import { fullLimits, type InstrumentLimits, type LimitedPart } from '@livebench/catalog';

/** What an instrument on this bench is capable of. */
export function useLimits<T extends LimitedPart>(type: T): InstrumentLimits[T] {
  return fullLimits[type];
}
