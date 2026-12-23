import type { ScopeMeasurements, TapSource } from '@livebench/protocol';
import { averagesRequest } from './averages.ts';
import type { ScopeFeed } from './scope-feed.ts';

/** Long enough to find the rhythm of anything from 5 Hz up, without what happened long ago. */
const SHORT = 0.5;
/** Finds the rhythm of anything from 0.2 Hz up. */
const LONG = 10;

type Measured = (ScopeMeasurements | null)[];

/**
 * Measures a stretch of the latest signals, for Auto Set. A slow signal can look steady for a
 * while, so whatever shows no rhythm is looked at for longer. Null if the simulation is silent.
 */
export async function listen(
  feed: ScopeFeed,
  key: string,
  inputs: (TapSource | null)[],
  gains: number[],
): Promise<Measured | null> {
  const over = async (window: number) =>
    (await feed.once(key, averagesRequest(inputs, gains, window)))?.measurements ?? null;
  const short = await over(SHORT);
  if (!short || short.every((m) => !m || hasRhythm(m))) return short;
  return merge(short, await over(LONG));
}

const hasRhythm = (m: ScopeMeasurements | null | undefined): boolean => !!m && m.period > 0;

/** What the longer look adds: signals that only show their rhythm there, or that they move. */
export function merge(short: Measured, long: Measured | null): Measured {
  return short.map((m, index) => {
    const longer = long?.[index];
    return m && longer && !hasRhythm(m) ? longer : m;
  });
}
