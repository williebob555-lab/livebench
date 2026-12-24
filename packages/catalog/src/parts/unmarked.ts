import { engineModel } from '../models.ts';
import { inLine } from '../packages.ts';
import type { ParamValue, PartDefinition } from '../types.ts';

// Parts whose print is gone. What they are is nowhere to be read in the app, neither in the
// inspector nor in a circuit file, so they have to be measured like the real ones.

const valuesOf = (model: string, preset: string): Record<string, ParamValue> => {
  const found = engineModel(model).presets.find(({ name }) => name === preset);
  if (!found) throw new Error(`Model '${model}' has no preset '${preset}'`);
  return Object.fromEntries(found.params);
};

const howToFind =
  'Plug it into the component tester and press the blue button. The tester names every leg by the number of the contact that it is on.';

/** `legs` are the numbers of its collector, base and emitter. */
const transistor = (
  type: string,
  model: 'npn' | 'pnp',
  preset: string,
  legs: [string, string, string],
): PartDefinition => ({
  type,
  name: 'Transistor without print',
  prefix: 'Q',
  category: 'semiconductor',
  keywords: [],
  isUnlisted: true,
  readFromOutside: true,
  terminals: [
    { id: '1', label: 'Leg 1', at: { x: 1, y: -2 }, leaves: 'up' },
    { id: '2', label: 'Leg 2', at: { x: -2, y: 0 }, leaves: 'left' },
    { id: '3', label: 'Leg 3', at: { x: 1, y: 2 }, leaves: 'down' },
  ],
  params: [],
  symbol: {
    bounds: { x: -2, y: -2, width: 4, height: 4 },
    conductors: [
      { d: 'M1 -2V-1.1', from: '1' },
      { d: 'M-2 0H-1.1', from: '2' },
      { d: 'M1 2V1.1', from: '3' },
    ],
    strokes: [{ d: 'M-1.1 -1.1H1.6V1.1H-1.1Z', fill: 'body' }],
    marks: [
      { text: '1', at: { x: 1, y: -0.7 } },
      { text: '2', at: { x: -0.7, y: 0 } },
      { text: '3', at: { x: 1, y: 0.7 } },
      { text: '?', at: { x: 0.3, y: 0 } },
    ],
  },
  packageFor: () => inLine('TO-92', ['1', '2', '3']),
  explanation: {
    summary: 'A small transistor. The print on its case has worn off.',
    howItWorks: `It can be an NPN or a PNP, and its base, collector and emitter can be on any leg. ${howToFind}`,
    inDepth:
      'Two parts in the same case can have their legs in a different order. So a transistor from the drawer is worth a test even when its print can still be read.',
  },
  simulation: {
    kind: 'devices',
    earthed: [],
    devices: () => [{ id: 'inside', model, terminals: legs, params: valuesOf(model, preset) }],
  },
});

export const unmarkedTransistorA = transistor('unmarked-transistor-a', 'pnp', 'S9015', [
  '2',
  '3',
  '1',
]);
export const unmarkedTransistorB = transistor('unmarked-transistor-b', 'npn', 'C945', [
  '3',
  '2',
  '1',
]);

export const wornCapacitor: PartDefinition = {
  type: 'worn-capacitor',
  name: 'Capacitor with worn print',
  prefix: 'C',
  category: 'passive',
  keywords: [],
  isUnlisted: true,
  readFromOutside: true,
  terminals: [
    { id: 'a', label: 'End A', at: { x: -2, y: 0 }, leaves: 'left' },
    { id: 'b', label: 'End B', at: { x: 2, y: 0 }, leaves: 'right' },
  ],
  params: [],
  symbol: {
    bounds: { x: -2, y: -1, width: 4, height: 2 },
    conductors: [
      { d: 'M-2 0H-.25', from: 'a' },
      { d: 'M2 0H.25', from: 'b' },
    ],
    strokes: [{ d: 'M-.25 -.7V.7M.25 -.7V.7', weight: 'heavy' }],
    marks: [{ text: '?', at: { x: 0.8, y: -0.6 } }],
  },
  explanation: {
    summary: 'A film capacitor. Its value has worn off.',
    howItWorks:
      'Its size says little about its value. Plug it into the component tester with its legs on two different numbers, and press the blue button.',
    inDepth:
      'It has to be out of its circuit while it is measured. Everything else that is connected to it would be measured too.',
  },
  simulation: {
    kind: 'devices',
    earthed: [],
    devices: () => [
      { id: 'inside', model: 'capacitor', terminals: ['a', 'b'], params: { capacitance: 8.2e-8 } },
    ],
  },
};
