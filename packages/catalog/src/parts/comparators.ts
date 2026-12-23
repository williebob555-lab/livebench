import { fromModel } from '../models.ts';
import { dualInLine } from '../packages.ts';
import { pinout } from '../pinout.ts';
import type { PartDefinition } from '../types.ts';
import { opamp } from './amplifiers.ts';
import { amplifiers, nameOf, spare } from './op-amp-chips.ts';

const settings = {
  sink_current: { label: 'Output current', range: [1e-3, 0.1] as [number, number] },
  response_time: { label: 'Response time', range: [1e-8, 1e-4] as [number, number] },
};

const keywords = ['lm393', 'lm339', 'threshold', 'compare', 'open collector', 'level', 'window'];

const openOutput =
  'The output is only a switch to ground. A resistor from it to a supply, often 10 kΩ, pulls it up when the switch is open. That supply may be another one than that of the chip, so a comparator on 12 V can talk to logic on 5 V. The outputs of several comparators may be joined, and any of them pulls the line down.';

const hysteresis =
  'When a slow or noisy voltage crosses the threshold, the output chatters. A resistor of a few hundred kilohms from the output back to the + input moves the threshold a little out of the way after each change. This is called hysteresis.';

export const comparator: PartDefinition = {
  type: 'comparator',
  name: 'Comparator',
  prefix: 'U',
  category: 'integrated',
  keywords,
  terminals: opamp.terminals,
  ...fromModel('comparator', settings),
  symbol: {
    ...opamp.symbol,
    strokes: [
      ...(opamp.symbol.strokes ?? []),
      // The usual sign for an output that only pulls down.
      { d: 'M.55 -.28L.83 0L.55 .28L.27 0ZM.27 .42H.83', weight: 'fine' },
    ],
  },
  packageFor: () => dualInLine(['out', 'in-', 'in+', 'v-', null, null, null, 'v+']),
  explanation: {
    summary: 'Tells which of two voltages is higher.',
    howItWorks: `While the − input is higher, the output pulls down to ground. While the + input is higher, it lets go. ${openOutput}`,
    inDepth: `An op-amp without feedback does something similar, but it is slow to come back from the limits of its supply, and its output fits no logic. A comparator is made for this and reacts in about a microsecond. It is not made for feedback to the − input, and would oscillate.\n\n${hysteresis}`,
  },
};

export const dualComparator: PartDefinition = {
  type: 'comparator-dual',
  name: 'Dual comparator',
  prefix: 'U',
  category: 'integrated',
  keywords: [...keywords, 'two', '8 legs'],
  ...pinout('comparator_dual', { inside: amplifiers('ab'), optional: spare('b'), nameOf }),
  ...fromModel('comparator_dual', settings),
  explanation: {
    summary: 'Two comparators in one chip with eight legs.',
    howItWorks: `It has the same legs as a dual op-amp, but it is another kind of chip. Each output pulls down to ground while its − input is higher, and lets go otherwise. ${openOutput}`,
    inDepth: `With both halves you can watch a window: one reports a voltage that is too high, the other one that is too low. Join the inputs of a half that you do not use to ground.\n\n${hysteresis}`,
  },
};
