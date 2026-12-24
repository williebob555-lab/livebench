import type { GestureContribution } from '@livebench/module';

/**
 * What the mouse does on the bench besides pressing things with the left button. The user can
 * change all of it, so `pointer.ts` asks for these by id.
 */
export const gestures = [
  {
    id: 'workspace.pan',
    title: 'Move the view',
    description: 'Drags the whole bench along. A plain left drag only does it on empty space.',
    defaults: ['MiddleDrag', 'RightDrag', 'Space+LeftDrag'],
  },
  {
    id: 'workspace.selectBox',
    title: 'Select with a box',
    description: 'Drag from an empty place around the parts you want.',
    defaults: ['LeftDrag', 'Shift+LeftDrag'],
  },
  {
    id: 'workspace.zoom',
    title: 'Zoom',
    description: 'Zooms in and out around the pointer.',
    defaults: ['Wheel', 'Mod+Wheel'],
  },
  {
    id: 'workspace.scrollAcross',
    title: 'Move the view sideways',
    description: 'Turns the wheel into left and right.',
    defaults: ['Shift+Wheel'],
  },
  {
    id: 'workspace.scrollUp',
    title: 'Move the view up and down',
    description:
      'Turns the wheel into up and down. With a touchpad, map the plain wheel to this to move with two fingers.',
    defaults: ['Alt+Wheel'],
  },
  {
    id: 'workspace.menu',
    title: 'Open the menu',
    description: 'Shows what can be done with the part or place under the pointer.',
    defaults: ['RightClick'],
  },
  {
    id: 'workspace.selectMore',
    title: 'Select more',
    description: 'Hold it to add to the selection, or take from it, with a click or a box.',
    defaults: ['Shift'],
  },
  {
    id: 'workspace.keepPlacing',
    title: 'Place several',
    description: 'Hold it while you put a part down, and another one follows.',
    defaults: ['Shift'],
  },
  {
    id: 'workspace.moveFreely',
    title: 'Move without connecting',
    description: 'Hold it while you drop a part, and it does not connect to what it touches.',
    defaults: ['Shift'],
  },
  {
    id: 'workspace.pullOut',
    title: 'Pull out of the wires',
    description: 'Hold it while you pick up a part, and its wires stay behind with open ends.',
    defaults: ['Mod'],
  },
  {
    id: 'workspace.pullOutJoin',
    title: 'Pull out and join the wires',
    description: 'Hold it while you pick up a part, and the wires it was between become one.',
    defaults: ['Alt'],
  },
] as const satisfies readonly GestureContribution[];

export type GestureId = (typeof gestures)[number]['id'];
