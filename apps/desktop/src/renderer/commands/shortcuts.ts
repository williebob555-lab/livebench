interface KeyPress {
  key: string;
  ctrlKey: boolean;
  shiftKey: boolean;
  altKey: boolean;
  metaKey: boolean;
}

const NAMED_KEYS: Record<string, string> = {
  Space: ' ',
  Left: 'ArrowLeft',
  Right: 'ArrowRight',
  Up: 'ArrowUp',
  Down: 'ArrowDown',
  Plus: '+',
};

/** Compares a shortcut such as 'Mod+Shift+Z' with a key press. Mod is Ctrl. */
export function matchesShortcut(shortcut: string, event: KeyPress): boolean {
  const parts = shortcut.split('+');
  const name = parts.at(-1) ?? '';
  const key = NAMED_KEYS[name] ?? name;
  if (event.metaKey || event.ctrlKey !== parts.includes('Mod')) return false;
  if (event.altKey !== parts.includes('Alt')) return false;
  // On many layouts symbols need Shift, so Shift only has to match for letters and named keys.
  const isSymbol = key.length === 1 && !/[a-z0-9 ]/i.test(key);
  if (!isSymbol && event.shiftKey !== parts.includes('Shift')) return false;
  return event.key.toLowerCase() === key.toLowerCase();
}

export const formatShortcut = (shortcut: string): string =>
  shortcut
    .split('+')
    .map(
      (part) =>
        ({ Mod: 'Ctrl', Plus: '+', Left: '←', Right: '→', Up: '↑', Down: '↓' })[part] ?? part,
    )
    .join(' ');

/** Shortcuts that a text field needs for itself. */
export const editsText = (shortcut: string): boolean =>
  /^Mod\+([ACVXYZ]|Shift\+Z|Left|Right|Up|Down|Backspace|Delete)$/i.test(shortcut);

/** True where plain keys must do what they normally do, such as in a text field. */
export function isTyping(target: EventTarget | null): boolean {
  return (
    target instanceof HTMLElement &&
    (target.isContentEditable ||
      target.closest('input, textarea, select, [role="menu"], [role="dialog"]') !== null)
  );
}
