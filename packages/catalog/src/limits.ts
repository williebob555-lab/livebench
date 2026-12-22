import type { ParamValue } from './types.ts';

/**
 * What an instrument can do, as data, so that a basic and a better version share all their code.
 * The values below are those of the real instruments. A panel uses them unless it is given others.
 */
export interface ScopeLimits {
  channels: 1 | 2;
  /** Frequency in hertz at which a sine reads 30% low. Faster edges look slower. */
  bandwidth: number;
  /** Resolution of the converter. Fewer bits show as steps in the trace. */
  bits: number;
  /** RMS noise at the input, in volts, before the probe factor. */
  noise: number;
  minSecondsPerDiv: number;
  /** At the input, before the probe factor. */
  minVoltsPerDiv: number;
  maxVoltsPerDiv: number;
  /** Values of the `triggerType` parameter. The first is the fallback. */
  triggerTypes: string[];
  /** How many automatic measurements fit on the screen, 0 to 4. */
  measurements: number;
  cursors: boolean;
  /** Traces calculated from both channels. */
  math: boolean;
  spectrum: boolean;
  autoSet: boolean;
  /** Null for a scope without a signal generator. */
  generator: { maxFrequency: number; maxAmplitude: number } | null;
}

export interface SupplyLimits {
  /** Equal to `maxVoltage` for a supply that cannot be adjusted. */
  minVoltage: number;
  maxVoltage: number;
  /** Smallest change of the voltage setting. */
  voltageStep: number;
  /** Equal to `maxCurrent` for a supply without an adjustable limit. */
  minCurrentLimit: number;
  maxCurrent: number;
  currentStep: number;
  overCurrentProtection: boolean;
}

export interface MeterLimits {
  /** Significant digits, 3 to 6. */
  digits: number;
  /** Largest error as a fraction of the reading. Each meter has its own fixed error. */
  accuracy: number;
  /** Values of the `mode` parameter. The first is the fallback. */
  modes: string[];
}

export interface InstrumentLimits {
  'hantek-dso2d15': ScopeLimits;
  'korad-u202': SupplyLimits;
  multimeter: MeterLimits;
}

export type LimitedPart = keyof InstrumentLimits;

export const fullLimits: InstrumentLimits = {
  'hantek-dso2d15': {
    channels: 2,
    bandwidth: 150e6,
    bits: 8,
    // Hantek does not state a figure, so none is made up.
    noise: 0,
    minSecondsPerDiv: 2e-9,
    minVoltsPerDiv: 2e-3,
    maxVoltsPerDiv: 10,
    triggerTypes: ['edge', 'pulse', 'transition', 'timeout', 'window', 'interval', 'runt'],
    measurements: 4,
    cursors: true,
    math: true,
    spectrum: true,
    autoSet: true,
    generator: { maxFrequency: 25e6, maxAmplitude: 7 },
  },
  'korad-u202': {
    minVoltage: 0,
    maxVoltage: 30,
    voltageStep: 0.01,
    minCurrentLimit: 0,
    maxCurrent: 5.1,
    currentStep: 1e-3,
    overCurrentProtection: true,
  },
  multimeter: {
    digits: 5,
    accuracy: 0,
    modes: ['dcVolts', 'acVolts', 'dcAmps', 'acAmps'],
  },
};

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

const RULES: {
  [T in LimitedPart]: (
    params: Record<string, ParamValue>,
    limits: InstrumentLimits[T],
  ) => Record<string, ParamValue>;
} = {
  'hantek-dso2d15': (p, limits) => {
    const result = { ...p };
    for (const key of ['ch1', 'ch2']) {
      const probe = Number(p[`${key}Probe`]);
      const scale = Number(p[`${key}VoltsPerDiv`]);
      result[`${key}VoltsPerDiv`] = clamp(
        scale,
        limits.minVoltsPerDiv * probe,
        limits.maxVoltsPerDiv * probe,
      );
    }
    result.secondsPerDiv = Math.max(Number(p.secondsPerDiv), limits.minSecondsPerDiv);
    if (limits.channels === 1) {
      Object.assign(result, { ch1On: true, ch2On: false, triggerSource: 'ch1', fftSource: 'ch1' });
      for (const slot of [1, 2, 3, 4]) result[`measure${slot}Source`] = 'ch1';
    }
    if (!limits.triggerTypes.includes(String(p.triggerType))) {
      result.triggerType = limits.triggerTypes[0] ?? 'edge';
    }
    for (const slot of [1, 2, 3, 4]) {
      if (slot > limits.measurements) result[`measure${slot}`] = 'off';
    }
    if (!limits.cursors) result.cursors = 'off';
    const allowed = p.math === 'fft' ? limits.spectrum : limits.math && limits.channels === 2;
    if (!allowed) result.math = 'off';
    if (limits.generator) {
      const { maxFrequency, maxAmplitude } = limits.generator;
      result.generatorFrequency = Math.min(Number(p.generatorFrequency), maxFrequency);
      result.generatorAmplitude = Math.min(Number(p.generatorAmplitude), maxAmplitude);
    } else {
      result.generatorOn = false;
    }
    return result;
  },
  'korad-u202': (p, limits) => ({
    ...p,
    voltage: clamp(Number(p.voltage), limits.minVoltage, limits.maxVoltage),
    currentLimit: clamp(Number(p.currentLimit), limits.minCurrentLimit, limits.maxCurrent),
    ocp: limits.overCurrentProtection && p.ocp === true,
  }),
  multimeter: (p, limits) =>
    ({
      ...p,
      mode: limits.modes.includes(String(p.mode)) ? p.mode : (limits.modes[0] ?? 'dcVolts'),
    }) as Record<string, ParamValue>,
};

/**
 * The parameters that have to change for an instrument to stay within its limits. Empty if none do.
 * `params` must be complete, with defaults filled in.
 */
export function enforceLimits<T extends LimitedPart>(
  type: T,
  params: Record<string, ParamValue>,
  limits: InstrumentLimits[T],
): Record<string, ParamValue> {
  const within = RULES[type](params, limits);
  return Object.fromEntries(Object.entries(within).filter(([id, value]) => params[id] !== value));
}
