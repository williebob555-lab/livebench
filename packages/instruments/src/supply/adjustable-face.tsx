import { powerSupply } from '@livebench/catalog';
import { formatQuantity, Tooltip } from '@livebench/ui';
import { centredAt, Face, FaceKey } from '../shared/face.tsx';
import { Knob } from '../shared/knob.tsx';
import { displayOn, socketOn } from '../shared/layout.ts';
import { BindingPost } from '../shared/sockets.tsx';
import type { Instrument } from '../shared/use-instrument.ts';
import { explain } from './reading.ts';
import { turnCurrentLimit, turnVoltage, useSupply } from './use-supply.ts';

const SIZE = { width: 1000, height: 1120 };
/** Both needle instruments with their frames. */
export const ADJUSTABLE_DISPLAY = displayOn(SIZE, [500, 230, 920, 340]);
const at = (terminal: string) => socketOn(powerSupply, SIZE, terminal, 'adjustable');

/** Knobs turn from here to there, in degrees from the top. */
const TURN = 140;
const DIAL = { x: 265, y: 600, radius: 118 };
const LIMIT = { x: 735, y: 600, radius: 118 };
/** Needles swing this far to each side. */
const SWING = 42;

const polar = (x: number, y: number, radius: number, degrees: number) => {
  const radians = ((degrees - 90) * Math.PI) / 180;
  return [x + radius * Math.cos(radians), y + radius * Math.sin(radians)] as const;
};
const mark = (x: number, y: number, from: number, to: number, degrees: number) =>
  `M${polar(x, y, from, degrees).join(' ')}L${polar(x, y, to, degrees).join(' ')}`;

/** Marks and numbers around a knob that turns evenly from `min` to `max`. */
function KnobScale({ x, y, radius, min, max, numbers }: ScaleProps) {
  const angle = (value: number) => -TURN + (2 * TURN * (value - min)) / (max - min);
  return (
    <g fontSize="24">
      <path
        className="line"
        d={numbers.map((value) => mark(x, y, radius - 6, radius + 10, angle(value))).join('')}
      />
      {numbers.map((value) => {
        const [tx, ty] = polar(x, y, radius + 34, angle(value));
        return (
          <text key={value} x={tx} y={ty + 8}>
            {value}
          </text>
        );
      })}
    </g>
  );
}

interface ScaleProps {
  x: number;
  y: number;
  radius: number;
  min: number;
  max: number;
  numbers: number[];
}

/** A moving-coil meter: the card, its scale and the glass. The needle is separate. */
function MeterCard({ x, unit, numbers }: { x: number; unit: string; numbers: string[] }) {
  const angle = (i: number, count: number) => -SWING + (2 * SWING * i) / count;
  const small = (numbers.length - 1) * 5;
  const pivot = 372;
  return (
    <g className="meter-card">
      <rect x={x - 215} y="68" width="430" height="322" rx="16" fill="#0d0e10" />
      <rect x={x - 200} y="82" width="400" height="240" rx="6" fill="#f6f1df" />
      <path
        className="ink"
        d={Array.from({ length: small + 1 }, (_, i) =>
          mark(x, pivot, 214, i % 5 === 0 ? 240 : 228, angle(i, small)),
        ).join('')}
      />
      <path
        className="ink"
        d={`M${polar(x, pivot, 214, -SWING).join(' ')}A214 214 0 0 1 ${polar(x, pivot, 214, SWING).join(' ')}`}
      />
      {numbers.map((label, i) => {
        const [tx, ty] = polar(x, pivot, 258, angle(i, numbers.length - 1));
        return (
          <text key={label} x={tx} y={ty + 8} fontSize="23">
            {label}
          </text>
        );
      })}
      <text x={x} y="262" fontSize="44">
        {unit}
      </text>
    </g>
  );
}

const art = (
  <>
    <defs>
      <linearGradient id="adjustable-case" x2="1" y2="1">
        <stop offset="0" stopColor="#5b7fa6" />
        <stop offset="0.45" stopColor="#3f6187" />
        <stop offset="1" stopColor="#294462" />
      </linearGradient>
      <linearGradient id="adjustable-plate" x2="1" y2="1">
        <stop offset="0" stopColor="#dfe2e6" />
        <stop offset="0.5" stopColor="#c3c7cd" />
        <stop offset="1" stopColor="#a5aab2" />
      </linearGradient>
    </defs>
    <rect className="case" width="1000" height="1120" rx="34" fill="url(#adjustable-case)" />
    <rect x="28" y="28" width="944" height="1064" rx="14" fill="url(#adjustable-plate)" />
    <path d="M32 1080V42Q32 32 42 32H960" fill="none" stroke="#fff" strokeWidth="4" />
    <MeterCard x={265} unit="V" numbers={['0', '5', '10', '15']} />
    <MeterCard x={735} unit="A" numbers={['0', '0.25', '0.5', '0.75', '1']} />
    <KnobScale {...DIAL} min={0} max={15} numbers={[0, 3, 6, 9, 12, 15]} />
    <KnobScale {...LIMIT} min={0.05} max={1} numbers={[0.05, 0.2, 0.4, 0.6, 0.8, 1]} />
    <g fontSize="30">
      <text x="265" y="776">
        VOLTAGE
      </text>
      <text x="735" y="776">
        CURRENT LIMIT
      </text>
      <text x="150" y="838">
        POWER
      </text>
      <text x="350" y="838">
        OUTPUT
      </text>
      <text x="500" y="626" fontSize="22">
        LIMITING
      </text>
    </g>
    <text x="590" y="858" fontSize="54">
      −
    </text>
    <text x="830" y="858" fontSize="54">
      +
    </text>
    <text x="500" y="1072" fontSize="22">
      DC POWER SUPPLY 0–15 V 1 A
    </text>
    <BindingPost at={at('minus')} color="#101113" radius={70} />
    <BindingPost at={at('plus')} color="#d3202c" radius={70} />
  </>
);

/** A small supply with two needles and two knobs. */
export function AdjustableSupply({ instrument }: { instrument: Instrument }) {
  const { part, set } = instrument;
  const { settings, limits, reading } = useSupply(part);
  const { power, on, voltage, currentLimit } = settings;
  const share = (value: number, min: number, max: number) => (value - min) / (max - min);
  const pointer = (part: number) => -TURN + 2 * TURN * part;
  return (
    <Face label="Adjustable power supply" className="lb-adjustable" {...SIZE} art={art}>
      <Tooltip title="Output" description={explain(settings, reading)} side="right">
        <div className="lb-needles" style={centredAt(500, 230, 940, 326)}>
          <Needle x={265} share={reading.volts / limits.maxVoltage} />
          <Needle x={735} share={reading.amps / limits.maxCurrent} />
        </div>
      </Tooltip>
      <Knob
        at={[DIAL.x, DIAL.y, 190]}
        label="Voltage"
        description="Sets the output voltage. 0.5 V per click, or 0.1 V with Shift."
        value={formatQuantity(voltage, 'V', 3)}
        pointsTo={pointer(share(voltage, limits.minVoltage, limits.maxVoltage))}
        onTurn={(steps, fine) => turnVoltage(instrument, steps * (fine ? 0.1 : 0.5))}
      />
      <Knob
        at={[LIMIT.x, LIMIT.y, 190]}
        label="Current limit"
        description="The most the supply lets through. 50 mA per click."
        value={formatQuantity(currentLimit, 'A', 3)}
        pointsTo={pointer(share(currentLimit, limits.minCurrentLimit, limits.maxCurrent))}
        onTurn={(steps) => turnCurrentLimit(instrument, steps * limits.currentStep)}
      />
      <Tooltip
        title={reading.state === 'cc' ? 'Limiting the current' : 'Not limiting'}
        description="Lights while the circuit wants more than the current limit, and the voltage drops."
      >
        <div
          className="lb-lamp"
          data-color="red"
          style={{ ...centredAt(500, 584, 32), '--glow': reading.state === 'cc' ? 1 : 0 } as object}
        />
      </Tooltip>
      <Tooltip title="Power" description="The main switch. Your settings are kept.">
        <button
          type="button"
          className="lb-rocker"
          data-upright=""
          aria-label="Power"
          aria-pressed={power}
          style={centredAt(150, 945, 96, 164)}
          onClick={() => set('Switch supply', { power: !power })}
        >
          <i>I</i>
          <i>O</i>
        </button>
      </Tooltip>
      <FaceKey
        at={[350, 945, 104, 104]}
        look="round"
        name="Output"
        help="Connects the output terminals. Set voltage and current limit first."
        lamp={power && on ? '#53e07a' : null}
        pressed={on}
        onPress={() => power && set('Switch output', { on: !on })}
      />
    </Face>
  );
}

function Needle({ x, share }: { x: number; share: number }) {
  // It rests against a pin just below zero and just above full scale.
  const angle = -SWING + 2 * SWING * Math.min(1.05, Math.max(-0.05, share));
  return (
    <svg viewBox="-200 -290 400 240" aria-hidden="true" style={centredAt(x - 30, 135, 400, 240)}>
      <g style={{ rotate: `${angle}deg` }}>
        <path className="shade" d="M4 0L6 -226" />
        <path className="needle" d="M0 0V-230" />
      </g>
    </svg>
  );
}
