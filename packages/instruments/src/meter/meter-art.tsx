import { multimeter } from '@livebench/catalog';
import { socketOn } from '../shared/layout.ts';

/** A handheld meter of 76 by 150 mm. */
export const METER_SIZE = { width: 760, height: 1500 };

const at = (terminal: string) => socketOn(multimeter, METER_SIZE, terminal);

/** A socket for a shrouded plug, with its name above. */
export function Jack({ x, y, color, label }: JackProps) {
  return (
    <g transform={`translate(${x} ${y})`}>
      <text y="-82" fontSize="38">
        {label}
      </text>
      <circle r="58" fill={color} />
      <circle r="58" fill="none" stroke="#000" strokeWidth="3" opacity="0.4" />
      <circle r="42" fill="#121314" />
      <circle r="24" fill="#c9a24a" />
      <circle r="17" fill="#060606" />
      <path
        d="M-44 -34A56 56 0 0 1 30 -46"
        fill="none"
        stroke="#fff"
        strokeWidth="5"
        opacity="0.3"
      />
    </g>
  );
}

interface JackProps {
  x: number;
  y: number;
  color: string;
  label: string;
}

export const benchMeterArt = (
  <>
    <defs>
      <linearGradient id="meter-holster" x2="1">
        <stop offset="0" stopColor="#c8501a" />
        <stop offset="0.12" stopColor="#ee7430" />
        <stop offset="0.88" stopColor="#e2672a" />
        <stop offset="1" stopColor="#a63e10" />
      </linearGradient>
      <linearGradient id="meter-body" x2="0" y2="1">
        <stop offset="0" stopColor="#45474c" />
        <stop offset="1" stopColor="#2b2c30" />
      </linearGradient>
    </defs>
    <path
      className="case"
      fill="url(#meter-holster)"
      d="M90 0H670Q760 0 760 90L738 700L760 1410Q760 1500 670 1500H90Q0 1500 0 1410L22 700L0 90Q0 0 90 0Z"
    />
    <path
      d="M12 250H40M10 290H40M720 250H748M720 290H750M12 1180H40M10 1220H40M720 1180H748M720 1220H750"
      stroke="#8c330c"
      strokeWidth="12"
      strokeLinecap="round"
    />
    <path
      fill="url(#meter-body)"
      d="M110 40H650Q712 40 712 102L694 700L712 1398Q712 1460 650 1460H110Q48 1460 48 1398L66 700L48 102Q48 40 110 40Z"
    />
    <rect x="80" y="84" width="600" height="372" rx="26" fill="#141517" />
    <text x="380" y="446" fontSize="30" className="model">
      TRUE RMS MULTIMETER
    </text>
    <circle cx="380" cy="830" r="212" fill="#1b1c1f" />
    <path className="line" d="M110 1118H650" opacity="0.4" />
    <Jack {...at('amps')} color="#d3202c" label="A" />
    <Jack {...at('common')} color="#26272a" label="COM" />
    <Jack {...at('volts')} color="#d3202c" label="VΩ" />
  </>
);
