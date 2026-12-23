import type { TapSource } from './core.ts';

/** Mirrors `crates/bench-scope`. A waveform is reduced to a screen there, at full resolution. */

export type Slope = 'rising' | 'falling' | 'either';
export type Polarity = 'positive' | 'negative';

/** How long something must last, in seconds. */
export type TimeCondition =
  | { is: 'shorterThan'; time: number }
  | { is: 'longerThan'; time: number }
  | { is: 'between'; min: number; max: number };

export type VideoPoint = 'anyLine' | 'line' | 'anyField' | 'firstField' | 'secondField';

/** Levels are in volts as the channel displays them, after its probe factor. */
export type ScopeTrigger =
  | { type: 'edge'; slope: Slope; level: number }
  | { type: 'pulse'; polarity: Polarity; level: number; width: TimeCondition }
  | { type: 'transition'; slope: Slope; low: number; high: number; time: TimeCondition }
  | { type: 'runt'; polarity: Polarity; low: number; high: number }
  | { type: 'timeout'; level: number; time: number }
  /** Rises through the level and stays above it. */
  | { type: 'held'; level: number; time: number }
  | { type: 'window'; low: number; high: number }
  | { type: 'interval'; slope: Slope; level: number; time: TimeCondition }
  /** The sync pulses are below the level, or above it if the polarity is negative. */
  | {
      type: 'video';
      standard: 'ntsc' | 'pal';
      polarity: Polarity;
      level: number;
      point: { at: Exclude<VideoPoint, 'line'> } | { at: 'line'; number: number };
    }
  /** Needs `ScopeSettings.bus`. */
  | { type: 'bus'; wanted: BusWanted };

export type BusProtocol =
  | { type: 'uart'; baud: number; bits: number; parity: 'none' | 'odd' | 'even' }
  /** Line 0 is the clock and line 1 the data. */
  | { type: 'i2c' }
  | { type: 'spi'; rising: boolean; bits: number }
  | { type: 'can' | 'lin'; baud: number; idleHigh: boolean };

export interface BusLine {
  channel: number;
  /** In volts after `gain`. */
  level: number;
  hysteresis: number;
}

export interface BusSettings {
  protocol: BusProtocol;
  /** The second is null for a protocol with one line. */
  lines: [BusLine | null, BusLine | null];
}

/** In the order of `SymbolKind` in the core. An address is seven bits, then 1 to read or 0 to write. */
const SYMBOL_KINDS = [
  'data',
  'start',
  'restart',
  'stop',
  'address',
  'break',
  'sync',
  'id',
  'length',
  'checksum',
  'acknowledge',
  'error',
] as const;
export type SymbolKind = (typeof SYMBOL_KINDS)[number];

/** In the order of `flags` in `view.rs`, which counts from 1. */
const FAULTS = ['parity', 'framing', 'noAcknowledge', 'stuffing', 'checksum'] as const;
export type BusFault = (typeof FAULTS)[number];

/** Something that was said on a bus. */
export interface BusSymbol {
  kind: SymbolKind;
  from: number;
  to: number;
  value: number;
  bits: number;
  fault: BusFault | null;
  /** A CAN frame that asks for data instead of carrying it. */
  remote: boolean;
}

/** Only the bits in `mask` matter. */
export interface MaskedValue {
  value: number;
  mask: number;
}

/** What the trigger waits for on a bus. Everything given has to be true of one symbol. */
export interface BusWanted {
  kind?: SymbolKind;
  fault?: BusFault;
  anyFault?: boolean;
  remote?: boolean;
  value?: MaskedValue;
  /** The address or identifier at the start of the same message. */
  id?: MaskedValue;
}

export interface ScopeSettings {
  timePerDiv: number;
  divisions: number;
  /** 0 puts the trigger at the left edge of the screen, 1 at the right. May lie outside. */
  triggerPosition: number;
  triggerChannel: number;
  trigger: ScopeTrigger;
  /** The bus to read, for its own sake or to trigger on. */
  bus?: BusSettings | null;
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

/** Limits that a trace has to stay between, as columns over a stretch of time around the trigger. */
export interface ScopeMask {
  channel: number;
  /** Sweeps triggered before this simulated time do not count. */
  since: number;
  /** Seconds from the trigger. */
  from: number;
  to: number;
  /** Volts per column. Null where anything is allowed. */
  low: (number | null)[];
  high: (number | null)[];
  /** Stops the scope at the first sweep that fails. */
  stopOnFail: boolean;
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
  /** Tests every triggered sweep. */
  mask?: ScopeMask | null;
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
  /** What the bus said during the newest finished sweep. */
  symbols: BusSymbol[];
  /** Results of the mask test. */
  mask: { tested: number; failed: number };
  spectrum: ScopeSpectrum | null;
}

const STATUS: ScopeStatus[] = ['armed', 'triggered', 'free', 'roll', 'stopped'];
const HEADER_BYTES = 120;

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
  const [averaged = 0, triggerRate = Number.NaN, symbolCount = 0] = doubles(3);
  const [tested = 0, failed = 0] = doubles(2);
  const harmonicLevels = doubles(harmonics);
  const measurements = Array.from({ length: channels }, () => toMeasurements(doubles(fields)));
  const ranges = Array.from({ length: sweepCount }, () => doubles(4));
  const symbols = Array.from({ length: symbolCount }, (): BusSymbol => {
    const [from = 0, to = 0] = doubles(2);
    const word = (index: number) => view.getUint32(at + 4 * index, true);
    const [kind, value, bits, flags] = [word(0), word(1), word(2), word(3)];
    at += 16;
    return {
      kind: SYMBOL_KINDS[kind] ?? 'error',
      from,
      to,
      value,
      bits,
      fault: FAULTS[(flags & 7) - 1] ?? null,
      remote: (flags & 8) !== 0,
    };
  });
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
    symbols,
    mask: { tested, failed },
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
