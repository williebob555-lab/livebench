import { Dialog as RadixDialog } from 'radix-ui';
import type { ReactNode } from 'react';

interface DialogProps {
  title: string;
  description?: string;
  onClose(): void;
  /** Buttons, most important last. */
  actions?: ReactNode;
  children?: ReactNode;
}

/** A question or short form. Mount it to open it; it closes with Escape or a click outside. */
export function Dialog({ title, description, onClose, actions, children }: DialogProps) {
  return (
    <RadixDialog.Root open onOpenChange={(open) => !open && onClose()}>
      <RadixDialog.Portal>
        <RadixDialog.Overlay className="lb-scrim" />
        <RadixDialog.Content
          className="lb-dialog"
          {...(description ? {} : { 'aria-describedby': undefined })}
        >
          <div className="lb-dialog-body">
            <RadixDialog.Title>{title}</RadixDialog.Title>
            {description && <RadixDialog.Description>{description}</RadixDialog.Description>}
            {children}
            {actions && <div className="lb-dialog-actions">{actions}</div>}
          </div>
        </RadixDialog.Content>
      </RadixDialog.Portal>
    </RadixDialog.Root>
  );
}
