import source from './measured.json' with { type: 'json' };
import type { DataSheet, Probe } from './types.ts';

export interface CurveLine {
  /** What is held along this line, for example the base current. */
  held: number | null;
  points: [number, number][];
}

/** What the engine measured on its model of a part. Made by `scripts/measure-datasheets.mjs`. */
interface Measured {
  measured: number[];
  curves: { id: string; lines: CurveLine[] }[];
}

const all = source as unknown as Record<string, Measured>;

/** What the simulated part does at the conditions of each characteristic, in their order. */
export function measuredValues(sheet: DataSheet): (number | undefined)[] {
  const values = all[sheet.id]?.measured ?? [];
  let next = 0;
  return sheet.characteristics.map(({ check }) => (check ? values[next++] : undefined));
}

export interface Axis {
  label: string;
  unit: string;
  scale: 'linear' | 'log';
}

export interface CurveView {
  id: string;
  title: string;
  /** How to read it. */
  reading: string;
  x: Axis;
  y: Axis;
  /** The quantity that differs between lines. */
  held?: { symbol: string; unit: string };
  lines: CurveLine[];
  /** Where a part on the bench is on this curve right now. Its size counts, not its sign. */
  live?: { x: Probe; y: Probe };
}

const current = (label: string, scale: Axis['scale'] = 'linear'): Axis => ({
  label,
  unit: 'A',
  scale,
});
const voltage = (label: string): Axis => ({ label, unit: 'V', scale: 'linear' });

const views: Record<string, Omit<CurveView, 'id' | 'lines'>> = {
  forward: {
    title: 'Current against forward voltage',
    reading:
      'Each line upwards is ten times the current. The voltage hardly changes, which is why a diode needs something else to limit its current.',
    x: voltage('Forward voltage'),
    y: current('Current', 'log'),
    live: { x: { across: ['anode', 'cathode'] }, y: { into: 'anode' } },
  },
  zener: {
    title: 'Current against reverse voltage',
    reading:
      'Below its voltage almost nothing flows. The steeper the line above it, the better it holds the voltage when the current changes.',
    x: voltage('Reverse voltage'),
    y: current('Current', 'log'),
    live: { x: { across: ['cathode', 'anode'] }, y: { into: 'cathode' } },
  },
  output: {
    title: 'Collector current against collector voltage',
    reading:
      'One line for each base current. On the flat part the transistor amplifies: the base alone sets the current. On the steep part at the left it is fully on, as a switch.',
    x: voltage('Collector to emitter voltage'),
    y: current('Collector current'),
    held: { symbol: 'I_B', unit: 'A' },
    live: { x: { across: ['collector', 'emitter'] }, y: { into: 'collector' } },
  },
  gain: {
    title: 'Current gain against collector current',
    reading:
      'At 5 V from collector to emitter. The gain is highest in the middle of the range and falls towards the highest current.',
    x: current('Collector current', 'log'),
    y: { label: 'Current gain', unit: '', scale: 'linear' },
  },
  drain: {
    title: 'Drain current against drain voltage',
    reading:
      'One line for each gate voltage. At the left the MOSFET behaves like a resistor, which is where a switch works.',
    x: voltage('Drain to source voltage'),
    y: current('Drain current'),
    held: { symbol: 'V_GS', unit: 'V' },
    live: { x: { across: ['drain', 'source'] }, y: { into: 'drain' } },
  },
  transfer: {
    title: 'Drain current against gate voltage',
    reading: 'At 10 V from drain to source. Below the threshold nothing flows, then it rises fast.',
    x: voltage('Gate to source voltage'),
    y: current('Drain current'),
    live: { x: { across: ['gate', 'source'] }, y: { into: 'drain' } },
  },
  dropout: {
    title: 'Output voltage against input voltage',
    reading:
      'With a load of 100 mA. The output only holds once the input is high enough above it. That distance is the dropout voltage.',
    x: voltage('Input voltage'),
    y: voltage('Output voltage'),
    live: { x: { across: ['in', 'common'] }, y: { across: ['out', 'common'] } },
  },
};

export const curvesOf = (sheet: DataSheet): CurveView[] =>
  (all[sheet.id]?.curves ?? []).flatMap(({ id, lines }) => {
    const view = views[id];
    return view ? [{ id, lines, ...view }] : [];
  });
