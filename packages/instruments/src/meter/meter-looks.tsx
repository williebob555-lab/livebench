import { type MeterModel, multimeter } from '@livebench/catalog';
import type { ReactNode } from 'react';
import { socketOn } from '../shared/layout.ts';
import { benchMeterArt, Jack, METER_SIZE } from './meter-art.tsx';

interface MeterLook {
  name: string;
  className: string;
  size: { width: number; height: number };
  art: ReactNode;
  display: readonly [x: number, y: number, width: number, height: number];
  /** Centre and radius of the dial, and the distance of the print around it. */
  dial: { x: number; y: number; radius: number; labels: number };
  /** Has a graph of the last moments, and measures true RMS. */
  trend: boolean;
}

const BARGAIN = { width: 700, height: 1260 };
const HANDHELD = { width: 720, height: 1440 };
const bargain = (terminal: string) => socketOn(multimeter, BARGAIN, terminal, 'bargain');
const handheld = (terminal: string) => socketOn(multimeter, HANDHELD, terminal, 'handheld');

const bargainArt = (
  <>
    <defs>
      <linearGradient id="bargain-case" x2="1" y2="1">
        <stop offset="0" stopColor="#ffdc3d" />
        <stop offset="0.5" stopColor="#f2c316" />
        <stop offset="1" stopColor="#c39408" />
      </linearGradient>
    </defs>
    <rect className="case" width="700" height="1260" rx="46" fill="url(#bargain-case)" />
    <path
      d="M6 1210V50Q6 6 50 6H650"
      fill="none"
      stroke="#fff3b0"
      strokeWidth="6"
      strokeLinecap="round"
    />
    <rect x="42" y="46" width="616" height="1168" rx="22" fill="#222326" />
    <rect x="72" y="76" width="556" height="252" rx="12" fill="#0e0f10" />
    <text x="350" y="372" fontSize="30" className="model">
      DIGITAL MULTIMETER
    </text>
    <circle cx="350" cy="690" r="272" fill="#2d2e32" />
    <circle cx="350" cy="690" r="272" fill="none" stroke="#f2c316" strokeWidth="4" />
    <path className="line" d="M100 974H600" opacity="0.4" />
    <Jack {...bargain('amps')} color="#26272a" label="A" />
    <Jack {...bargain('common')} color="#26272a" label="COM" />
    <Jack {...bargain('volts')} color="#d3202c" label="VΩ" />
  </>
);

const handheldArt = (
  <>
    <defs>
      <linearGradient id="handheld-holster" x2="1" y2="1">
        <stop offset="0" stopColor="#4aa3d8" />
        <stop offset="0.45" stopColor="#1f77ad" />
        <stop offset="1" stopColor="#0f4a72" />
      </linearGradient>
      <linearGradient id="handheld-body" x2="1" y2="1">
        <stop offset="0" stopColor="#6c7078" />
        <stop offset="0.5" stopColor="#4d5058" />
        <stop offset="1" stopColor="#35373d" />
      </linearGradient>
    </defs>
    <path
      className="case"
      fill="url(#handheld-holster)"
      d="M110 0H610Q720 0 720 120V360L694 440V1000L720 1080V1320Q720 1440 610 1440H110Q0 1440 0 1320V1080L26 1000V440L0 360V120Q0 0 110 0Z"
    />
    <path
      d="M7 356V122Q7 8 112 8H600"
      fill="none"
      stroke="#b6e0f7"
      strokeWidth="6"
      strokeLinecap="round"
      opacity="0.8"
    />
    <path
      d="M36 520V600M36 640V720M36 760V840M684 520V600M684 640V720M684 760V840"
      stroke="#0b3856"
      strokeWidth="14"
      strokeLinecap="round"
    />
    <rect x="62" y="46" width="596" height="1348" rx="60" fill="url(#handheld-body)" />
    <rect x="92" y="84" width="536" height="316" rx="28" fill="#141517" />
    <text x="360" y="448" fontSize="28" className="model">
      AUTO RANGE
    </text>
    <circle cx="360" cy="800" r="204" fill="#26272b" />
    <path
      d="M88 1126H632V1344H88Z"
      fill="#2a2b30"
      stroke="#8a8e96"
      strokeWidth="2"
      strokeLinejoin="round"
    />
    <Jack {...handheld('amps')} color="#d3202c" label="A" />
    <Jack {...handheld('common')} color="#111214" label="COM" />
    <Jack {...handheld('volts')} color="#d3202c" label="VΩ" />
  </>
);

export const METER_LOOKS: Record<MeterModel, MeterLook> = {
  bargain: {
    name: 'Yellow multimeter',
    className: 'lb-meter-bargain',
    size: BARGAIN,
    art: bargainArt,
    display: [350, 202, 500, 196],
    dial: { x: 350, y: 690, radius: 150, labels: 214 },
    trend: false,
  },
  handheld: {
    name: 'Handheld multimeter',
    className: 'lb-meter-handheld',
    size: HANDHELD,
    art: handheldArt,
    display: [360, 242, 486, 258],
    dial: { x: 360, y: 800, radius: 178, labels: 250 },
    trend: false,
  },
  bench: {
    name: 'Bench multimeter',
    className: 'lb-meter-bench',
    size: METER_SIZE,
    art: benchMeterArt,
    display: [380, 270, 560, 270],
    dial: { x: 380, y: 830, radius: 190, labels: 262 },
    trend: true,
  },
};
