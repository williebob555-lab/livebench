import type { Part } from '@livebench/document';
import {
  type BenchContext,
  type CommandContribution,
  type Setting,
  toolPin,
} from '@livebench/module';
import {
  ClipboardPaste,
  Copy,
  CopyPlus,
  CornerDownRight,
  FlipHorizontal2,
  Hash,
  Maximize,
  Pin,
  Plus,
  RotateCcw,
  RotateCw,
  Scissors,
  StickyNote,
  Trash2,
  Waypoints,
  Wrench,
} from 'lucide-react';
import { type Editor, editorFor } from './editor.ts';
import { WireIcon } from './panels/icons.tsx';
import { quickPartCommands } from './quick-parts.ts';
import {
  flowDirection,
  showCurrent,
  showHeat,
  showSymbols,
  showValues,
  showVoltage,
} from './settings.ts';

/** One press of the zoom buttons or keys. */
const ZOOM_STEP = 1.2;

const hasSelection = (context: BenchContext) =>
  context.circuit.get() !== null && context.selection.get().size > 0;
/** The selected parts that have failed. */
export const brokenParts = (context: BenchContext): string[] =>
  [...context.selection.get()].filter((id) => editorFor(context).failureOf(id));

const hasCircuit = (context: BenchContext) => context.circuit.get() !== null;

/** The selected instrument, if it is the only thing selected and has a display. */
export function displayedPart(context: BenchContext): Part | undefined {
  const [id, ...others] = context.selection.get();
  const part = others.length === 0 ? context.circuit.get()?.get().parts[id ?? ''] : undefined;
  const isShown =
    part && (context.displays[part.type]?.(part.model) || context.devices[part.type]?.picture);
  return isShown ? part : undefined;
}

/** Turning also works on a part that has not been put down yet. */
const canTurn = (context: BenchContext) =>
  hasSelection(context) || editorFor(context).mode.get().kind === 'place';

const act =
  (action: (editor: Editor) => void) =>
  (context: BenchContext): void =>
    action(editorFor(context));

const nudge = (
  name: string,
  shortcut: string,
  by: { x: number; y: number },
): CommandContribution => ({
  id: `workspace.nudge.${name}`,
  title: `Move ${name} one step`,
  description: `Moves the selection one grid step ${name}. Its wires follow.`,
  shortcut,
  enabled: hasSelection,
  run: act((editor) => editor.nudge(by)),
});

const toggle = (
  id: string,
  title: string,
  description: string,
  shortcut: string,
  setting: Setting<boolean>,
): CommandContribution => ({
  id: `workspace.${id}`,
  title,
  description,
  shortcut,
  menu: { name: 'View', group: 3 },
  enabled: hasCircuit,
  run: ({ settings }) => settings.set(setting, !settings.get(setting)),
});

export const commands: CommandContribution[] = [
  {
    id: 'workspace.add',
    title: 'Add a part…',
    description: 'Finds a part by name or purpose and puts it on the bench.',
    icon: Plus,
    keywords: ['component', 'insert', 'place', 'new'],
    shortcut: 'A',
    menu: { name: 'Edit', group: 2 },
    enabled: hasCircuit,
    run: act((editor) => editor.openAdd()),
  },
  {
    id: 'workspace.wire',
    title: 'Draw a wire',
    description:
      'Connects two points. You can also just drag from a terminal, or from the middle of a wire.',
    icon: WireIcon,
    keywords: ['connect', 'cable', 'branch', 'join'],
    shortcut: 'W',
    menu: { name: 'Edit', group: 2 },
    enabled: hasCircuit,
    run: act((editor) => {
      editor.cancel();
      editor.mode.set({ kind: 'wire-start' });
    }),
  },
  {
    id: 'workspace.rightAngles',
    title: 'Right angles only',
    description:
      'Wires turn in right angles and go around parts. Switch it off to draw them straight from point to point.',
    icon: CornerDownRight,
    keywords: ['wire', 'orthogonal', 'square', 'straight', 'diagonal', 'route'],
    shortcut: 'Shift+W',
    menu: { name: 'Edit', group: 2 },
    enabled: hasCircuit,
    run: act((editor) => editor.setRightAngles(!editor.rightAngles)),
  },
  {
    id: 'workspace.note',
    title: 'Write a note',
    description: 'Puts text on the bench, for labels and reminders.',
    icon: StickyNote,
    keywords: ['text', 'label', 'comment'],
    shortcut: 'N',
    menu: { name: 'Edit', group: 2 },
    enabled: hasCircuit,
    run: act((editor) => editor.openNote()),
  },
  {
    id: 'workspace.cut',
    title: 'Cut',
    description: 'Takes the selection off the bench and keeps it for pasting.',
    icon: Scissors,
    shortcut: 'Mod+X',
    menu: { name: 'Edit', group: 3 },
    enabled: hasSelection,
    run: act((editor) => editor.cut()),
  },
  {
    id: 'workspace.copy',
    title: 'Copy',
    description: 'Keeps a copy of the selection, with the wires inside it.',
    icon: Copy,
    shortcut: 'Mod+C',
    menu: { name: 'Edit', group: 3 },
    enabled: hasSelection,
    run: act((editor) => editor.copy()),
  },
  {
    id: 'workspace.paste',
    title: 'Paste',
    description:
      'Picks up copied parts, to put them down with a click. A copied value such as 4.7 kΩ goes into the selected part.',
    icon: ClipboardPaste,
    shortcut: 'Mod+V',
    menu: { name: 'Edit', group: 3 },
    enabled: (context) => {
      const editor = editorFor(context);
      return hasCircuit(context) && (editor.canPaste.get() || editor.valued !== undefined);
    },
    run: act((editor) => editor.paste()),
  },
  {
    id: 'workspace.duplicate',
    title: 'Duplicate',
    description: 'Picks up a copy of the selection, to put it down with a click.',
    icon: CopyPlus,
    shortcut: 'Mod+D',
    menu: { name: 'Edit', group: 3 },
    enabled: hasSelection,
    run: act((editor) => editor.duplicate()),
  },
  {
    id: 'workspace.repair',
    title: 'Put in a fresh one',
    description: 'Replaces the selected parts that have failed.',
    icon: Wrench,
    keywords: ['repair', 'replace', 'broken', 'burnt', 'fix'],
    menu: { name: 'Edit', group: 3 },
    enabled: (context) => brokenParts(context).length > 0,
    run: act((editor) => {
      for (const id of brokenParts(editor.context)) editor.repair(id);
    }),
  },
  {
    id: 'workspace.delete',
    title: 'Delete',
    description: 'Removes the selection and the wires attached to it.',
    icon: Trash2,
    keywords: ['remove', 'erase'],
    shortcut: ['Delete', 'Backspace'],
    menu: { name: 'Edit', group: 3 },
    enabled: hasSelection,
    run: act((editor) => editor.remove()),
  },
  {
    id: 'workspace.selectAll',
    title: 'Select all',
    description: 'Selects everything on the bench.',
    shortcut: 'Mod+A',
    menu: { name: 'Edit', group: 3 },
    enabled: hasCircuit,
    run: act((editor) => editor.selectAll()),
  },
  {
    id: 'workspace.rotate',
    title: 'Rotate right',
    description: 'Turns the selection a quarter turn. Its wires stay connected.',
    icon: RotateCw,
    keywords: ['turn'],
    shortcut: 'R',
    menu: { name: 'Edit', group: 4 },
    enabled: canTurn,
    run: act((editor) => editor.rotate(1)),
  },
  {
    id: 'workspace.rotateLeft',
    title: 'Rotate left',
    description: 'Turns the selection a quarter turn the other way.',
    icon: RotateCcw,
    keywords: ['turn'],
    shortcut: 'Shift+R',
    menu: { name: 'Edit', group: 4 },
    enabled: canTurn,
    run: act((editor) => editor.rotate(-1)),
  },
  {
    id: 'workspace.mirror',
    title: 'Mirror',
    description: 'Flips the selection left to right.',
    icon: FlipHorizontal2,
    keywords: ['flip'],
    shortcut: 'M',
    menu: { name: 'Edit', group: 4 },
    enabled: canTurn,
    run: act((editor) => editor.mirror()),
  },
  {
    id: 'workspace.tidy',
    title: 'Tidy wires',
    description: 'Finds new paths for the selected wires, or for all wires of the selected parts.',
    icon: Waypoints,
    keywords: ['route', 'clean', 'reroute'],
    shortcut: 'T',
    menu: { name: 'Edit', group: 4 },
    enabled: hasSelection,
    run: act((editor) => editor.tidyWires()),
  },
  {
    id: 'workspace.value',
    title: 'Change the value',
    description:
      'Opens the value of the selected part at the part itself. You can also just type it, such as 4k7.',
    icon: Hash,
    keywords: ['edit', 'resistance', 'capacitance', 'set'],
    shortcut: 'Enter',
    menu: { name: 'Edit', group: 4 },
    enabled: (context) => editorFor(context).valued !== undefined,
    run: act((editor) => editor.openValue()),
  },
  nudge('left', 'Left', { x: -1, y: 0 }),
  nudge('right', 'Right', { x: 1, y: 0 }),
  nudge('up', 'Up', { x: 0, y: -1 }),
  nudge('down', 'Down', { x: 0, y: 1 }),
  {
    id: 'workspace.escape',
    title: 'Stop or deselect',
    description: 'Stops placing or wiring. Pressed again, it clears the selection.',
    shortcut: 'Escape',
    enabled: hasCircuit,
    run: act((editor) => editor.escape()),
  },
  {
    id: 'workspace.fit',
    title: 'Show the whole circuit',
    description: 'Zooms and moves the view so that everything is visible.',
    icon: Maximize,
    keywords: ['zoom', 'fit', 'centre'],
    shortcut: 'F',
    menu: { name: 'View', group: 2 },
    enabled: hasCircuit,
    run: act((editor) => editor.fit()),
  },
  {
    id: 'workspace.fitSelection',
    title: 'Show the selection',
    description: 'Zooms in on the selected parts.',
    keywords: ['zoom', 'focus'],
    shortcut: 'Shift+F',
    menu: { name: 'View', group: 2 },
    enabled: hasSelection,
    run: act((editor) => editor.fit(true)),
  },
  {
    id: 'workspace.pinDisplay',
    title: 'Pin the display',
    description: 'Keeps the display of an instrument in view while the bench moves, or lets it go.',
    icon: Pin,
    keywords: ['screen', 'corner', 'fixed', 'instrument', 'keep', 'unpin'],
    menu: { name: 'View', group: 2 },
    enabled: (context) => displayedPart(context) !== undefined,
    run: (context) => {
      const part = displayedPart(context);
      if (part) context.pins.toggle(toolPin(part.id));
    },
  },
  {
    id: 'workspace.zoomIn',
    title: 'Zoom in',
    description: 'Shows the bench larger.',
    shortcut: ['Plus', '='],
    menu: { name: 'View', group: 2 },
    enabled: hasCircuit,
    run: act((editor) => editor.zoomBy(ZOOM_STEP)),
  },
  {
    id: 'workspace.zoomOut',
    title: 'Zoom out',
    description: 'Shows more of the bench.',
    shortcut: '-',
    menu: { name: 'View', group: 2 },
    enabled: hasCircuit,
    run: act((editor) => editor.zoomBy(1 / ZOOM_STEP)),
  },
  toggle(
    'showVoltage',
    'Colour by voltage',
    'Colours every wire by its voltage, from negative to positive.',
    'Alt+1',
    showVoltage,
  ),
  toggle(
    'showCurrent',
    'Moving current',
    'Shows current as moving marks. Faster means more current.',
    'Alt+2',
    showCurrent,
  ),
  toggle(
    'showHeat',
    'Heat',
    'Shows which parts get warm, and how hot they are.',
    'Alt+3',
    showHeat,
  ),
  toggle(
    'showValues',
    'Voltage values',
    'Writes the voltage on every connection.',
    'Alt+4',
    showValues,
  ),
  toggle(
    'showSymbols',
    'Schematic symbols',
    'Shows the symbol of every part instead of the part itself. Pointing at a part does the same for one.',
    'Alt+5',
    showSymbols,
  ),
  {
    id: 'workspace.flowDirection',
    title: 'Swap the direction of current',
    description:
      'Switches between conventional current, from plus to minus, and the electrons, which move the other way.',
    keywords: ['electrons', 'conventional', 'flow'],
    menu: { name: 'View', group: 3 },
    enabled: hasCircuit,
    run: ({ settings }) =>
      settings.set(
        flowDirection,
        settings.get(flowDirection) === 'conventional' ? 'electrons' : 'conventional',
      ),
  },
  ...quickPartCommands,
];
