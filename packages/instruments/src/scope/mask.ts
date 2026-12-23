import type { Setting } from '@livebench/module';
import type { ScopeMask } from '@livebench/protocol';
import { channelIndex, type ScopeParams } from './params.ts';
import type { KeptTrace } from './storage.ts';

/** The trace that the limits are made from. */
export interface GoodTrace extends KeptTrace {
  /** How large a division was in each direction, in seconds and in volts by input. */
  secondsPerDiv: number;
  voltsPerDiv: number[];
}

/** Shared by all scopes on this computer, as a file on a USB stick would be. */
export const goodTraceSetting: Setting<GoodTrace | null> = {
  key: 'instruments.scopeGoodTrace',
  default: null,
  accepts: (value): value is GoodTrace | null =>
    value === null ||
    (typeof value === 'object' &&
      Array.isArray((value as GoodTrace).channels) &&
      Array.isArray((value as GoodTrace).voltsPerDiv)),
};

export const goodTrace = (trace: KeptTrace, p: ScopeParams): GoodTrace => ({
  ...trace,
  secondsPerDiv: p.secondsPerDiv,
  voltsPerDiv: [p.channels.ch1.voltsPerDiv, p.channels.ch2.voltsPerDiv],
});

/** Limits with some room on all sides of a good trace. Null if it does not have this channel. */
export function toMask(good: GoodTrace, p: ScopeParams, since: number): ScopeMask | null {
  const channel = channelIndex(p.maskSource);
  const ranges = good.channels[channel];
  if (!ranges) return null;
  const count = ranges.length / 2;
  const reach = Math.round(((p.maskX / 100) * good.secondsPerDiv * count) / (good.to - good.from));
  const room = (p.maskY / 100) * (good.voltsPerDiv[channel] ?? 0);
  const around = (i: number, side: 0 | 1) => {
    const near = [];
    for (let j = Math.max(0, i - reach); j <= Math.min(count - 1, i + reach); j += 1) {
      const value = ranges[2 * j + side];
      if (value !== null && value !== undefined) near.push(value);
    }
    return near;
  };
  const limit = (side: 0 | 1) =>
    Array.from({ length: count }, (_, i) => {
      const near = around(i, side);
      if (near.length === 0) return null;
      return side === 0 ? Math.min(...near) - room : Math.max(...near) + room;
    });
  const { from, to } = good;
  return { channel, since, from, to, low: limit(0), high: limit(1), stopOnFail: p.maskStop };
}
