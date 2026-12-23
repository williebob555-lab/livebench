import type { PackageDefinition, Point } from './types.ts';

// How real parts look from above, and where their pins are, in steps of 0.1 inch. Used while a
// part is plugged into a breadboard. Pin orders are those of the manufacturers' data sheets.

/** Three legs in a row, seen from the front, from left to right. */
export function inLine(
  outline: 'TO-92' | 'TO-220',
  pins: readonly [string, string, string],
): PackageDefinition {
  const terminals = Object.fromEntries(pins.map((id, index) => [id, { x: index - 1, y: 0 }]));
  return outline === 'TO-92'
    ? {
        outline,
        terminals,
        symbol: {
          bounds: { x: -1.5, y: -0.9, width: 3, height: 1.6 },
          // Flat at the front, round at the back.
          strokes: [{ d: 'M-1.3 0.5H1.3Q1.35 -0.85 0 -0.85Q-1.35 -0.85 -1.3 0.5Z', fill: 'body' }],
        },
      }
    : {
        outline,
        terminals,
        symbol: {
          bounds: { x: -2, y: -1.2, width: 4, height: 1.9 },
          strokes: [
            { d: 'M-2 -1.2H2V-0.75H-2Z', fill: 'solid' },
            { d: 'M-2 -0.75H2V0.6H-2Z', fill: 'body' },
          ],
        },
      };
}

/**
 * A chip with two rows of pins that straddles the channel of a breadboard. Pins are listed by
 * number, counter-clockwise from the lower left. null is a pin that this model does not use.
 */
export function dualInLine(pins: readonly (string | null)[]): PackageDefinition {
  const side = pins.length / 2;
  const left = -Math.floor((side - 1) / 2);
  const terminals: Record<string, Point> = {};
  const legs = pins.map((id, index) => {
    const at =
      index < side ? { x: left + index, y: 2 } : { x: left + (pins.length - 1 - index), y: -1 };
    if (id !== null) terminals[id] = at;
    return at;
  });
  const edge = left - 0.5;
  return {
    outline: 'DIP',
    terminals,
    legs,
    symbol: {
      bounds: { x: edge, y: -1.3, width: side, height: 3.6 },
      strokes: [
        { d: `M${edge} -0.7H${edge + side}V1.7H${edge}Z`, fill: 'body' },
        // The notch marks the end where pin 1 is.
        { d: `M${edge} 0.15A0.35 0.35 0 0 1 ${edge} 0.85`, weight: 'fine' },
      ],
    },
  };
}

/** A small switch with its common pin in the middle. The knob points to the side that is joined. */
export function slideSwitch(isRight: boolean): PackageDefinition {
  const knob = isRight ? 0.15 : -0.95;
  return {
    outline: 'slide-switch',
    terminals: { a: { x: -1, y: 0 }, common: { x: 0, y: 0 }, b: { x: 1, y: 0 } },
    symbol: {
      bounds: { x: -1.6, y: -0.8, width: 3.2, height: 1.6 },
      strokes: [
        { d: 'M-1.6 -0.8H1.6V0.8H-1.6Z', fill: 'body' },
        { d: 'M-1.05 -0.35H1.05V0.35H-1.05Z', weight: 'fine' },
        { d: `M${knob} -0.28H${knob + 0.8}V0.28H${knob}Z`, fill: 'solid', weight: 'fine' },
      ],
    },
  };
}
