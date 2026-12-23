import { fromModel } from '../models.ts';
import { type Inside, pinout } from '../pinout.ts';
import type { PartDefinition } from '../types.ts';

export const amplifiers = (letters: string): Inside[] =>
  [...letters].map((letter) => ({
    kind: 'amplifier',
    inputs: [`in-_${letter}`, `in+_${letter}`],
    out: `out_${letter}`,
  }));

export const spare = (letters: string): string[] =>
  [...letters].flatMap((letter) => [`in-_${letter}`, `in+_${letter}`, `out_${letter}`]);

const NAMES: Record<string, string> = {
  'in+': 'Input +',
  'in-': 'Input −',
  out: 'Output',
  'v+': 'Supply +',
  'v-': 'Supply −',
};

export const nameOf = (terminal: string): string => {
  const [kind = '', letter] = terminal.split('_');
  const name = NAMES[kind] ?? terminal;
  return letter ? `${letter.toUpperCase()}: ${name}` : name;
};

const settings = {
  gain_bandwidth: { label: 'Gain × bandwidth', range: [1e4, 1e8] as [number, number] },
  slew_rate: { label: 'Slew rate', range: [1e5, 1e8] as [number, number] },
};

const unusedAmplifier =
  'An amplifier that is left over should not hang in the air, because it can oscillate and disturb the others. Join its output to its − input, and its + input to the middle of the supply.';

export const dualOpamp: PartDefinition = {
  type: 'opamp-dual',
  name: 'Dual op-amp',
  prefix: 'U',
  category: 'integrated',
  keywords: ['operational amplifier', 'opamp', 'two', '8 legs', 'preamp', 'filter', 'mixer'],
  ...pinout('opamp_dual', { inside: amplifiers('ab'), optional: spare('b'), nameOf }),
  ...fromModel('opamp_dual', settings),
  explanation: {
    summary: 'Two op-amps in one chip with eight legs. The usual form of an audio op-amp.',
    howItWorks:
      'Both amplifiers work on their own and share only the supply. Each moves its output until its two inputs are at the same voltage, as long as some of the output is fed back to its − input. Leg 1 is beside the notch or dot, and the numbers go around counter-clockwise.',
    inDepth: `Almost every dual op-amp has these same legs, so one can be swapped for another to compare them. The LM358 reaches the negative supply and works from a single battery, but it crosses over audibly in audio. The 4558 is the sound of the Tube Screamer, and the TL072 and NE5532 are quieter.\n\n${unusedAmplifier}`,
  },
};

export const quadOpamp: PartDefinition = {
  type: 'opamp-quad',
  name: 'Quad op-amp',
  prefix: 'U',
  category: 'integrated',
  keywords: ['operational amplifier', 'opamp', 'four', '14 legs', 'filter', 'synthesizer'],
  ...pinout('opamp_quad', { inside: amplifiers('abcd'), optional: spare('bcd'), nameOf }),
  ...fromModel('opamp_quad', settings),
  explanation: {
    summary: 'Four op-amps in one chip with fourteen legs, for filters and larger circuits.',
    howItWorks:
      'All four work on their own and share only the supply, which enters in the middle of the long sides: + on leg 4 and − on leg 11. That is not where most other chips with fourteen legs have it.',
    inDepth: `Four amplifiers on one piece of silicon stay at the same temperature and are well matched. That suits active filters and instrumentation amplifiers. They also share the heat: when one drives a heavy load, the offsets of the others drift.\n\n${unusedAmplifier}`,
  },
};
