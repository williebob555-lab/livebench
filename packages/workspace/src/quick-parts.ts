import type { BenchContext, CommandContribution } from '@livebench/module';
import { editorFor } from './editor.ts';
import { inSentence } from './labels.ts';

/** The parts that circuits need most, each with a key that takes one in hand. */
const QUICK_PARTS: [type: string, name: string, shortcut: string][] = [
  ['resistor', 'Resistor', 'O'],
  ['capacitor', 'Capacitor', 'C'],
  ['electrolytic_capacitor', 'Electrolytic capacitor', 'Shift+C'],
  ['inductor', 'Inductor', 'L'],
  ['potentiometer', 'Potentiometer', 'P'],
  ['diode', 'Diode', 'D'],
  ['led', 'LED', 'E'],
  ['npn', 'NPN transistor', 'Q'],
  ['pnp', 'PNP transistor', 'Shift+Q'],
  ['opamp', 'Op-amp', 'U'],
  ['battery', 'Battery', 'B'],
  ['voltage_source', 'Voltage source', 'V'],
  ['ground', 'Ground', 'G'],
  ['switch', 'Switch', 'S'],
  ['loudspeaker', 'Loudspeaker', 'K'],
];

const article = (name: string): string => (/^[aeiou]|^LED/i.test(name) ? 'an' : 'a');

export const quickPartCommands: CommandContribution[] = QUICK_PARTS.map(
  ([type, name, shortcut]) => ({
    id: `workspace.place.${type}`,
    title: `Place ${article(name)} ${inSentence(name)}`,
    description: 'Takes one in hand, to put it down with a click.',
    keywords: ['add', 'insert', 'component'],
    group: 'Place parts',
    shortcut,
    enabled: (context: BenchContext) => context.circuit.get() !== null,
    run: (context: BenchContext) => {
      const editor = editorFor(context);
      const definition = editor.catalog.get(type);
      if (!definition) return;
      editor.beginPlacing({ kind: 'part', definition, rotation: 0, mirrored: false });
    },
  }),
);

/** The command that places a part of this type, for showing its key. */
export const quickPartCommand = (type: string): string | undefined =>
  QUICK_PARTS.some(([quick]) => quick === type) ? `workspace.place.${type}` : undefined;
