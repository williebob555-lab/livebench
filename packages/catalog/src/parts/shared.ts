import type { SymbolDefinition, TerminalDefinition } from '../types.ts';

type Named = { id: string; label: string };

export const acrossTerminals = (a: Named, b: Named): TerminalDefinition[] => [
  { ...a, at: { x: -2, y: 0 }, leaves: 'left' },
  { ...b, at: { x: 2, y: 0 }, leaves: 'right' },
];

/** For parts without a direction. */
export const plainEnds = acrossTerminals({ id: 'a', label: 'A' }, { id: 'b', label: 'B' });

/** The body of a part with its two terminals left and right. */
export const acrossBounds = { x: -2, y: -1, width: 4, height: 2 };

/** Two terminals on the right, for parts that pick something up. */
export const pickupTerminals = (a: Named, b: Named): TerminalDefinition[] => [
  { ...a, at: { x: 2, y: -1 }, leaves: 'right' },
  { ...b, at: { x: 2, y: 1 }, leaves: 'right' },
];

export const circle = (x: number, y: number, r: number): string =>
  `M${x - r} ${y}A${r} ${r} 0 1 0 ${x + r} ${y}A${r} ${r} 0 1 0 ${x - r} ${y}Z`;

export type Strokes = NonNullable<SymbolDefinition['strokes']>;
