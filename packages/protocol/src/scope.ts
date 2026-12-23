import type { TapSource } from './core.ts';

/** Mirrors `crates/bench-scope`. A waveform is reduced to a screen there, at full resolution. */

export type Slope = 'rising' | 'falling' | 'either';
export type Polarity = 'positive' | 'negative';

/** How long something must last, in seconds. */
export type TimeCondition =
  | { is: 'shorterThan'; time: number }
  | { is: 'longerThan'; time: number }
  | { is: 'between'; min: number; max: number };

/** Levels are in volts as the channel displays them, after its probe factor. */
export type ScopeTrigger =
  | { type: 'edge'; slope: Slope; level: number }
  | { type: 'pulse'; polarity: Polarity; level: number; width: TimeCondition }
  | { type: 'transition'; slope: Slope; low: number; high: number; time: TimeCondition }
  | { type: 'runt'; polarity: Polarity; low: number; high: number }
  | { type: 'timeout'; level: number; time: number }
  | { type: 'window'; low: number; high: number }
  | { type: 'interval'; slope: Slope; level: number; time: TimeCondition };

export interface ScopeSettings {
  timePerDiv: number;
  divisions: number;
  /** 0 puts the trigger at the left edge of the screen, 1 at the right. May lie outside. */
  triggerPosition: number;
  triggerChannel: number;
  trigger: ScopeTrigger;
  hysteresis: number;
  holdoff: number;
  /** 'roll' always shows the most recent stretch, without triggering. */
  mode: { mode: 'auto' | 'normal' | 'roll' } | { mode: 'single'; armedAt: number };
  /** Simulated time of a forced trigger. It counts if the scope was waiting for a trigger. */
  forcedAt?: number | null;
  /** Simulated time at which the scope was stopped. */
  stoppedAt: number | null;
  /** Finished sweeps to return, for persistence. */
  sweeps: number;
  columns: number;
  /** How the inputs are sampled. Leave it out to draw every bend of the waveform. */
  sampling?: {
    /** Seconds between two samples. */
    interval: number;
    /** Converter readings averaged into each sample. With 1, what happens in between is missed. */
    oversampling: number;
  };
  /** Sweeps averaged into the one returned. Leave it out to get each sweep as it is. */
  averages?: number;
}

export type SpectrumWindow = 'hann' | 'flatTop' | 'blackmanHarris' | 'rectangular';

export interface ScopeChannel {
  on: boolean;
  /** The probe factor the channel is set to, negative when inverted. */
  gain: number;
  /** What a real input does to the signal, in volts after `gain`. Leave it out for an ideal one. */
  frontEnd?: {
    /** The -3 dB frequency in hertz. */
    bandwidth: number;
    /** RMS noise. */
    noise: number;
    /** Between two steps of the converter. */
    step: number;
  };
}

/** The input has to be above or below the level, in volts after `gain`. */
export interface ScopePatternInput {
  high: boolean;
  level: number;
  voltsPerDiv: number;
}

export interface ScopeRequest {
  /** One per channel, or null if there is nothing to read. */
  inputs: (TapSource | null)[];
  channels: ScopeChannel[];
  /**
   * Trigger on several inputs at once instead of on `settings.triggerChannel`, with null for one
   * that does not matter. The trigger then sees by how many divisions the input that is furthest
   * off meets its condition, so the pattern begins where that rises through 0.
   */
  pattern?: (ScopePatternInput | null)[];
  /** Adds one channel after the inputs. */
  math: { op: 'add' | 'subtract' | 'multiply'; a: number; b: number } | null;
  spectrum: {
    channel: number;
    settings: { window: SpectrumWindow; maxFrequency: number; sizeLog2: number };
  } | null;
  settings: ScopeSettings;
}

export type ScopeStatus = 'armed' | 'triggered' | 'free' | 'roll' | 'stopped';

export interface Span {
  from: number;
  to: number;
}

/** SI units. NaN or null where the visible waveform does not contain the answer. */
export interface ScopeMeasurements {
  min: number;
  max: number;
  top: number;
  base: number;
  mean: number;
  rms: number;
  acRms: number;
  frequency: number;
  period: number;
  /** 0 to 1. */
  duty: number;
  riseTime: number;
  fallTime: number;
  /** As a fraction of `top - base`. */
  overshoot: number;
  cycles: number;
  /** Where on the waveform each result was taken. */
  cyclesSpan: Span | null;
  periodSpan: Span | null;
  riseSpan: Span | null;
  fallSpan: Span | null;
}

export interface ScopeSweep {
  from: number;
  to: number;
  trigger: number | null;
  /** False while the sweep is still being drawn. */
  complete: boolean;
  /** Per channel, (min, max) pairs per column. NaN where there is no data. */
  channels: Float32Array[];
}

export interface ScopeSpectrum {
  /** Hertz between bins. */
  resolution: number;
  /** RMS volts per bin, from 0 Hz. */
  magnitude: Float32Array;
  /** Null when no tone dominates. */
  distortion: {
    fundamental: number;
    level: number;
    /** Fractions of the fundamental. */
    thd: number;
    thdPlusNoise: number;
    /** RMS volts of harmonic 2, 3 and so on. */
    harmonics: number[];
  } | null;
}

export interface ScopeScreen {
  status: ScopeStatus;
  columns: number;
  /** Newest first. Only the first can be incomplete. */
  sweeps: ScopeSweep[];
  /** Per channel. Null for a channel that is off or has no data. */
  measurements: (ScopeMeasurements | null)[];
  /** Phase of channel 2 relative to channel 1, in degrees. Positive when it leads. */
  phase: number;
  /** Sweeps in the average so far. 0 without averaging. */
  averaged: number;
  /** Triggers per second, counted at the input before sampling. NaN when they do not repeat. */
  triggerRate: number;
  spectrum: ScopeSpectrum | null;
}

const STATUS: ScopeStatus[] = ['armed', 'triggered', 'free', 'roll', 'stopped'];
const HEADER_BYTES = 96;

/** Reads the screens from `offset` to the end. The layout is in `crates/bench-scope/src/view.rs`. */
export function decodeScopeScreens(data: ArrayBuffer, offset: number): ScopeScreen[] {
  const screens: ScopeScreen[] = [];
  const view = new DataView(data);
  for (let at = offset; at < data.byteLength; ) {
    const length = view.getUint32(at, true);
    if (length < HEADER_BYTES || at + length > data.byteLength) {
      throw new Error('Scope screen has an impossible length');
    }
    screens.push(decodeScreen(data, view, at));
    at += length;
  }
  return screens;
}

function decodeScreen(data: ArrayBuffer, view: DataView, start: number): ScopeScreen {
  const [
    status = 0,
    channels = 0,
    columns = 0,
    sweepCount = 0,
    bins = 0,
    harmonics = 0,
    fields = 0,
  ] = Array.from({ length: 7 }, (_, i) => view.getUint32(start + 4 + 4 * i, true));
  let at = start + 32;
  // Doubles need not be aligned within the frame, so they are read one by one.
  const doubles = (count: number) => {
    const values = Array.from({ length: count }, (_, i) => view.getFloat64(at + 8 * i, true));
    at += 8 * count;
    return values;
  };
  const floats = (count: number) => {
    const values = new Float32Array(data, at, count);
    at += 4 * count;
    return values;
  };

  const [phase = Number.NaN, resolution = Number.NaN] = doubles(2);
  const [fundamental = Number.NaN, level = 0, thd = 0, thdPlusNoise = 0] = doubles(4);
  const [averaged = 0, triggerRate = Number.NaN] = doubles(2);
  const harmonicLevels = doubles(harmonics);
  const measurements = Array.from({ length: channels }, () => toMeasurements(doubles(fields)));
  const ranges = Array.from({ length: sweepCount }, () => doubles(4));
  const magnitude = floats(bins);
  const sweeps = ranges.map(([from = 0, to = 0, trigger = Number.NaN, complete = 0]) => ({
    from,
    to,
    trigger: Number.isNaN(trigger) ? null : trigger,
    complete: complete === 1,
    channels: Array.from({ length: channels }, () => floats(2 * columns)),
  }));
  return {
    status: STATUS[status] ?? 'armed',
    columns,
    sweeps,
    measurements,
    phase,
    averaged,
    triggerRate,
    spectrum:
      bins === 0
        ? null
        : {
            resolution,
            magnitude,
            distortion: Number.isNaN(fundamental)
              ? null
              : { fundamental, level, thd, thdPlusNoise, harmonics: harmonicLevels },
          },
  };
}

function toMeasurements(v: number[]): ScopeMeasurements | null {
  const value = (index: number) => v[index] ?? Number.NaN;
  const span = (index: number): Span | null =>
    Number.isNaN(value(index)) ? null : { from: value(index), to: value(index + 1) };
  if (Number.isNaN(value(0))) return null;
  return {
    min: value(0),
    max: value(1),
    top: value(2),
    base: value(3),
    mean: value(4),
    rms: value(5),
    acRms: value(6),
    frequency: value(7),
    period: value(8),
    duty: value(9),
    riseTime: value(10),
    fallTime: value(11),
    overshoot: value(12),
    cycles: value(13),
    cyclesSpan: span(14),
    periodSpan: span(16),
    riseSpan: span(18),
    fallSpan: span(20),
  };
}
