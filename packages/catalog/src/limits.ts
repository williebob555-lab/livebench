import type { ParamValue } from './types.ts';

/*
 * What an instrument can do, as data, so that a basic and a better version share all their code.
 * Every model has a front panel of its own. A part without a model is the best one.
 */

export type ScopeModel = 'pocket' | 'twoChannel' | 'hantek';
export type SupplyModel = 'adapter' | 'adjustable' | 'korad';
export type MeterModel = 'bargain' | 'handheld' | 'bench';

export interface ScopeLimits {
  model: ScopeModel;
  channels: 1 | 2;
  /** Frequency in hertz at which a sine reads 30% low. Faster edges look slower. */
  bandwidth: number;
  /** Resolution of the converter. Fewer bits show as steps in the trace. */
  bits: number;
  /** Samples per second and samples per sweep with one channel. Two channels share them. */
  sampleRate: number;
  memory: number;
  /** Values of the `acquireMode` parameter. The first is the fallback. */
  acquireModes: string[];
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
  /** Whether it can test sweeps against limits. */
  passFail: boolean;
  /** Null for a scope without a signal generator. */
  generator: { maxFrequency: number; maxAmplitude: number } | null;
}

export interface SupplyLimits {
  model: SupplyModel;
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
  /** False if the output is live whenever the supply is on. */
  outputSwitch: boolean;
}

export interface MeterLimits {
  model: MeterModel;
  /** Significant digits, 3 to 6. */
  digits: number;
  /** Largest error as a fraction of the reading. Each meter has its own fixed error. */
  accuracy: number;
  /** The largest resistance it can show, in ohms. */
  maxOhms: number;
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
    model: 'hantek',
    channels: 2,
    bandwidth: 150e6,
    bits: 8,
    sampleRate: 1e9,
    memory: 8e6,
    acquireModes: ['normal', 'average', 'peak', 'highResolution'],
    // Hantek does not state a figure, so none is made up.
    noise: 0,
    minSecondsPerDiv: 2e-9,
    minVoltsPerDiv: 2e-3,
    maxVoltsPerDiv: 10,
    triggerTypes: [
      'edge',
      'pulse',
      'transition',
      'timeout',
      'window',
      'interval',
      'runt',
      'video',
      'pattern',
      'serial',
    ],
    measurements: 4,
    cursors: true,
    math: true,
    spectrum: true,
    autoSet: true,
    passFail: true,
    generator: { maxFrequency: 25e6, maxAmplitude: 7 },
  },
  'korad-u202': {
    model: 'korad',
    minVoltage: 0,
    maxVoltage: 30,
    voltageStep: 0.01,
    minCurrentLimit: 0,
    maxCurrent: 5.1,
    currentStep: 1e-3,
    overCurrentProtection: true,
    outputSwitch: true,
  },
  multimeter: {
    model: 'bench',
    digits: 5,
    accuracy: 0,
    maxOhms: 100e6,
    modes: ['dcVolts', 'acVolts', 'dcAmps', 'acAmps', 'ohms', 'continuity'],
  },
};

const pocketScope: ScopeLimits = {
  model: 'pocket',
  channels: 1,
  bandwidth: 200e3,
  bits: 8,
  sampleRate: 1e6,
  memory: 1000,
  acquireModes: ['normal'],
  noise: 0.02,
  minSecondsPerDiv: 5e-6,
  minVoltsPerDiv: 0.02,
  maxVoltsPerDiv: 10,
  triggerTypes: ['edge'],
  measurements: 0,
  cursors: false,
  math: false,
  spectrum: false,
  autoSet: false,
  passFail: false,
  generator: null,
};

/** The simpler models. None of them copies a real device. */
const simpler: { [T in LimitedPart]: Record<string, InstrumentLimits[T]> } = {
  'hantek-dso2d15': {
    pocket: pocketScope,
    twoChannel: {
      ...pocketScope,
      model: 'twoChannel',
      channels: 2,
      bandwidth: 20e6,
      sampleRate: 100e6,
      memory: 4000,
      acquireModes: ['normal', 'average'],
      noise: 0.005,
      minSecondsPerDiv: 50e-9,
      minVoltsPerDiv: 0.005,
      measurements: 2,
      cursors: true,
      autoSet: true,
    },
  },
  'korad-u202': {
    adapter: {
      model: 'adapter',
      minVoltage: 9,
      maxVoltage: 9,
      voltageStep: 1,
      minCurrentLimit: 0.5,
      maxCurrent: 0.5,
      currentStep: 0.5,
      overCurrentProtection: false,
      outputSwitch: false,
    },
    adjustable: {
      model: 'adjustable',
      minVoltage: 0,
      maxVoltage: 15,
      voltageStep: 0.1,
      minCurrentLimit: 0.05,
      maxCurrent: 1,
      currentStep: 0.05,
      overCurrentProtection: false,
      outputSwitch: true,
    },
  },
  multimeter: {
    bargain: {
      model: 'bargain',
      digits: 3,
      accuracy: 0.02,
      maxOhms: 2e6,
      modes: ['dcVolts', 'acVolts', 'dcAmps', 'ohms', 'continuity'],
    },
    handheld: {
      model: 'handheld',
      digits: 4,
      accuracy: 0.005,
      maxOhms: 40e6,
      modes: fullLimits.multimeter.modes,
    },
  },
};

export interface InstrumentModel {
  id: string;
  name: string;
}

const NAMES: { [T in LimitedPart]: Record<InstrumentLimits[T]['model'], string> } = {
  'hantek-dso2d15': {
    pocket: 'Pocket scope',
    twoChannel: 'Two-channel scope',
    hantek: 'Hantek DSO2D15',
  },
  'korad-u202': {
    adapter: 'Wall adapter',
    adjustable: 'Small adjustable supply',
    korad: 'Korad U202',
  },
  multimeter: {
    bargain: 'Yellow bargain meter',
    handheld: 'Handheld meter',
    bench: 'Bench meter',
  },
};

/** Every model of an instrument, simplest first. */
export const modelsOf = (type: LimitedPart): InstrumentModel[] =>
  Object.entries(NAMES[type]).map(([id, name]) => ({ id, name }));

export const isLimited = (type: string): type is LimitedPart => type in fullLimits;

/** What a model of an instrument can do. Without a model, or with an unknown one, everything. */
export function limitsOf<T extends LimitedPart>(type: T, model?: string): InstrumentLimits[T] {
  return (model && simpler[type][model]) || fullLimits[type];
}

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
    if (!limits.acquireModes.includes(String(p.acquireMode))) {
      result.acquireMode = limits.acquireModes[0] ?? 'normal';
    }
    if (!limits.triggerTypes.includes(String(p.triggerType))) {
      result.triggerType = limits.triggerTypes[0] ?? 'edge';
    }
    for (const slot of [1, 2, 3, 4]) {
      if (slot > limits.measurements) result[`measure${slot}`] = 'off';
    }
    if (!limits.passFail) result.maskOn = false;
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
    on: !limits.outputSwitch || p.on === true,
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
