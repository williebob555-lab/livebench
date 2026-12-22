import { powerSupply } from '@livebench/catalog';
import { socketOn } from '../shared/layout.ts';
import { BindingPost } from '../shared/sockets.tsx';

/** The front panel is 95 by 168 mm. */
export const KORAD_SIZE = { width: 950, height: 1680 };

const at = (terminal: string) => socketOn(powerSupply, KORAD_SIZE, terminal);

function Usb({ x }: { x: number }) {
  return (
    <g transform={`translate(${x} 1268)`}>
      <rect x="-80" y="-36" width="160" height="72" rx="6" fill="#c4c6ca" />
      <rect x="-70" y="-27" width="140" height="54" rx="3" fill="#2a0d05" />
      <rect x="-64" y="-2" width="128" height="24" rx="2" fill="#f26a1b" />
      <path d="M-46 -20V-6M-16 -20V-6M16 -20V-6M46 -20V-6" stroke="#d9a441" strokeWidth="10" />
      <text y="-54" fontSize="27">
        USB MAX 24W
      </text>
    </g>
  );
}

/** The front of a U202, in tenths of a millimetre. */
export const koradArt = (
  <>
    <defs>
      <linearGradient id="korad-case" x2="1">
        <stop offset="0" stopColor="#54565a" />
        <stop offset="0.5" stopColor="#4a4c50" />
        <stop offset="1" stopColor="#3d3f42" />
      </linearGradient>
      <linearGradient id="korad-glass" x2="1" y2="1">
        <stop offset="0" stopColor="#1b1c1e" />
        <stop offset="0.35" stopColor="#060607" />
        <stop offset="1" stopColor="#020202" />
      </linearGradient>
    </defs>
    <rect className="case" width="950" height="1680" rx="14" fill="#1d1e20" />

    <g fill="url(#korad-case)" className="blocks">
      <rect x="6" y="6" width="668" height="1112" rx="10" />
      <rect x="682" y="6" width="262" height="902" rx="10" />
      <rect x="682" y="934" width="262" height="402" rx="10" />
      <rect x="6" y="1138" width="668" height="212" rx="10" />
      <rect x="6" y="1366" width="938" height="308" rx="10" />
    </g>
    <rect x="24" y="24" width="632" height="1076" rx="8" fill="url(#korad-glass)" />

    <text x="38" y="92" className="brand">
      KORAD
    </text>
    <g className="start" fontSize="25">
      <text x="290" y="72">
        U202
      </text>
      <text x="380" y="72" textLength="262">
        DIGITAL CONTROL DC
      </text>
      <text x="290" y="101" textLength="352">
        POWER SUPPLY 0-30V, 0-5A
      </text>
    </g>

    <g fontSize="34">
      <text x="822" y="66">
        VOLTAGE
      </text>
      <text x="822" y="102">
        COARSE
      </text>
      <text x="822" y="354">
        VOLTAGE
      </text>
      <text x="822" y="388">
        FINE
      </text>
      <text x="822" y="672">
        CURRENT
      </text>
      <text x="822" y="988">
        OCP
      </text>
      <text x="822" y="1166">
        ON/OFF
      </text>
      <text x="183" y="1445">
        POWER
      </text>
      <text x="522" y="1445">
        + OUTPUT −
      </text>
      <text x="815" y="1428">
        GND
      </text>
    </g>
    <g fill="#26272a">
      <circle cx="822" cy="211" r="92" />
      <circle cx="822" cy="497" r="92" />
      <circle cx="822" cy="780" r="92" />
    </g>
    <Usb x={178} />
    <Usb x={492} />

    <rect x="120" y="1472" width="126" height="184" rx="8" fill="#0c0c0d" />
    <BindingPost at={at('plus')} color="#d3202c" radius={74} />
    <BindingPost at={at('minus')} color="#101113" radius={74} />
    <BindingPost at={at('earth')} color="#16b96b" radius={74} />
    <path className="line" d="M893 1552H916V1580M902 1580H930M907 1588H925M912 1596H920" />
  </>
);
