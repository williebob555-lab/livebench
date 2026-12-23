import {
  type Corner,
  type Pin,
  type PinContribution,
  pinnedPart,
  useBench,
} from '@livebench/module';
import { IconButton, useObservable } from '@livebench/ui';
import { SlidersHorizontal, X } from 'lucide-react';
import {
  type CSSProperties,
  type KeyboardEvent,
  type PointerEvent,
  type ReactNode,
  useRef,
  useState,
} from 'react';
import { useDocument } from '../panels/hooks.ts';
import { hasPanel, PinnedTool, type Tool, useTool } from './pinned-tool.tsx';
import { cornerAt, neighbour, placeIn } from './places.ts';

const WIDTH = { least: 130, other: 260 };
/** A display is this large at first, in square pixels, whatever its shape. */
const DISPLAY_AREA = 50_000;

interface Lifted {
  id: string;
  /** From where the card was picked up. */
  by: { x: number; y: number };
  size: { width: number; height: number };
  from: { x: number; y: number };
  corner: Corner;
  before: string | null;
}

/**
 * Cards that stay in view while the bench moves and zooms: displays of instruments, and whatever
 * modules offer. They are stacked in the corners, so they never cover each other.
 */
export function PinArea({ legend }: { legend: ReactNode }) {
  const { pins, pinnable } = useBench();
  const list = useObservable(pins.list);
  const document = useDocument();
  const area = useRef<HTMLDivElement>(null);
  const [lifted, setLifted] = useState<Lifted | null>(null);
  const shown = document
    ? list.filter(({ id }) => {
        const part = pinnedPart(id);
        return part === null ? pinnable[id] !== undefined : document.parts[part] !== undefined;
      })
    : [];

  const lift = (event: PointerEvent<HTMLElement>, pin: Pin) => {
    const card = event.currentTarget.closest<HTMLElement>('.ws-pin');
    const frame = area.current;
    if (event.button !== 0 || !card || !frame) return;
    if ((event.target as Element).closest('button')) return;
    event.preventDefault();
    const grip = event.currentTarget;
    grip.setPointerCapture(event.pointerId);
    const start = { x: event.clientX, y: event.clientY };
    const its = card.getBoundingClientRect();
    const around = frame.getBoundingClientRect();
    const others = [...frame.querySelectorAll<HTMLElement>('.ws-pin[data-pin]')].flatMap((other) =>
      other === card || other.offsetHeight === 0
        ? []
        : [{ id: other.dataset.pin ?? '', box: other.getBoundingClientRect() }],
    );
    const cornerOf = new Map(shown.map(({ id, corner }) => [id, corner]));
    let latest: Lifted | null = null;
    const move = (to: globalThis.PointerEvent) => {
      const by = { x: to.clientX - start.x, y: to.clientY - start.y };
      if (!latest && Math.hypot(by.x, by.y) < 4) return;
      const middle = { x: its.x + its.width / 2 + by.x, y: its.y + its.height / 2 + by.y };
      const corner = cornerAt(middle, around);
      latest = {
        id: pin.id,
        by,
        size: { width: its.width, height: its.height },
        from: { x: its.x - around.x, y: its.y - around.y },
        corner,
        before: placeIn(
          corner,
          middle.y,
          others.filter(({ id }) => cornerOf.get(id) === corner),
        ),
      };
      setLifted(latest);
    };
    const stop = (end: Event) => {
      grip.removeEventListener('pointermove', move);
      grip.removeEventListener('pointerup', stop);
      grip.removeEventListener('pointercancel', stop);
      setLifted(null);
      if (latest && end.type === 'pointerup') pins.move(pin.id, latest.corner, latest.before);
    };
    grip.addEventListener('pointermove', move);
    grip.addEventListener('pointerup', stop);
    grip.addEventListener('pointercancel', stop);
  };

  const gap = lifted && <div key="gap" className="ws-pin-gap" style={{ ...lifted.size }} />;
  const stack = (corner: Corner) => {
    const cards: ReactNode[] = shown
      // A card in the hand stays part of its own corner, or it would lose the pointer.
      .filter((pin) => pin.corner === corner)
      .flatMap((pin) => {
        const card = (
          <Card
            key={pin.id}
            pin={pin}
            offered={pinnable[pin.id]}
            onLift={lift}
            lifted={pin.id === lifted?.id ? lifted : null}
          />
        );
        const isBefore = lifted?.corner === corner && lifted.before === pin.id;
        return isBefore ? [gap, card] : [card];
      });
    if (lifted?.corner === corner && lifted.before === null) cards.push(gap);
    return cards;
  };
  // Both corners of a side share one column, so that they make room for each other.
  const side = (name: 'left' | 'right') => (
    <div className="ws-pins" data-side={name}>
      {name === 'right' && legend}
      {stack(`top-${name}`)}
      <span className="ws-pins-middle" />
      {stack(`bottom-${name}`).reverse()}
    </div>
  );
  return (
    <div ref={area} className="ws-pin-area">
      {side('left')}
      {side('right')}
    </div>
  );
}

function widthOf(tool: Tool): number {
  const aspect = hasPanel(tool)
    ? (tool.display.width * tool.face.aspect) / tool.display.height
    : tool.picture.canvas.width / tool.picture.canvas.height;
  return Math.round(Math.sqrt(DISPLAY_AREA * aspect));
}

interface CardProps {
  pin: Pin;
  /** What a module offers under this id. Otherwise the pin shows an instrument. */
  offered: PinContribution | undefined;
  lifted: Lifted | null;
  onLift(event: PointerEvent<HTMLElement>, pin: Pin): void;
}

function Card({ pin, offered, lifted, onLift }: CardProps) {
  const { pins } = useBench();
  const tool = useTool(pin.id);
  const title = offered?.title ?? tool?.part.name ?? '';
  const width = pin.width ?? (tool ? widthOf(tool) : WIDTH.other);
  if (!offered && !tool) return null;
  const Component = offered?.component;

  const onKeyDown = (event: KeyboardEvent) => {
    if (event.target !== event.currentTarget) return;
    const corner = neighbour(pin.corner, event.key);
    if (!corner) return;
    event.preventDefault();
    pins.move(pin.id, corner);
  };
  const style = {
    '--pin-width': `${width}px`,
    ...(lifted && {
      left: lifted.from.x,
      top: lifted.from.y,
      width: lifted.size.width,
      translate: `${lifted.by.x}px ${lifted.by.y}px`,
    }),
  } as CSSProperties;
  return (
    <section
      className="ws-pin"
      style={style}
      data-pin={pin.id}
      data-corner={pin.corner}
      data-lifted={lifted ? '' : undefined}
      aria-label={`${title}, pinned`}
    >
      {/* biome-ignore lint/a11y/useSemanticElements: a button cannot hold the other buttons */}
      <header
        className="ws-pin-grip"
        role="button"
        tabIndex={0}
        aria-label={`Move ${title}. Arrow keys change the corner.`}
        onPointerDown={(event) => onLift(event, pin)}
        onKeyDown={onKeyDown}
      >
        <span>{title}</span>
        {tool && hasPanel(tool) && (
          <IconButton
            title={pin.whole ? 'Only the display' : 'With its controls'}
            aria-pressed={pin.whole === true}
            onClick={() => {
              const share = tool.display.width;
              const next = pin.whole ? width * share : width / share;
              pins.change(pin.id, { whole: !pin.whole, width: Math.round(next) });
            }}
          >
            <SlidersHorizontal />
          </IconButton>
        )}
        <IconButton title="Unpin" onClick={() => pins.close(pin.id)}>
          <X />
        </IconButton>
      </header>
      <div className="ws-pin-body">
        {Component ? <Component /> : tool && <PinnedTool tool={tool} whole={pin.whole === true} />}
      </div>
      <Resize pin={pin} width={width} />
    </section>
  );
}

/** The corner that points to the middle of the bench. */
function Resize({ pin, width }: { pin: Pin; width: number }) {
  const { pins } = useBench();
  const start = useRef<{ x: number; width: number; most: number } | null>(null);
  const isLeft = pin.corner.endsWith('left');
  return (
    <span
      className="ws-pin-resize"
      title="Drag to resize"
      onPointerDown={(event) => {
        if (event.button !== 0) return;
        event.preventDefault();
        event.currentTarget.setPointerCapture(event.pointerId);
        const card = event.currentTarget.parentElement;
        const area = event.currentTarget.closest('.ws-pin-area');
        start.current = {
          x: event.clientX,
          width: card?.offsetWidth ?? width,
          most: (area?.clientWidth ?? 1000) * 0.7,
        };
      }}
      onPointerMove={(event) => {
        const from = start.current;
        if (!from) return;
        const by = (event.clientX - from.x) * (isLeft ? 1 : -1);
        const next = Math.min(from.most, Math.max(WIDTH.least, from.width + by));
        pins.change(pin.id, { width: Math.round(next) });
      }}
      onPointerUp={() => {
        start.current = null;
      }}
      onPointerCancel={() => {
        start.current = null;
      }}
    />
  );
}
