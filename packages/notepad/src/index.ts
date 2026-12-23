import type { BenchModule } from '@livebench/module';
import { NOTEPAD_PANEL, notepadFor } from './notepad.ts';
import { NotepadPanel } from './notepad-panel.tsx';
import { NotepadStatus } from './notepad-status.tsx';

/** A page for notes that calculates with component values, floating above the bench. */
export const notepadModule: BenchModule = {
  id: 'notepad',
  panels: [
    {
      id: NOTEPAD_PANEL,
      title: 'Notepad',
      component: NotepadPanel,
      placement: 'floating',
      size: 380,
      command: {
        title: 'Calculator and notepad',
        description: 'Works out values such as 1/(2π·10k·100n) as you type, and keeps your notes.',
        keywords: ['calculate', 'math', 'formula', 'notes', 'scratch', 'text'],
        shortcut: 'Mod+E',
      },
    },
  ],
  commands: [
    {
      id: 'notepad.copy',
      title: 'Copy the result of this line',
      description: 'Copies the result beside the text cursor in the notepad, to paste as a value.',
      keywords: ['calculator', 'clipboard'],
      group: 'Notepad',
      shortcut: 'Mod+Enter',
      enabled: (context) => context.circuit.get() !== null,
      run: (context) => {
        const notepad = notepadFor(context);
        return notepad.copy(notepad.line.get());
      },
    },
  ],
  status: [{ id: 'notepad', side: 'right', component: NotepadStatus }],
};
