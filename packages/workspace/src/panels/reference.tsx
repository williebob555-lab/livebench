import { DraggedValueGhost, useBench, useValueDrag } from '@livebench/module';
import { formatQuantity, Tooltip } from '@livebench/ui';
import type { ReactNode } from 'react';

/**
 * A value that can be taken along by its name: with a click into the notepad, or by dragging it
 * there or onto another part. That part then follows a setting, and keeps the number of a reading.
 */
export function Reference({
  name,
  help,
  children,
}: {
  name: string;
  help?: string;
  children: ReactNode;
}) {
  const { references, valueInHand } = useBench();
  // Only looked up when it is needed, because a bench has many of them.
  const taken = () => {
    const found = references.read(name);
    if (!found || 'problem' in found) return '';
    return found.kind === 'setting' ? `=${name}` : formatQuantity(found.value, found.unit);
  };
  const { dragged, onPointerDown, wasDragged } = useValueDrag(valueInHand, taken, {
    references,
    name,
  });
  return (
    <>
      <Tooltip
        title={name}
        description={[help, 'Click to use it in the notepad, or drag it onto another part.']
          .filter(Boolean)
          .join(' ')}
        side="left"
      >
        <button
          type="button"
          className="ws-reference"
          onPointerDown={onPointerDown}
          onClick={() => {
            if (!wasDragged.current) references.insert(name);
          }}
        >
          {children}
        </button>
      </Tooltip>
      {dragged && <DraggedValueGhost text={name} {...dragged} />}
    </>
  );
}
