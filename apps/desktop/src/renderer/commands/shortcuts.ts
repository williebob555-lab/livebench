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
