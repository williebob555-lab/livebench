import { flushSync } from 'react-dom';
import type { Editor } from './editor.ts';

const NOT_FOR_US = 'input, textarea, select, [contenteditable], [role="dialog"], [role="menu"]';

/**
 * Typing a number changes the value of the selected part, without any key before it. A key that
 * the user has given to a command keeps doing that.
 */
export function attachTyping(editor: Editor): () => void {
  const listen = (event: KeyboardEvent) => {
    if (event.defaultPrevented || event.ctrlKey || event.altKey || event.metaKey) return;
    if (!/^\d$/.test(event.key)) return;
    if (event.target instanceof Element && event.target.closest(NOT_FOR_US)) return;
    // The field has to be there before this event ends: then the digit itself lands in it.
    if (editor.valued) flushSync(() => editor.openValue());
  };
  window.addEventListener('keydown', listen);
  return () => window.removeEventListener('keydown', listen);
}
