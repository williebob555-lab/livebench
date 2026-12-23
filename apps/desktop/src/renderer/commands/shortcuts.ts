/** Shortcuts that a text field needs for itself. */
export const editsText = (shortcut: string): boolean =>
  /^Mod\+([ACVXYZ]|Shift\+Z|Left|Right|Up|Down|Backspace|Delete)$/i.test(shortcut);

/** True for Enter and Space on a button that has the focus. */
export function pressesButton(event: KeyboardEvent): boolean {
  return (
    (event.key === 'Enter' || event.key === ' ') &&
    !(event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) &&
    event.target instanceof HTMLElement &&
    event.target.closest('button, a[href], summary, [role="button"]') !== null
  );
}

/** True where plain keys must do what they normally do, such as in a text field. */
export function isTyping(target: EventTarget | null): boolean {
  return (
    target instanceof HTMLElement &&
    (target.isContentEditable ||
      target.closest('input, textarea, select, [role="menu"], [role="dialog"]') !== null)
  );
}
