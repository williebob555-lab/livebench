import { type FaceDefinition, faceOf, type Point } from '@livebench/catalog';
import type { Part } from '@livebench/document';
import { faceSize } from '@livebench/document';
import { type FaceComponent, toolPin, useBench } from '@livebench/module';
import { IconButton, useObservable } from '@livebench/ui';
import { Pin } from 'lucide-react';
import { type CSSProperties, memo, type Ref, useEffect, useMemo, useRef } from 'react';
import type { Editor, HeldLead } from '../editor.ts';
import { HANDLE, type PlacedLead, placedLeads } from '../wiring/leads.ts';
import { useEditor } from './hooks.ts';

/**
 * The instruments that stand on the bench, with their cables in front of everything. The layer is
 * moved and scaled by the bench's camera, through its transform and `--ws-scale`. The cables are
 * drawn by the editor's cable layer, because they move with every frame.
 */
export function Instruments({ ref }: { ref: Ref<HTMLDivElement> }) {
  const editor = useEditor();
  const document = useObservable(editor.shown);
  const { faces, selection } = useBench();
  const selected = useObservable(selection);
  const held = useObservable(editor.heldLead);
  const parts = Object.values(document?.parts ?? {}).filter(
    (part) => editor.catalog.get(part.type)?.face,
  );
  // Only the leads of the instrument whose probe is in the hand change with every movement.
  const resting = useMemo(
    () =>
      document &&
      new Map(
        Object.values(document.parts).map((part) => [
          part.id,
          placedLeads(document, editor.catalog, part),
        ]),
      ),
    [document, editor],
  );
  const heldTail = useRef<Point | undefined>(undefined);
  const leads = parts.flatMap((part) => {
    if (!document || held?.part !== part.id) return resting?.get(part.id) ?? [];
    return placedLeads(document, editor.catalog, part, { ...held, tail: heldTail.current });
  });
  useEffect(() => {
    heldTail.current = leads.find((lead) => isHeld(held, lead))?.tail;
    if (!document) return;
    const isMoving = held !== null || document !== editor.document;
    editor.cables.setLeads(document, editor.catalog, leads, isMoving);
  });
  return (
    <div ref={ref} className="ws-layer">
      {parts.map((part) => (
        <Instrument
          key={part.id}
          part={part}
          editor={editor}
          component={faces[part.type]}
          selected={selected.has(part.id)}
        />
      ))}
      <svg className="ws-leads" aria-hidden="true">
        <g className="ws-leads-scale">
          {leads.map((lead) => (
            <Tip key={`${lead.part}/${lead.terminal}`} lead={lead} held={isHeld(held, lead)} />
          ))}
        </g>
      </svg>
    </div>
  );
}

const isHeld = (held: HeldLead | null, lead: PlacedLead): boolean =>
  held?.part === lead.part && held.terminal === lead.terminal;

function Instrument({
  part,
  editor,
  component,
  selected,
}: {
  part: Part;
  editor: Editor;
  component: FaceComponent | undefined;
  selected: boolean;
}) {
  const { displays } = useBench();
  const definition = editor.catalog.get(part.type);
  const face = definition && faceOf(definition, part.model);
  if (!face) return null;
  const { width, height } = faceSize(part, face);
  const place = {
    '--x': part.at.x,
    '--y': part.at.y,
    '--w': width,
    '--h': height,
    ...(face.body && bodyStyle(face.body, width)),
  } as CSSProperties;
  return (
    <section
      className="ws-face"
      style={place}
      data-part={part.id}
      data-selected={selected ? '' : undefined}
      aria-label={`${part.name}, ${editor.nameOf(part) ?? definition.name}`}
    >
      {component ? (
        <Face component={component} partId={part.id} />
      ) : (
        <p className="ws-face-missing">{definition.name}</p>
      )}
      {displays[part.type]?.(part.model) && <PinButton part={part} />}
      <span className="ws-face-resize" data-resize="" title="Drag to resize" />
    </section>
  );
}

const bodyStyle = ({ radius, inset }: NonNullable<FaceDefinition['body']>, width: number) => {
  const length = (share: number) => `calc(${share * width}px * var(--ws-scale))`;
  return { '--body-radius': length(radius), '--body-inset': inset.map(length).join(' ') };
};

/** Keeps the display in view, wherever the bench is moved. */
function PinButton({ part }: { part: Part }) {
  const { pins } = useBench();
  const id = toolPin(part.id);
  const isPinned = useObservable(pins.isPinned(id));
  return (
    <span className="ws-face-pin">
      <IconButton
        title={isPinned ? 'Unpin the display' : 'Pin the display'}
        description="Keeps it in a corner of the screen while the bench moves and zooms."
        aria-pressed={isPinned}
        onClick={() => pins.toggle(id)}
      >
        <Pin />
      </IconButton>
    </span>
  );
}

/** Moving an instrument must not make its whole front panel render again. */
const Face = memo(
  ({ component: Component, partId }: { component: FaceComponent; partId: string }) => (
    <Component partId={partId} />
  ),
);

/** Where a tip can be grabbed. The tip itself is drawn by the cable layer. */
function Tip({ lead, held }: { lead: PlacedLead; held: boolean }) {
  const angle = (Math.atan2(lead.tail.x, -lead.tail.y) * 180) / Math.PI;
  return (
    <g
      className="ws-tip"
      data-part={lead.part}
      data-lead={lead.terminal}
      data-held={held ? '' : undefined}
      data-touching={lead.touching ? '' : undefined}
      transform={`translate(${lead.tip.x} ${lead.tip.y}) rotate(${angle})`}
    >
      <rect
        className="ws-tip-area"
        x={-0.7}
        y={-HANDLE[lead.kind] - 0.2}
        width={1.4}
        height={HANDLE[lead.kind] + 0.5}
        rx={0.6}
      />
    </g>
  );
}
