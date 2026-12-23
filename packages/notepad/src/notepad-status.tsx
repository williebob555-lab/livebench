import { useBench, useShortcut } from '@livebench/module';
import { Tooltip } from '@livebench/ui';
import { Calculator } from 'lucide-react';
import { NOTEPAD_PANEL } from './notepad.ts';

/** Opens and closes the notepad from the status bar. */
export function NotepadStatus() {
  const { runCommand } = useBench();
  const command = `panel.${NOTEPAD_PANEL}`;
  const shortcut = useShortcut(command);
  return (
    <Tooltip
      title="Calculator and notepad"
      description="Calculates with values such as 4k7, and keeps notes."
      shortcut={shortcut}
      side="top"
    >
      <button type="button" className="notepad-open" onClick={() => runCommand(command)}>
        <Calculator aria-hidden /> Calculator
      </button>
    </Tooltip>
  );
}
