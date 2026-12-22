import type { ScopeRequest, TapSource } from '@livebench/protocol';

/** How long a digital display averages, in simulated seconds. About three readings a second. */
export const DISPLAY_WINDOW = 0.3;

/**
 * Asks for measurements over the most recent `window` seconds, as a digital meter takes them. It is
 * a scope screen without a trace, so a reading is the same when time runs backwards.
 */
export function averagesRequest(
  inputs: (TapSource | null)[],
  gains: number[],
  window = DISPLAY_WINDOW,
  columns = 1,
): ScopeRequest {
  return {
    inputs,
    channels: inputs.map((_, index) => ({ on: true, gain: gains[index] ?? 1 })),
    math: null,
    spectrum: null,
    settings: {
      timePerDiv: window,
      divisions: 1,
      triggerPosition: 1,
      triggerChannel: inputs.length,
      trigger: { type: 'edge', slope: 'rising', level: 0 },
      hysteresis: 0,
      holdoff: 0,
      mode: { mode: 'roll' },
      stoppedAt: null,
      sweeps: 1,
      columns,
    },
  };
}
