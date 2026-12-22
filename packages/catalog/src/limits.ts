/** What a grade of the oscilloscope can do. */
export interface ScopeLimits {
  channels: 1 | 2;
  bandwidth: number;
  bits: number;
  noise: number;
  minSecondsPerDiv: number;
  minVoltsPerDiv: number;
  maxVoltsPerDiv: number;
  triggerTypes: string[];
  measurements: number;
  cursors: boolean;
  math: boolean;
  spectrum: boolean;
  autoSet: boolean;
  generator: { maxFrequency: number; maxAmplitude: number } | null;
}
export interface SupplyLimits {
  minVoltage: number;
  maxVoltage: number;
  voltageStep: number;
  minCurrentLimit: number;
  maxCurrent: number;
  currentStep: number;
  overCurrentProtection: boolean;
}
export interface MeterLimits {
  digits: number;
  accuracy: number;
  modes: string[];
}
export interface InstrumentLimits {
  'hantek-dso2d15': ScopeLimits;
  'korad-u202': SupplyLimits;
  multimeter: MeterLimits;
}
