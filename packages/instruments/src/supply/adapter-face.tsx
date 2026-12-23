import { powerSupply } from '@livebench/catalog';
import { formatQuantity, Tooltip } from '@livebench/ui';
import { centredAt, Face } from '../shared/face.tsx';
import { socketOn } from '../shared/layout.ts';
import type { Instrument } from '../shared/use-instrument.ts';
import { explain } from './reading.ts';
import { useSupply } from './use-supply.ts';

const SIZE = { width: 560, height: 760 };
const at = (terminal: string) => socketOn(powerSupply, SIZE, terminal, 'adapter');

/** Where a wire leaves the case, with the ribbed sleeve that keeps it from breaking. */
function Sleeve({ x, y, color }: { x: number; y: number; color: string }) {
  return (
    <g transform={`translate(${x} ${y - 34})`}>
      <path d="M-22 -26H22L15 34H-15Z" fill={color} />
      <path d="M-20 -10H20M-18 6H18M-16 22H16" stroke="#000" strokeWidth="4" opacity="0.4" />
      <path d="M-17 -24L-11 32" stroke="#fff" strokeWidth="4" opacity="0.3" />
    </g>
  );
}

const art = (
  <>
    <defs>
      <linearGradient id="adapter-case" x2="1" y2="1">
        <stop offset="0" stopColor="#46484d" />
        <stop offset="0.35" stopColor="#2b2c30" />
        <stop offset="1" stopColor="#17181a" />
      </linearGradient>
      <linearGradient id="adapter-pin" x2="1">
        <stop offset="0" stopColor="#f4f5f7" />
        <stop offset="0.5" stopColor="#b4b7bc" />
        <stop offset="1" stopColor="#74777d" />
      </linearGradient>
    </defs>
    {/* Mains pins, pointing away from the bench */}
    <rect x="186" y="0" width="34" height="86" rx="7" fill="url(#adapter-pin)" />
    <rect x="340" y="0" width="34" height="86" rx="7" fill="url(#adapter-pin)" />
    <circle cx="203" cy="22" r="7" fill="#33353a" />
    <circle cx="357" cy="22" r="7" fill="#33353a" />
    <Sleeve {...at('plus')} color="#a81c26" />
    <Sleeve {...at('minus')} color="#111214" />
    <path
      className="case"
      fill="url(#adapter-case)"
      d="M96 66H464Q530 66 530 132V620Q530 690 460 690H100Q30 690 30 620V132Q30 66 96 66Z"
    />
    <path
      d="M36 600V136Q36 72 100 72H440"
      fill="none"
      stroke="#8a8d93"
      strokeWidth="4"
      strokeLinecap="round"
      opacity="0.7"
    />
    <path
      d="M58 560H502M58 580H502M58 600H502M58 620H502M58 640H502"
      stroke="#0c0c0d"
      strokeWidth="6"
      strokeLinecap="round"
    />
    {/* Rating label */}
    <rect x="76" y="118" width="408" height="262" rx="10" fill="#d9dadc" />
    <g className="label">
      <text x="280" y="164" fontSize="32">
        AC/DC ADAPTER
      </text>
      <text x="280" y="250" fontSize="78">
        9 V⎓
      </text>
      <text x="280" y="298" fontSize="34">
        500 mA MAX
      </text>
      <text x="280" y="336" fontSize="18">
        INPUT 100–240 V~ 50/60 Hz
      </text>
      <text x="280" y="362" fontSize="18">
        FOR INDOOR USE
      </text>
    </g>
  </>
);

/** A wall adapter with one voltage and a switch. */
export function Adapter({ instrument: { part, set } }: { instrument: Instrument }) {
  const { settings, reading } = useSupply(part);
  const { power } = settings;
  // Under a heavy load the lamp gives away that the voltage sags.
  const glow = power ? Math.min(1, Math.max(0.12, reading.volts / settings.voltage)) : 0;
  const state = power
    ? `Giving ${formatQuantity(reading.volts, 'V')} and ${formatQuantity(reading.amps, 'A')}`
    : 'Switched off';
  return (
    <Face label="9 volt wall adapter" className="lb-adapter" {...SIZE} art={art}>
      <Tooltip title={state} description={power ? explain(settings, reading) : ''} side="right">
        <div className="lb-lamp" style={{ ...centredAt(150, 470, 34), '--glow': glow } as object} />
      </Tooltip>
      <Tooltip title="Power" description="Switches the adapter on or off.">
        <button
          type="button"
          className="lb-rocker"
          aria-label="Power"
          aria-pressed={power}
          style={centredAt(350, 470, 210, 108)}
          onClick={() => set('Switch supply', { power: !power })}
        >
          <i>I</i>
          <i>O</i>
        </button>
      </Tooltip>
    </Face>
  );
}
