import { Tooltip } from '@livebench/ui';
import type { CSSProperties, MouseEvent, ReactNode } from 'react';

interface FaceProps {
  /** The instrument's name, for screen readers. */
  label: string;
  /** Size of the front panel in its own units. Everything on it is placed in these. */
  width: number;
  height: number;
  /** SVG content: the case, the print on it, and its sockets. */
  art: ReactNode;
  className: string;
  children: ReactNode;
}

/**
 * A model of an instrument's front panel. It fills the width of its container and scales as a
 * whole. Presses on the bare case are left alone, so that a bench can use them to move it.
 */
export function Face({ label, width, height, art, className, children }: FaceProps) {
  const size = { '--face-width': width, '--face-height': height } as CSSProperties;
  return (
    <section
      className={`lb-face ${className}`}
      aria-label={label}
      style={size}
      data-theme="dark"
      onMouseDown={keepKeys}
    >
      <div className="lb-face-content">
        <svg viewBox={`0 0 ${width} ${height}`} aria-hidden="true">
          {art}
        </svg>
        {children}
      </div>
    </section>
  );
}

/**
 * Whoever clicks a key of an instrument and then presses the space bar wants to start or stop time,
 * and not to press that key again. So a click does not move the keyboard there. Tab still does.
 * Knobs take the keyboard, because the arrow keys turn them.
 */
function keepKeys(event: MouseEvent) {
  if ((event.target as Element).closest('[role="spinbutton"]')) return;
  event.preventDefault();
  // A field that was being typed in is done, as with a click anywhere else.
  if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
}

/** A place on the panel, given by its centre. */
export function centredAt(x: number, y: number, width: number, height = width): CSSProperties {
  return {
    left: units(x - width / 2),
    top: units(y - height / 2),
    width: units(width),
    height: units(height),
  };
}

export const units = (value: number): string => `calc(${value} * var(--u))`;

export interface FaceKeyProps {
  /** Centre and size, in the units of the face. */
  at: readonly [x: number, y: number, width: number, height: number];
  name: string;
  help: string;
  onPress(): void;
  look: 'dark' | 'light' | 'round' | 'oval';
  /** Colour of the lamp inside, when it is lit. */
  lamp?: string | null | undefined;
  /** For keys that stay on, such as an output switch. */
  pressed?: boolean | undefined;
  /** What is printed on the key. */
  children?: ReactNode;
}

export function FaceKey({ at, name, help, onPress, look, lamp, pressed, children }: FaceKeyProps) {
  const style = { ...centredAt(...at), '--lamp': lamp ?? undefined } as CSSProperties;
  return (
    <Tooltip title={name} description={help}>
      <button
        type="button"
        className="lb-face-key"
        aria-label={name}
        aria-pressed={pressed}
        data-look={look}
        data-lit={lamp ? '' : undefined}
        style={style}
        onClick={onPress}
      >
        {children}
      </button>
    </Tooltip>
  );
}
