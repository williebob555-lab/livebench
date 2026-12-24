import { catalog, effectiveParams } from '@livebench/catalog';

/** A part in the picture of a lesson. */
export type FigurePart = {
  /** As in the formulas, for example 'R_1'. */
  name?: string;
  /** Its value is what the learner has to find. */
  unknown?: true;
} & (
  | { kind: 'resistor'; ohms: number }
  /** Something that needs a supply, and takes as much current as this resistance would. */
  | { kind: 'sensor'; ohms: number }
  | { kind: 'led'; color: 'red' | 'green' | 'blue' }
  /** Takes its rated power at its rated voltage. */
  | { kind: 'lamp'; volts: number; watts: number }
  | { kind: 'switch'; isClosed: boolean }
  /** A wire that is missing or broken. If unknown, it looks whole. */
  | { kind: 'gap' }
  /** At one moment, with the voltage that its charge gives it. */
  | { kind: 'capacitor'; volts: number; farads: number }
  /** Keeps this much of the voltage, so that the rest is steady. */
  | { kind: 'regulator'; volts: number }
);

/** Nothing gets through. */
export const isOpen = (part: FigurePart): boolean =>
  part.kind === 'gap' || (part.kind === 'switch' && !part.isClosed);

/** A circuit drawn to scale: how high a point stands is its voltage. */
export interface HeightsView {
  kind: 'heights';
  supply: number;
  /** What the supply is called in the formulas. */
  supplyName?: string;
  /** From plus to minus. */
  chain: FigurePart[];
  /** Something connected to the point between the two parts of the chain, beside one of them. */
  beside?: { which: 'upper' | 'lower'; part: FigurePart };
  /** Voltages between the parts of the chain, as somebody supposes. Without it, as they settle. */
  supposed?: number[];
  /** What the point between two parts is called in the formulas. */
  middleName?: string;
  /** Which point is called 0 V, counted from the plus of the supply. Without it, the minus. */
  zeroAt?: number;
  /** Writes the power of each part beside its current. */
  showsPower?: true;
  /** What the picture must not give away. */
  hidden?: ('levels' | 'amps')[];
}

export interface Solved {
  /** Voltage at each point of the chain, from the plus of the supply to its minus. */
  levels: number[];
  /** Current that each part of the chain takes at its own voltage. */
  amps: number[];
  /** Current through the part beside the chain. */
  besideAmps: number;
  /** Current that comes to the point between the two parts, and that leaves it. */
  arriving: number;
  leaving: number;
}

const THERMAL_VOLTAGE = 0.025865;

const ledModels = new Map<string, (amps: number) => number>();

/** The voltage of an LED at a current, as the simulation has it at room temperature. */
export function ledVolts(color: string, amps: number): number {
  let volts = ledModels.get(color);
  if (!volts) {
    const led = catalog.get('led');
    if (!led) throw new Error('There is no LED in the catalog');
    const params = effectiveParams(led, { params: {}, preset: color });
    const [forward = 0, rated = 0, n = 0, rs = 0] = [
      'forward_voltage',
      'rated_current',
      'n',
      'rs',
    ].map((id) => Number(params[id]));
    volts = (i) => forward + n * THERMAL_VOLTAGE * Math.log(i / rated) + rs * (i - rated);
    ledModels.set(color, volts);
  }
  return volts(amps);
}

/** Where a rising function reaches zero. */
function rootOf(f: (x: number) => number, low: number, high: number): number {
  let [from, to] = [low, high];
  for (let i = 0; i < 80; i++) {
    const middle = (from + to) / 2;
    if (f(middle) < 0) from = middle;
    else to = middle;
  }
  return (from + to) / 2;
}

/** The current at a voltage, or null for a part that leaves the current to the others. */
function ownAmps(part: FigurePart, volts: number): number | null {
  if (isOpen(part)) return 0;
  switch (part.kind) {
    case 'resistor':
    case 'sensor':
      return volts / part.ohms;
    case 'lamp':
      return (volts * part.watts) / part.volts ** 2;
    case 'led':
      // On a logarithmic scale, because the current spans many powers of ten.
      return Math.exp(rootOf((x) => ledVolts(part.color, Math.exp(x)) - volts, -60, 5));
    default:
      return null;
  }
}

export const ampsThrough = (part: FigurePart, volts: number): number => ownAmps(part, volts) ?? 0;

function voltsAcross(part: FigurePart, amps: number): number {
  switch (part.kind) {
    case 'resistor':
    case 'sensor':
      return part.ohms * amps;
    case 'lamp':
      return (amps * part.volts ** 2) / part.watts;
    case 'led':
      return ledVolts(part.color, amps);
    case 'capacitor':
    case 'regulator':
      return part.volts;
    default:
      return 0;
  }
}

function settle({ supply, chain, beside }: HeightsView): number[] {
  if (beside) {
    const [upper, lower] = chain as [FigurePart, FigurePart];
    const excess = (middle: number) => {
      const extra = ampsThrough(beside.part, beside.which === 'lower' ? middle : middle - supply);
      return ampsThrough(lower, middle) + extra - ampsThrough(upper, supply - middle);
    };
    return [supply, rootOf(excess, 0, supply), 0];
  }
  const open = chain.findIndex(isOpen);
  // Without current, no part uses up anything, and all of the voltage lies across the gap.
  if (open >= 0) return [supply, ...chain.map((_, i) => (i < open ? supply : 0))];
  const total = (x: number) =>
    chain.reduce((sum, part) => sum + voltsAcross(part, Math.exp(x)), 0) - supply;
  const amps = Math.exp(rootOf(total, -30, 5));
  const levels = [supply];
  for (const part of chain) levels.push((levels.at(-1) ?? 0) - voltsAcross(part, amps));
  levels[levels.length - 1] = 0;
  return levels;
}

export function solve(view: HeightsView): Solved {
  const levels = view.supposed ? [view.supply, ...view.supposed, 0] : settle(view);
  const own = view.chain.map((part, i) => ownAmps(part, (levels[i] ?? 0) - (levels[i + 1] ?? 0)));
  const common = own.find((amps) => amps !== null) ?? 0;
  const amps = own.map((value) => value ?? common);
  const { beside } = view;
  const middle = levels[1] ?? 0;
  const besideAmps = beside
    ? ampsThrough(beside.part, beside.which === 'lower' ? middle : view.supply - middle)
    : 0;
  return {
    levels,
    amps,
    besideAmps,
    arriving: (amps[0] ?? 0) + (beside?.which === 'upper' ? besideAmps : 0),
    leaving: (amps[1] ?? amps[0] ?? 0) + (beside?.which === 'lower' ? besideAmps : 0),
  };
}

/** Whether as much current comes to the point in the middle as leaves it. */
export const isSettled = ({ arriving, leaving }: Solved): boolean =>
  Math.abs(arriving - leaving) <= 0.03 * Math.max(arriving, leaving);
