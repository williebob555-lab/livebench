import { Switch as RadixSwitch, Tooltip as RadixTooltip, ToggleGroup } from 'radix-ui';
import type { ComponentProps, ReactNode } from 'react';

export const TooltipProvider = RadixTooltip.Provider;

interface TooltipProps {
  title: string;
  /** What it does, in words a newcomer understands. */
  description?: string | undefined;
  shortcut?: string | undefined;
  side?: 'top' | 'right' | 'bottom' | 'left';
  /** Only to close it early. It opens and closes by itself. */
  open?: boolean;
  onOpenChange?(open: boolean): void;
  children: ReactNode;
}

export function Tooltip({
  title,
  description,
  shortcut,
  side = 'bottom',
  open,
  onOpenChange,
  children,
}: TooltipProps) {
  const control = open === undefined ? {} : { open };
  return (
    <RadixTooltip.Root {...control} {...(onOpenChange && { onOpenChange })}>
      <RadixTooltip.Trigger asChild>{children}</RadixTooltip.Trigger>
      <RadixTooltip.Portal>
        <RadixTooltip.Content
          className="lb-tooltip"
          side={side}
          sideOffset={6}
          collisionPadding={8}
        >
          <strong>
            {title}
            {shortcut && <Kbd>{shortcut}</Kbd>}
          </strong>
          {description && <p>{description}</p>}
        </RadixTooltip.Content>
      </RadixTooltip.Portal>
    </RadixTooltip.Root>
  );
}

export function Kbd({ children }: { children: ReactNode }) {
  return <kbd className="lb-kbd">{children}</kbd>;
}

interface ButtonProps extends ComponentProps<'button'> {
  variant?: 'normal' | 'primary' | 'quiet';
}

export function Button({ variant = 'normal', ...props }: ButtonProps) {
  return <button type="button" className="lb-button" data-variant={variant} {...props} />;
}

interface IconButtonProps extends Omit<ButtonProps, 'title' | 'children'> {
  /** Name of the action, for the tooltip and for screen readers. */
  title: string;
  description?: string | undefined;
  shortcut?: string | undefined;
  side?: TooltipProps['side'];
  children: ReactNode;
}

export function IconButton({
  title,
  description,
  shortcut,
  side = 'bottom',
  variant = 'quiet',
  ...props
}: IconButtonProps) {
  return (
    <Tooltip title={title} description={description} shortcut={shortcut} side={side}>
      <Button variant={variant} data-icon-only aria-label={title} {...props} />
    </Tooltip>
  );
}

interface SwitchProps {
  label: string;
  checked: boolean;
  onChange(checked: boolean): void;
  disabled?: boolean;
}

export function Switch({ label, checked, onChange, disabled = false }: SwitchProps) {
  return (
    <RadixSwitch.Root
      className="lb-switch"
      aria-label={label}
      checked={checked}
      disabled={disabled}
      onCheckedChange={onChange}
    >
      <RadixSwitch.Thumb />
    </RadixSwitch.Root>
  );
}

interface SegmentedProps<T extends string> {
  label: string;
  value: T;
  options: { value: T; label: string }[];
  onChange(value: T): void;
}

/** One choice out of a few, all visible. */
export function Segmented<T extends string>({
  label,
  value,
  options,
  onChange,
}: SegmentedProps<T>) {
  return (
    <ToggleGroup.Root
      type="single"
      className="lb-segmented"
      aria-label={label}
      value={value}
      onValueChange={(next) => next && onChange(next as T)}
    >
      {options.map((option) => (
        <ToggleGroup.Item key={option.value} value={option.value}>
          {option.label}
        </ToggleGroup.Item>
      ))}
    </ToggleGroup.Root>
  );
}
