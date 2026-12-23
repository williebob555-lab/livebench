import { type PointerEvent, type ReactNode, useRef } from 'react';

interface MarkerProps {
  kind: 'ground' | 'level' | 'time' | 'cursor-time' | 'cursor-voltage';
  label: string;
  tint?: string | undefined;
  x: number;
  y: number;
  /** New position within the plot, in pixels. */
  onMove(x: number, y: number): void;
  children: ReactNode;
}

/** Something on the screen of an instrument that can be dragged, or moved with the arrow keys. */
export function Marker({ kind, label, tint, x, y, onMove, children }: MarkerProps) {
  const grip = useRef<{ x: number; y: number } | null>(null);
  const start = (event: PointerEvent<HTMLButtonElement>) => {
    event.currentTarget.setPointerCapture(event.pointerId);
    grip.current = { x: event.clientX - x, y: event.clientY - y };
  };
  const move = (event: PointerEvent) => {
    if (grip.current) onMove(event.clientX - grip.current.x, event.clientY - grip.current.y);
  };
  const end = () => {
    grip.current = null;
  };
  return (
    <button
      type="button"
      className="lb-scope-marker"
      data-kind={kind}
      data-tint={tint}
      title={label}
      aria-label={label}
      style={{ translate: `${x}px ${y}px` }}
      onPointerDown={start}
      onPointerMove={move}
      onPointerUp={end}
      onPointerCancel={end}
      onKeyDown={(event) => {
        const step = {
          ArrowUp: [0, -2],
          ArrowDown: [0, 2],
          ArrowLeft: [-2, 0],
          ArrowRight: [2, 0],
        }[event.key];
        if (!step) return;
        event.preventDefault();
        onMove(x + (step[0] ?? 0), y + (step[1] ?? 0));
      }}
    >
      <span>{children}</span>
    </button>
  );
}
