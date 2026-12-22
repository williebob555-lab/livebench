import type { Part } from '@livebench/document';
import { faceSize } from '@livebench/document';
import { type FaceComponent, useBench } from '@livebench/module';
import { useObservable } from '@livebench/ui';
import { type CSSProperties, memo, type Ref } from 'react';
import type { Editor } from '../editor.ts';
import { along, HANDLE, type PlacedLead, placedLeads } from '../wiring/leads.ts';
import { useEditor } from './hooks.ts';

/**
 * The instruments that stand on the bench, with their cables in front of everything. The layer is
 * moved and scaled by the bench's camera, through its transform and `--ws-scale`.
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
  const leads = parts.flatMap((part) =>
    document
      ? placedLeads(document, editor.catalog, part, held?.part === part.id ? held : null)
      : [],
  );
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
            <Cable key={`${lead.part}/${lead.terminal}`} lead={lead} />
          ))}
          {leads.map((lead) => (
            <Tip
              key={`${lead.part}/${lead.terminal}`}
              lead={lead}
              held={held?.part === lead.part && held.terminal === lead.terminal}
            />
          ))}
        </g>
      </svg>
    </div>
  );
}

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
  const definition = editor.catalog.get(part.type);
  if (!definition?.face) return null;
  const { width, height } = faceSize(part, definition.face);
  const place = {
    '--x': part.at.x,
    '--y': part.at.y,
    '--w': width,
    '--h': height,
  } as CSSProperties;
  return (
    <section
      className="ws-face"
      style={place}
      data-part={part.id}
      data-selected={selected ? '' : undefined}
      aria-label={`${part.name}, ${definition.name}`}
    >
      {component ? (
        <Face component={component} partId={part.id} />
      ) : (
        <p className="ws-face-missing">{definition.name}</p>
      )}
      <span className="ws-face-name">{part.name}</span>
      <span className="ws-face-resize" data-resize="" title="Drag to resize" />
    </section>
  );
}

/** Moving an instrument must not make its whole front panel render again. */
const Face = memo(
  ({ component: Component, partId }: { component: FaceComponent; partId: string }) => (
    <Component partId={partId} />
  ),
);

/** Leaves the socket downwards, swings out to the side, and enters the handle from behind. */
function cablePath({ from, tip, tail, kind }: PlacedLead): string {
  const end = along(tip, tail, HANDLE[kind]);
  const reach = Math.hypot(end.x - from.x, end.y - from.y);
  const slack = Math.min(7, 0.5 + reach * 0.4);
  // A cable that has to go up needs room to turn around.
  const aside = end.y < from.y + slack ? Math.sign(end.x - from.x || 1) * slack * 0.7 : 0;
  const out = { x: from.x + aside, y: from.y + slack };
  const into = along(end, tail, slack * 0.8);
  return `M${from.x} ${from.y}C${out.x} ${out.y} ${into.x} ${into.y} ${end.x} ${end.y}`;
}

function Cable({ lead }: { lead: PlacedLead }) {
  const d = lead.parked
    ? `M${lead.from.x} ${lead.from.y}L${lead.tip.x} ${lead.tip.y - HANDLE[lead.kind]}`
    : cablePath(lead);
  const color = lead.kind === 'probe' ? 'var(--ws-probe)' : lead.color;
  return (
    <g className="ws-cable" data-kind={lead.kind}>
      <path d={d} className="ws-cable-edge" />
      <path d={d} stroke={color} />
      <path d={d} className="ws-cable-shine" />
    </g>
  );
}

/** Drawn with the tip at the origin and the handle pointing up. */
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
      {lead.kind === 'probe' ? (
        <>
          <path className="ws-metal" d="M0 0L.07 -.55H-.07Z" />
          <path
            className="ws-grip"
            d="M-.14 -.5H.14L.24 -1.05V-2.7Q.24 -3 0 -3Q-.24 -3 -.24 -2.7V-1.05Z"
          />
          <path className="ws-grip-edge" d="M-.4 -1.1H.4" />
          <rect x={-0.24} y={-2.35} width={0.48} height={0.26} fill={lead.color} />
        </>
      ) : lead.kind === 'clip' ? (
        <>
          <path className="ws-metal" d="M-.03 0L-.2 -.55L-.1 -.75H.1L.2 -.55L.03 0L0 -.3Z" />
          <path
            className="ws-boot"
            d="M-.2 -.6H.2L.3 -1.1L.12 -1.5H-.12L-.3 -1.1Z"
            fill={lead.color}
          />
        </>
      ) : (
        <>
          <path className="ws-metal" d="M0 0L.07 -.6H-.07Z" />
          <path className="ws-boot" d="M-.2 -.55H.2V-1.4L.1 -1.5H-.1L-.2 -1.4Z" fill={lead.color} />
        </>
      )}
    </g>
  );
}
