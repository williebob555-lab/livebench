import type { PartDefinition } from '../types.ts';

export const ground: PartDefinition = {
  type: 'ground',
  name: 'Ground',
  prefix: 'GND',
  category: 'power',
  keywords: ['gnd', 'earth', '0 v', 'reference', 'common'],
  terminals: [{ id: 'gnd', label: 'Ground', at: { x: 0, y: 0 }, leaves: 'up' }],
  params: [],
  symbol: {
    bounds: { x: -1, y: 0, width: 2, height: 2 },
    conductors: [{ d: 'M0 0V1', from: 'gnd' }],
    strokes: [{ d: 'M-1 1H1M-.6 1.4H.6M-.2 1.8H.2' }],
  },
  explanation: {
    summary: 'The point every other voltage is measured from. It is 0 V by definition.',
    howItWorks:
      'Voltage is always a difference between two points. Choosing one point as ground lets us say "this wire is at 5 V" instead of "5 V above that wire". All ground symbols are the same point, as if joined by a wire.',
    inDepth:
      'Ground is a choice of reference, not a place where current disappears. Current that enters ground returns to the source that drives it. In real audio equipment the ground wiring has resistance, so currents that share a ground path add small voltages to each other. That is one cause of hum.',
  },
  simulation: { kind: 'ground' },
};
