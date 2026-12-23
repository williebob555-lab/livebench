/**
 * Gives the keyboard to the dialog itself. Otherwise its first button gets it and shows its tooltip,
 * and then Escape closes the tooltip instead of the dialog.
 */
export function focusDialog(event: Event): void {
  event.preventDefault();
  (event.currentTarget as HTMLElement).focus();
}
