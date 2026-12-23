import type { DataSheet, Drawing, Pin, UprightBody } from '../types.ts';
import { SvgSymbols } from './text.tsx';

interface Props {
  sheet: DataSheet;
  /** Number of the pin that is pointed at. */
  active: number | null;
  onPoint(pin: number | null): void;
}

/** The package with its pins, drawn to scale in millimetres. */
export function PackageDrawing({ sheet, active, onPoint }: Props) {
  const { drawing, pins } = sheet;
  const id = sheet.marking ?? sheet.id;
  if (!drawing) return null;
  const pin = (number: number) => ({
    'data-active': active === number ? '' : undefined,
    onPointerEnter: () => onPoint(number),
    onPointerLeave: () => onPoint(null),
  });
  const shared = { id, pins, pin };
  return (
    <figure className="ds-drawing">
      {drawing.kind === 'DIP' ? (
        <DualInLine {...shared} />
      ) : drawing.kind === 'axial' ? (
        <Axial {...shared} drawing={drawing} />
      ) : drawing.kind === 'upright' ? (
        <Upright {...shared} drawing={drawing} />
      ) : (
        <ThreeLegs {...shared} kind={drawing.kind} />
      )}
    </figure>
  );
}

interface Shared {
  id: string;
  pins: Pin[];
  pin(number: number): object;
}

const OUTLINES = {
  'TO-92': { width: 4.6, height: 4.6, pitch: 1.27, tab: 0, hole: 0 },
  'TO-126': { width: 7.8, height: 10.8, pitch: 2.29, tab: 0, hole: 3.1 },
  'TO-220': { width: 10.2, height: 8.8, pitch: 2.54, tab: 6.4, hole: 3.7 },
};

/** From the front, legs down, and from below for the round one. */
function ThreeLegs({
  id,
  pins,
  pin,
  kind,
}: Shared & { kind: Extract<Drawing, { kind: 'TO-92' | 'TO-126' | 'TO-220' }>['kind'] }) {
  const { width, height, tab, hole } = OUTLINES[kind];
  // The five legs of a Pentawatt stand closer.
  const pitch = pins.length === 5 ? 1.7 : OUTLINES[kind].pitch;
  const reach = 9;
  const legs = kind === 'TO-92' ? 0.45 : 0.8;
  const spread = pins.length === 5 ? 5.4 : Math.max(pitch, 7.4);
  const middle = (pins.length + 1) / 2;
  const top = -height - tab;
  return (
    <svg
      viewBox={`-15 ${top - 1} 30 ${height + tab + reach + 7.5}`}
      role="img"
      aria-label={`${kind} package from the front`}
    >
      {tab > 0 && (
        <path
          className="ds-metal"
          fillRule="evenodd"
          d={`M${-width / 2} ${top}h${width}v${tab}h${-width}Z M${-hole / 2} ${top + 2.8}a${hole / 2} ${hole / 2} 0 1 0 ${hole} 0a${hole / 2} ${hole / 2} 0 1 0 ${-hole} 0Z`}
        />
      )}
      {pins.map(({ number, name }) => {
        const x = (number - middle) * pitch;
        const label = (number - middle) * spread;
        return (
          <g key={number} className="ds-pin" {...pin(number)}>
            <rect className="ds-hit" x={x - pitch / 2} y={0} width={pitch} height={reach} />
            <rect className="ds-metal" x={x - legs / 2} y={-0.1} width={legs} height={reach} />
            <path className="ds-leader" d={`M${x} ${reach + 0.3}L${label} ${reach + 1.6}`} />
            <circle className="ds-dot" cx={label} cy={reach + 2.8} r={1.15} />
            <text className="ds-number" x={label} y={reach + 2.8}>
              {number}
            </text>
            <text className="ds-name" x={label} y={reach + 5}>
              <SvgSymbols text={name} />
            </text>
          </g>
        );
      })}
      <rect
        className="ds-plastic"
        x={-width / 2}
        y={-height}
        width={width}
        height={height}
        rx={0.3}
      />
      {kind === 'TO-126' && (
        <circle className="ds-through" cx={0} cy={-height + 3.8} r={hole / 2} />
      )}
      <text
        className="ds-marking"
        x={0}
        y={kind === 'TO-126' ? -2.4 : -height / 2}
        style={{ fontSize: Math.min(1.7, (width - 0.6) / (id.length * 0.62)) }}
      >
        {id}
      </text>
    </svg>
  );
}

/** From above, with the notch at the top. Pins count down the left and up the right. */
function DualInLine({ id, pins, pin }: Shared) {
  const side = pins.length / 2;
  const pitch = 2.54;
  const width = 6.4;
  const height = side * pitch + 0.2;
  return (
    <svg
      viewBox={`-15 -1 30 ${height + 2}`}
      role="img"
      aria-label="Chip from above, with pin 1 at the upper left"
    >
      {pins.map(({ number, name }) => {
        const left = number <= side;
        const row = left ? number - 1 : 2 * side - number;
        const y = pitch * (row + 0.5) + 0.1;
        const out = left ? -1 : 1;
        return (
          <g key={number} className="ds-pin" {...pin(number)}>
            <rect
              className="ds-hit"
              x={left ? -14 : 0}
              y={y - pitch / 2}
              width={14}
              height={pitch}
            />
            <rect
              className="ds-metal"
              x={left ? -width / 2 - 1.2 : width / 2}
              y={y - 0.7}
              width={1.2}
              height={1.4}
            />
            <circle className="ds-dot" cx={out * (width / 2 + 2.7)} cy={y} r={1.05} />
            <text className="ds-number" x={out * (width / 2 + 2.7)} y={y}>
              {number}
            </text>
            <text
              className="ds-name"
              x={out * (width / 2 + 4.3)}
              y={y}
              style={{ textAnchor: left ? 'end' : 'start' }}
            >
              <SvgSymbols text={name} />
            </text>
          </g>
        );
      })}
      <path
        className="ds-plastic"
        d={`M${-width / 2} 0H-0.9A0.9 0.9 0 0 0 0.9 0H${width / 2}V${height}H${-width / 2}Z`}
      />
      <circle className="ds-dimple" cx={-width / 2 + 1.1} cy={1.3} r={0.45} />
      <text
        className="ds-marking"
        x={0}
        y={0}
        transform={`translate(0.4 ${height / 2 + 0.4}) rotate(-90)`}
        style={{ fontSize: Math.min(1.9, (height - 2.6) / (id.length * 0.62)) }}
      >
        {id}
      </text>
    </svg>
  );
}

function Axial({
  id,
  pins,
  pin,
  drawing,
}: Shared & { drawing: Extract<Drawing, { kind: 'axial' }> }) {
  // Small glass bodies are shown larger, or they would be a dot.
  const zoom = Math.min(3, 11 / drawing.length);
  const length = drawing.length * zoom;
  const across = drawing.diameter * zoom;
  const lead = drawing.lead * zoom;
  return (
    <svg
      viewBox={`-15 ${-across / 2 - 1.5} 30 ${across + 7.5}`}
      role="img"
      aria-label={
        drawing.hasBand === false
          ? 'Body from the side'
          : 'Body from the side, with the band at the cathode'
      }
    >
      {pins.map(({ number, name }) => {
        const out = number === 1 ? -1 : 1;
        const x = out * 11.5;
        return (
          <g key={number} className="ds-pin" {...pin(number)}>
            <rect
              className="ds-hit"
              x={out < 0 ? -15 : length / 2}
              y={-2}
              width={15 - length / 2}
              height={9}
            />
            <rect
              className="ds-metal"
              x={out < 0 ? -14.5 : length / 2}
              y={-lead / 2}
              width={14.5 - length / 2}
              height={lead}
            />
            <text className="ds-name" x={x} y={across / 2 + 2.6}>
              <SvgSymbols text={name} />
            </text>
          </g>
        );
      })}
      <rect
        className={`ds-${drawing.body}`}
        x={-length / 2}
        y={-across / 2}
        width={length}
        height={across}
        rx={drawing.body === 'plastic' ? 0.3 : across / 2.6}
      />
      {drawing.hasBand !== false && (
        <>
          <rect
            className={drawing.body === 'glass' ? 'ds-band-dark' : 'ds-band-light'}
            x={length / 2 - length * 0.22}
            y={-across / 2}
            width={length * 0.1}
            height={across}
          />
          <text
            className={drawing.body === 'glass' ? 'ds-marking-dark' : 'ds-marking'}
            x={-length * 0.12}
            y={0}
            style={{ fontSize: Math.min(1.8, (length * 0.62) / (id.length * 0.62)) }}
          >
            {id}
          </text>
        </>
      )}
    </svg>
  );
}

const WIDE_LEG = 0.5;

/** Parts that stand on their legs, from the front. */
function Upright({
  id,
  pins,
  pin,
  drawing,
}: Shared & { drawing: Extract<Drawing, { kind: 'upright' }> }) {
  // Everything is brought to about the same size on paper.
  const zoom = 12 / Math.max(drawing.width, drawing.height);
  const width = drawing.width * zoom;
  const height = drawing.height * zoom;
  const reach = 6;
  const middle = (pins.length + 1) / 2;
  const spread = Math.max(drawing.pitch * zoom, 8);
  const above = { toggle: 7, button: 2.6, slide: 2.6 } as Partial<Record<UprightBody, number>>;
  const top = -height - (above[drawing.body] ?? 0);
  return (
    <svg
      viewBox={`-15 ${top - 1} 30 ${reach - top + 7.5}`}
      role="img"
      aria-label={`${id || 'The part'} from the front, standing on its legs`}
    >
      {pins.map(({ number, name }) => {
        const x = (number - middle) * drawing.pitch * zoom;
        const label = (number - middle) * spread;
        // The long leg of an LED or an electrolytic capacitor is the positive one.
        const isShort = (drawing.body === 'led' || drawing.body === 'can') && number === 1 ? 2 : 0;
        return (
          <g key={number} className="ds-pin" {...pin(number)}>
            <rect className="ds-hit" x={x - 2} y={0} width={4} height={reach} />
            <rect
              className="ds-metal"
              x={x - WIDE_LEG / 2}
              y={-0.4}
              width={WIDE_LEG}
              height={reach + 0.4 - isShort}
            />
            <path className="ds-leader" d={`M${x} ${reach + 0.3}L${label} ${reach + 1.6}`} />
            <circle className="ds-dot" cx={label} cy={reach + 2.8} r={1.15} />
            <text className="ds-number" x={label} y={reach + 2.8}>
              {number}
            </text>
            <text className="ds-name" x={label} y={reach + 5}>
              <SvgSymbols text={name} />
            </text>
          </g>
        );
      })}
      <UprightCase body={drawing.body} width={width} height={height} print={id} />
    </svg>
  );
}

function UprightCase({
  body,
  width,
  height,
  print,
}: {
  body: UprightBody;
  width: number;
  height: number;
  print: string;
}) {
  const left = -width / 2;
  const box = { x: left, y: -height, width, height };
  const text = (className: string, y: number, room: number) => (
    <text
      className={className}
      x={0}
      y={y}
      style={{ fontSize: Math.min(1.9, room / (Math.max(3, print.length) * 0.62)) }}
    >
      {print}
    </text>
  );
  switch (body) {
    case 'can':
      return (
        <>
          <rect className="ds-sleeve" {...box} rx={0.5} />
          <rect className="ds-stripe" x={left} y={-height} width={width * 0.24} height={height} />
          <path
            className="ds-minus"
            d={[0.25, 0.5, 0.75]
              .map((at) => `M${left + width * 0.07} ${-height * at}h${width * 0.1}`)
              .join('')}
          />
          <text className="ds-marking" x={width * 0.12} y={-height / 2} style={{ fontSize: 1.5 }}>
            {print}
          </text>
        </>
      );
    case 'disc':
      return (
        <>
          <rect className="ds-coated" {...box} rx={width * 0.36} />
          {text('ds-marking-dark', -height / 2, width * 0.7)}
        </>
      );
    case 'led':
      return (
        <>
          <path
            className="ds-lens"
            d={`M${left} -1.4V${-height + width / 2}A${width / 2} ${width / 2} 0 0 1 ${width / 2} ${-height + width / 2}V-1.4Z`}
          />
          <rect className="ds-lens" x={left} y={-1.4} width={width + 0.8} height={1.4} />
          {/* The larger plate inside belongs to the cathode. */}
          <path className="ds-metal" d="M-2.2 -1.4V-5.4H-0.4L0.4 -4.4L-1.2 -3V-1.4Z" />
          <path className="ds-metal" d="M2.2 -1.4V-5.4H1.1V-1.4Z" />
        </>
      );
    case 'photoresistor':
      return (
        <>
          <ellipse className="ds-ceramic" cx={0} cy={-height / 2} rx={width / 2} ry={height / 2} />
          <path
            className="ds-track"
            d={`M${left * 0.62} ${-height * 0.72}${[0, 1, 2]
              .map(() => `H${width * 0.31}v${height * 0.09}H${left * 0.62}v${height * 0.09}`)
              .join('')}`}
          />
        </>
      );
    case 'crystal':
      return (
        <>
          <rect className="ds-metal" {...box} rx={Math.min(height / 2.2, 1.6)} />
          <rect className="ds-metal" x={left - 0.4} y={-0.6} width={width + 0.8} height={0.6} />
          {text('ds-marking-dark', -height / 2 - 0.2, width * 0.7)}
        </>
      );
    case 'tube':
      return <rect className="ds-metal" {...box} rx={0.9} />;
    case 'trimmer':
      return (
        <>
          <rect className="ds-blue" {...box} rx={0.3} />
          <circle className="ds-ceramic" cx={0} cy={-height * 0.6} r={width * 0.27} />
          <path
            className="ds-slot"
            d={`M${-width * 0.17} ${-height * 0.6}h${width * 0.34}M0 ${-height * 0.6 - width * 0.17}v${width * 0.34}`}
          />
          {text('ds-marking', -1.4, width * 0.4)}
        </>
      );
    case 'potentiometer':
      return (
        <>
          <circle className="ds-metal" cx={0} cy={-height / 2} r={width / 2} />
          <rect className="ds-board" x={left * 0.9} y={-2.4} width={width * 0.9} height={2.4} />
          <circle className="ds-metal" cx={0} cy={-height / 2} r={width * 0.2} />
          <path className="ds-slot" d={`M0 ${-height / 2}V${-height * 0.68}`} />
          <text className="ds-marking" x={0} y={-1.2} style={{ fontSize: 1.4 }}>
            {print}
          </text>
        </>
      );
    case 'button':
      return (
        <>
          <rect
            className="ds-plastic"
            x={-width * 0.28}
            y={-height - 2.6}
            width={width * 0.56}
            height={3}
            rx={0.3}
          />
          <rect className="ds-plastic" {...box} />
          <rect className="ds-metal" x={left} y={-height} width={width} height={0.9} />
        </>
      );
    case 'slide':
      return (
        <>
          <rect
            className="ds-plastic"
            x={left * 0.5}
            y={-height - 2.6}
            width={width * 0.25}
            height={3}
            rx={0.2}
          />
          <rect className="ds-metal" {...box} rx={0.3} />
          <rect className="ds-board" x={left} y={-1.2} width={width} height={1.2} />
        </>
      );
    case 'toggle':
      return (
        <>
          <path
            className="ds-metal"
            d={`M-0.9 ${-height}L-3.6 ${-height - 6}a1.1 1.1 0 0 1 2 -0.9L0.9 ${-height}Z`}
          />
          <rect className="ds-metal" x={-1.9} y={-height - 2.6} width={3.8} height={3} />
          <rect className="ds-blue" {...box} rx={0.4} />
        </>
      );
  }
}
