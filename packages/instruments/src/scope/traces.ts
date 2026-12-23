import type { ScopeScreen as Screen } from '@livebench/protocol';
import type { CanvasPalette } from '@livebench/ui';
import { TRACE_TOKENS, traceScales } from './overlay.ts';
import { CHANNELS, ROWS, type ScopeParams, screenWidth } from './params.ts';
import { fitTrace, type KeptTrace } from './storage.ts';
import type { Trace } from './trace-renderer.ts';

export function toTraces(
  params: ScopeParams,
  screen: Screen | null,
  palette: CanvasPalette,
  height: number,
): Trace[] {
  const row = height / ROWS;
  const sweeps = screen?.sweeps ?? [];
  // Oldest first is not needed: where traces overlap, the brightest is seen.
  return sweeps.flatMap((sweep, age) =>
    traceScales(params).flatMap(({ voltsPerDiv, position }, index): Trace[] => {
      const columns = sweep.channels[index];
      const token = TRACE_TOKENS[index];
      if (!columns || !token) return [];
      const color = palette[token];
      return [
        {
          columns,
          scale: row / voltsPerDiv,
          zero: height / 2 - position * row,
          color: [(color >> 16) / 255, ((color >> 8) & 255) / 255, (color & 255) / 255],
          brightness: age <= 1 ? 1 - 0.35 * age : 0.65 * (1 - age / (sweeps.length + 1)) ** 1.5,
        },
      ];
    }),
  );
}

/** Paler than the live traces, so that the two cannot be confused. */
export function keptTraces(
  params: ScopeParams,
  kept: KeptTrace | null,
  palette: CanvasPalette,
  height: number,
  columns: number,
): Trace[] {
  if (!kept) return [];
  const row = height / ROWS;
  const middle = params.timeOffset;
  const reach = screenWidth(params) / 2;
  return CHANNELS.flatMap((key, index): Trace[] => {
    const { on, voltsPerDiv, position } = params.channels[key];
    const fitted = on ? fitTrace(kept, index, middle - reach, middle + reach, columns) : null;
    if (!fitted) return [];
    const color = palette[TRACE_TOKENS[index === 0 ? 0 : 1]];
    const pale = (shift: number) => 0.45 * (((color >> shift) & 255) / 255) + 0.55;
    return [
      {
        columns: fitted,
        scale: row / voltsPerDiv,
        zero: height / 2 - position * row,
        color: [pale(16), pale(8), pale(0)],
        brightness: 0.5,
      },
    ];
  });
}
