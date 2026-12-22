import { oscilloscope } from '@livebench/catalog';
import type { ReactNode } from 'react';
import { socketOn } from '../shared/layout.ts';
import { Bnc } from '../shared/sockets.tsx';

/** The front panel is 318 by 150 mm. */
export const HANTEK_SIZE = { width: 1590, height: 750 };
const at = (terminal: string) => socketOn(oscilloscope, HANTEK_SIZE, terminal);
const CALIBRATOR = at('calibrator');

/** A sine as printed beside the scale knobs: `size` is how large the trace will look. */
const sine = (x: number, y: number, size: number) =>
  `M${x - size} ${y}c${size * 0.45} ${-size * 1.7} ${size * 0.75} ${-size * 1.2} ${size} 0s${size * 0.55} ${size * 1.7} ${size} 0`;

const triangle = (x: number, y: number, dx: number, dy: number) =>
  dx === 0
    ? `M${x - 9} ${y + dy * 8}H${x + 9}L${x} ${y - dy * 8}Z`
    : `M${x - dx * 8} ${y - 9}V${y + 9}L${x + dx * 8} ${y}Z`;

/** The finger on a knob that means 'press'. */
function Press({ x, y, label = '0' }: { x: number; y: number; label?: string }) {
  return (
    <g transform={`translate(${x} ${y})`}>
      <path
        className="line"
        d="M-6 7L-10 14H10L6 7ZM-5 7V2Q-5 -1 -2 -1V-15Q0 -18 2 -15V-1Q6 -1 6 3V7M2 -15L9 -19"
      />
      <text y="30" className="small">
        {label}
      </text>
    </g>
  );
}

/** An arrow around a knob, from one angle to another in degrees clockwise from the top. */
function turnArrow(x: number, y: number, radius: number, from: number, to: number): string {
  const at = (angle: number, r: number) => {
    const radians = ((angle - 90) * Math.PI) / 180;
    return `${(x + r * Math.cos(radians)).toFixed(1)} ${(y + r * Math.sin(radians)).toFixed(1)}`;
  };
  const back = to - Math.sign(to - from) * 14;
  return `M${at(from, radius)}A${radius} ${radius} 0 0 ${to > from ? 1 : 0} ${at(to, radius)}M${at(back, radius - 6)}L${at(to, radius)}L${at(back, radius + 6)}`;
}

function Print({ x, y, size = 15, children }: PrintProps) {
  return (
    <text x={x} y={y} fontSize={size}>
      {children}
    </text>
  );
}
interface PrintProps {
  x: number;
  y: number;
  size?: number;
  children: ReactNode;
}

/** The front of a DSO2D15, measured from photographs in fifths of a millimetre. */
export const hantekArt = (
  <>
    <defs>
      <linearGradient id="hantek-case" x2="0" y2="1">
        <stop offset="0" stopColor="#4b4d52" />
        <stop offset="0.04" stopColor="#3e4045" />
        <stop offset="0.9" stopColor="#36383c" />
        <stop offset="1" stopColor="#232427" />
      </linearGradient>
      <linearGradient id="hantek-bezel" x2="0" y2="1">
        <stop offset="0" stopColor="#1f2023" />
        <stop offset="1" stopColor="#4a4c51" />
      </linearGradient>
      <linearGradient id="hantek-badge" x2="1" y2="1">
        <stop offset="0" stopColor="#d9dadd" />
        <stop offset="0.5" stopColor="#b4b6bb" />
        <stop offset="1" stopColor="#c9cbd0" />
      </linearGradient>
    </defs>

    {/* Case, with the raised half that carries the screen. */}
    <rect className="case" width="1590" height="750" rx="26" fill="url(#hantek-case)" />
    <path className="edge" d="M14 726Q16 738 30 738H1560Q1576 738 1577 722" />
    <path className="seam" d="M963 14V736" />
    <path className="seam-light" d="M965 14V736" />
    <path className="relief" d="M8 98H846L866 118V600L846 622H8Z" />
    <path fill="url(#hantek-bezel)" d="M38 112H840L862 134V588L840 610H38L22 594V128Z" />
    <rect x="54" y="133" width="794" height="454" rx="4" fill="#08090a" />

    {/* Name */}
    <rect x="20" y="32" width="183" height="48" rx="2" fill="url(#hantek-badge)" />
    <text x="111" y="70" className="brand">
      Hantek
    </text>
    <text x="218" y="67" className="model">
      DSO2D15
    </text>
    <rect className="inset" x="372" y="38" width="476" height="42" rx="6" />
    <g className="start" fontSize="13">
      <text x="384" y="58">
        DIGITAL STORAGE OSCILLOSCOPE
      </text>
      <text x="384" y="73">
        ARBITRARY/FUNCTION WAVEFORM GENERATOR
      </text>
      <text x="728" y="58">
        150MHz/1GSa/s
      </text>
      <text x="728" y="73">
        25MHz/200MSa/s
      </text>
    </g>

    {/* Function keys: a groove leads from each menu entry to its key. */}
    <path className="groove" d="M866 205H882M866 286H880M866 365H878M866 442H877M866 520H876" />
    <g className="embossed">
      <Print x={911} y={92} size={14}>
        MENU
      </Print>
      <Print x={911} y={107} size={14}>
        ON/OFF
      </Print>
      <Print x={906} y={636} size={15}>
        MODE
      </Print>
    </g>

    {/* Below the screen */}
    <rect className="inset" x="76" y="632" width="126" height="80" rx="10" />
    <path className="seam" d="M188 640V704" />
    <rect className="inset" x="214" y="632" width="594" height="86" rx="10" />
    <path className="line" d="M404 660Q406 655 414 655H424M492 660Q490 655 482 655H472" />
    <Print x={448} y={664} size={13}>
      USB
    </Print>
    <rect x="410" y="674" width="76" height="27" rx="3" fill="#a9acb2" />
    <rect x="415" y="679" width="66" height="17" rx="1" fill="#0b0c0d" />
    <rect x="419" y="681" width="58" height="7" fill="#e8eaee" />
    <g className="start" fontSize="15.5">
      <text x="533" y="674">
        FAST WAVEFORM CAPTURE
      </text>
      <text x="533" y="692">
        WVGA (800x480) TFT LCD
      </text>
    </g>

    {/* Multi-purpose knob and menu keys */}
    <Print x={1034} y={66} size={17}>
      V0
    </Print>
    <Press x={1091} y={58} />
    <Print x={1121} y={136} size={14}>
      MENU
    </Print>
    <path className="line" d={turnArrow(1062, 119, 37, 20, 80)} />
    <g fontSize="14.5">
      <Print x={1051} y={189}>
        DEFAULT SETUP
      </Print>
      <Print x={1166} y={189}>
        HELP
      </Print>
      <Print x={1281} y={189}>
        SAVE TO USB
      </Print>
      <Print x={1393} y={189}>
        DECODE
      </Print>
    </g>

    {/* Vertical */}
    <rect className="group-dark" x="970" y="248" width="332" height="328" rx="8" />
    <path className="taper" d="M1008 260L1084 258V263ZM1264 260L1188 258V263Z" />
    <Print x={1136} y={267} size={18}>
      VERTICAL
    </Print>
    <Print x={1048} y={285} size={13.5}>
      POSITION
    </Print>
    <Print x={1221} y={285} size={13.5}>
      POSITION
    </Print>
    <Press x={1135} y={308} />
    <path
      className="solid"
      d={`${triangle(993, 288, 0, 1)}${triangle(993, 368, 0, -1)}${triangle(1277, 288, 0, -1)}${triangle(1277, 368, 0, 1)}`}
    />
    <path
      className="line"
      d={`${turnArrow(1048, 330, 44, -100, -40)}${turnArrow(1048, 330, 44, -80, -125)}${turnArrow(1221, 330, 44, 80, 40)}${turnArrow(1221, 330, 44, 80, 125)}`}
    />
    <Print x={1045} y={466} size={13.5}>
      VOLTS/DIV
    </Print>
    <Print x={1217} y={466} size={13.5}>
      VOLTS/DIV
    </Print>
    <path
      className="line"
      d={`${sine(988, 466, 11)}${sine(985, 556, 8).replace(/1\.7/g, '0.7')}${sine(1274, 474, 8)}${sine(1277, 560, 11)}`}
    />
    <path
      className="line"
      d={`${turnArrow(1048, 522, 57, -100, -50)}${turnArrow(1048, 522, 57, -80, -115)}${turnArrow(1217, 522, 57, 80, 50)}${turnArrow(1217, 522, 57, 80, 115)}`}
    />

    {/* Horizontal */}
    <rect className="group" x="1310" y="250" width="156" height="326" rx="8" />
    <Print x={1388} y={269} size={18}>
      HORIZONTAL
    </Print>
    <Print x={1391} y={286} size={13.5}>
      POSITION
    </Print>
    <Press x={1331} y={310} />
    <path className="solid" d={`${triangle(1332, 366, -1, 0)}${triangle(1446, 366, 1, 0)}`} />
    <path className="line" d={turnArrow(1391, 330, 44, 105, 45)} />
    <Print x={1384} y={468} size={13.5}>
      SEC/DIV
    </Print>
    <Press x={1329} y={532} label="ZOOM" />
    <path className="line" d={`${sine(1445, 472, 8)}${sine(1448, 562, 11)}`} />
    <path
      className="line"
      d={`${turnArrow(1391, 522, 55, 80, 50)}${turnArrow(1391, 522, 55, 80, 115)}`}
    />

    {/* Trigger and generator */}
    <rect className="group-dark" x="1474" y="200" width="110" height="214" rx="8" />
    <Print x={1528} y={176} size={18}>
      TRIGGER
    </Print>
    <Print x={1528} y={195} size={14}>
      LEVEL
    </Print>
    <Press x={1569} y={262} />
    <rect className="group" x="1466" y="426" width="118" height="152" rx="8" />
    <Print x={1512} y={566} size={18}>
      BURST
    </Print>

    {/* Sockets */}
    <Print x={1041} y={597} size={18}>
      CH1
    </Print>
    <Print x={1210} y={600} size={18}>
      CH2
    </Print>
    <g fontSize="13">
      <Print x={1125} y={595} size={13}>
        300V
      </Print>
      <Print x={1125} y={611} size={13}>
        CAT II
      </Print>
    </g>
    <circle cx="1124" cy="638" r="7" fill="#e6e7ea" />
    <path
      className="line"
      d="M1124 618V631M1114 629A13 13 0 1 0 1134 629M1124 651V660M1113 660H1135M1117 665H1131M1121 670H1127M1124 676L1136 697H1112ZM1124 683V690M1124 692V694"
    />
    <Print x={1376} y={600} size={17}>
      EXT TRIG/GEN OUT
    </Print>
    <path className="line" d="M1314 622L1322 636H1306ZM1314 627V631M1314 633V634" />
    <Print x={1314} y={648} size={9.5}>
      Ext Trig
    </Print>
    <Print x={1314} y={659} size={9.5}>
      Input
    </Print>
    <Print x={1314} y={670} size={9.5}>
      0~3.3V
    </Print>
    <Bnc at={at('ch1')} ring="#f2d21b" />
    <Bnc at={at('ch2')} ring="#8fd42c" />
    <Bnc at={at('generator')} ring="none" />
    <text x="1466" y="607" fontSize="13" className="start-text">
      ≈5V@1KHZ
    </text>
    <path className="line" d="M1553 606H1558V596H1566V606H1571V596H1576" />
    {[CALIBRATOR, { x: CALIBRATOR.x, y: 690 }].map(({ x, y }) => (
      <g key={y} transform={`translate(${x} ${y})`}>
        <rect x="-9" y="-15" width="18" height="30" rx="3" fill="#151618" />
        <rect x="-5" y="-13" width="10" height="26" rx="2" fill="#c7ab72" />
        <circle r="3" fill="#3a2f1c" />
      </g>
    ))}
    <path className="line" d="M1518 690H1542V703M1530 703H1554M1535 708H1549M1539 713H1545" />
  </>
);
