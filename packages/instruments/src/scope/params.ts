import {
  effectiveParams,
  oscilloscope,
  type ParamValue,
  type ScopeLimits,
} from '@livebench/catalog';
import { deviceId, type Part } from '@livebench/document';
import type {
  Polarity,
  ScopeRequest,
  ScopeTrigger,
  Slope,
  SpectrumWindow,
  TimeCondition,
} from '@livebench/protocol';
import {
  BUS_EVENTS,
  type BusType,
  busChannels,
  busSettings,
  type DataFormat,
  usesBus,
  wanted,
} from './bus.ts';

/** The wave area is 770 by 400 pixels with 50 to a division, so the outer columns are partial. */
export const COLUMNS_ACROSS = 15.4;
export const ROWS = 8;
/** Index of the maths trace in a screen's channels. */
export const MATH = 2;

export type ChannelKey = 'ch1' | 'ch2';
export const CHANNELS: ChannelKey[] = ['ch1', 'ch2'];
export const channelIndex = (key: ChannelKey): number => CHANNELS.indexOf(key);

export interface ChannelParams {
  on: boolean;
  voltsPerDiv: number;
  /** Divisions above the middle of the screen. */
  position: number;
  coupling: 'dc' | 'ac' | 'gnd';
  invert: boolean;
  /** The factor the scope is told. */
  probe: number;
  /** The factor the probe is switched to. */
  probeSwitch: number;
  /** What the pattern trigger wants of this channel. */
  pattern: 'high' | 'low' | 'x';
  /** Above it the channel counts as high, for the pattern trigger and Decode. */
  logicLevel: number;
}

export interface ScopeParams {
  power: boolean;
  secondsPerDiv: number;
  timeOffset: number;
  triggerType:
    | 'edge'
    | 'pulse'
    | 'transition'
    | 'timeout'
    | 'window'
    | 'interval'
    | 'runt'
    | 'pattern'
    | 'serial';
  triggerSource: ChannelKey;
  triggerSlope: Slope;
  triggerPolarity: Polarity;
  triggerLevel: number;
  triggerLowerLevel: number;
  triggerWhen: 'longer' | 'shorter' | 'equal';
  triggerTime: number;
  /** One of `BUS_EVENTS` for the protocol. */
  serialEvent: string;
  serialId: number;
  serialData: number;
  decodeOn: boolean;
  decodeProtocol: BusType;
  decodeSource: ChannelKey;
  decodeBaud: number;
  uartBits: string;
  uartParity: 'none' | 'odd' | 'even';
  spiBits: string;
  spiEdge: 'rising' | 'falling';
  decodeIdle: 'high' | 'low';
  decodeFormat: DataFormat;
  triggerMode: 'auto' | 'normal';
  holdoff: number;
  math: 'off' | 'add' | 'subtract' | 'multiply' | 'fft';
  mathVoltsPerDiv: number;
  fftSource: ChannelKey;
  fftWindow: SpectrumWindow;
  fftSpan: number;
  cursors: 'off' | 'time' | 'voltage';
  cursorA: number;
  cursorB: number;
  persistence: string;
  acquireMode: 'normal' | 'average' | 'peak' | 'highResolution';
  averages: string;
  memoryDepth: string;
  generatorOn: boolean;
  generatorShape: string;
  generatorFrequency: number;
  generatorAmplitude: number;
  generatorOffset: number;
  generatorDuty: number;
  generatorMode: 'continuous' | 'am' | 'fm' | 'burst';
  burstSource: 'internal' | 'manual';
  burstCount: number;
  channels: Record<ChannelKey, ChannelParams>;
  measurements: { slot: number; type: string; source: ChannelKey }[];
}

/** Run, Stop, Single and Force Trig are not part of the circuit: they refer to one moment of one run. */
export interface RunState {
  stoppedAt: number | null;
  /** Simulated time at which Single was pressed. */
  armedAt: number | null;
  /** Simulated time at which Force Trig was pressed. */
  forcedAt: number | null;
}

/** Every parameter of a scope as it takes effect. */
export function scopeValues(part: Part): Record<string, ParamValue> {
  const values = effectiveParams(oscilloscope, part);
  const events = BUS_EVENTS[values.decodeProtocol as BusType];
  // Another protocol may not know what the trigger was waiting for.
  if (events.includes(String(values.serialEvent))) return values;
  return { ...values, serialEvent: events[0] ?? 'data' };
}

export function readScope(part: Part): ScopeParams {
  const raw = scopeValues(part);
  const channel = (key: ChannelKey): ChannelParams => ({
    on: raw[`${key}On`] === true,
    voltsPerDiv: Number(raw[`${key}VoltsPerDiv`]),
    position: Number(raw[`${key}Position`]),
    coupling: raw[`${key}Coupling`] as ChannelParams['coupling'],
    invert: raw[`${key}Invert`] === true,
    probe: Number(raw[`${key}Probe`]),
    probeSwitch: Number(raw[`${key}ProbeSwitch`]),
    pattern: raw[`${key}Pattern`] as ChannelParams['pattern'],
    logicLevel: Number(raw[`${key}LogicLevel`]),
  });
  return {
    ...(raw as unknown as Omit<ScopeParams, 'channels' | 'measurements'>),
    channels: { ch1: channel('ch1'), ch2: channel('ch2') },
    measurements: [1, 2, 3, 4]
      .map((slot) => ({
        slot,
        type: String(raw[`measure${slot}`]),
        source: raw[`measure${slot}Source`] as ChannelKey,
      }))
      .filter(({ type }) => type !== 'off'),
  };
}

export const usesTwoLevels = (type: ScopeParams['triggerType']): boolean =>
  type === 'transition' || type === 'window' || type === 'runt';

export interface TriggerLevel {
  /** The parameter that holds it. */
  id: string;
  name: string;
  channel: ChannelKey;
  volts: number;
}

/** The levels that the trigger compares with, first the one that the level knob turns. */
export function triggerLevels(p: ScopeParams): TriggerLevel[] {
  if (p.triggerType === 'pattern' || p.triggerType === 'serial') {
    const channels =
      p.triggerType === 'serial'
        ? busChannels(p)
        : CHANNELS.filter((channel) => p.channels[channel].pattern !== 'x');
    return channels.map((channel) => ({
      id: `${channel}LogicLevel`,
      name: `${channel.toUpperCase()} logic level`,
      channel,
      volts: p.channels[channel].logicLevel,
    }));
  }
  const channel = p.triggerSource;
  const upper = { id: 'triggerLevel', name: 'Trigger level', channel, volts: p.triggerLevel };
  if (!usesTwoLevels(p.triggerType)) return [upper];
  const [id, name] = ['triggerLowerLevel', 'Trigger lower level'];
  return [upper, { id, name, channel, volts: p.triggerLowerLevel }];
}

export const screenWidth = (p: ScopeParams): number => p.secondsPerDiv * COLUMNS_ACROSS;

/** A record is a little longer than the screen. */
const RECORD_DIVISIONS = 16;

/** Both channels share the memory and the converter. */
const sharers = ({ channels }: ScopeParams): number => (channels.ch1.on && channels.ch2.on ? 2 : 1);

/** Samples in one sweep. */
export function memoryDepth(p: ScopeParams, limits: ScopeLimits): number {
  return Math.min(Number(p.memoryDepth), limits.memory / sharers(p));
}

/** Samples per second. It falls when the memory has to last for a longer sweep. */
export function sampleRate(p: ScopeParams, limits: ScopeLimits): number {
  const fits = memoryDepth(p, limits) / (RECORD_DIVISIONS * p.secondsPerDiv);
  return Math.min(limits.sampleRate / sharers(p), fits);
}

/** High resolution gains at most four bits. */
const MOST_OVERSAMPLING = 256;

function sampling(p: ScopeParams, limits: ScopeLimits): ScopeRequest['settings']['sampling'] {
  if (p.acquireMode === 'peak') return undefined;
  const rate = sampleRate(p, limits);
  const spare = Math.min(MOST_OVERSAMPLING, limits.sampleRate / sharers(p) / rate);
  return { interval: 1 / rate, oversampling: p.acquireMode === 'highResolution' ? spare : 1 };
}

/** The converter reaches a little past the 8 divisions of the screen, so 8 bits give 25 steps each. */
const CONVERTER_DIVISIONS = 10.24;

function trigger(p: ScopeParams): ScopeTrigger {
  const time: TimeCondition =
    p.triggerWhen === 'equal'
      ? { is: 'between', min: p.triggerTime * 0.95, max: p.triggerTime * 1.05 }
      : { is: p.triggerWhen === 'longer' ? 'longerThan' : 'shorterThan', time: p.triggerTime };
  const [slope, polarity, level] = [p.triggerSlope, p.triggerPolarity, p.triggerLevel];
  const [low, high] = [p.triggerLowerLevel, level].sort((a, b) => a - b) as [number, number];
  switch (p.triggerType) {
    case 'edge':
      return { type: 'edge', slope, level };
    case 'pulse':
      return { type: 'pulse', polarity, level, width: time };
    case 'transition':
      return { type: 'transition', slope, low, high, time };
    case 'timeout':
      return { type: 'timeout', level, time: p.triggerTime };
    case 'window':
      return { type: 'window', low, high };
    case 'interval':
      return { type: 'interval', slope, level, time };
    case 'runt':
      return { type: 'runt', polarity, low, high };
    case 'serial':
      return { type: 'bus', wanted: wanted(p) };
    case 'pattern':
      // In divisions: see `pattern` in ScopeRequest.
      return { type: 'edge', slope: 'rising', level: 0 };
  }
}

export function scopeRequest(
  partId: string,
  p: ScopeParams,
  limits: ScopeLimits,
  run: RunState,
  columns: number,
): ScopeRequest {
  const source = p.channels[p.triggerSource];
  return {
    inputs: CHANNELS.map((key) => ({
      kind: 'state',
      device: deviceId(partId, key),
      state: 'measured',
    })),
    channels: CHANNELS.map((key) => {
      const { on, probe, invert, voltsPerDiv } = p.channels[key];
      return {
        on,
        gain: invert ? -probe : probe,
        frontEnd: {
          bandwidth: limits.bandwidth,
          noise: limits.noise * probe,
          step: (voltsPerDiv * CONVERTER_DIVISIONS) / 2 ** limits.bits,
        },
      };
    }),
    ...(p.triggerType === 'pattern' && {
      pattern: CHANNELS.map((key) => {
        const { pattern, logicLevel: level, voltsPerDiv } = p.channels[key];
        return pattern === 'x' ? null : { high: pattern === 'high', level, voltsPerDiv };
      }),
    }),
    math: p.math === 'off' || p.math === 'fft' ? null : { op: p.math, a: 0, b: 1 },
    spectrum:
      p.math === 'fft'
        ? {
            channel: channelIndex(p.fftSource),
            settings: { window: p.fftWindow, maxFrequency: p.fftSpan, sizeLog2: 13 },
          }
        : null,
    settings: {
      timePerDiv: p.secondsPerDiv,
      divisions: COLUMNS_ACROSS,
      triggerPosition: 0.5 - p.timeOffset / screenWidth(p),
      triggerChannel: channelIndex(p.triggerSource),
      trigger: trigger(p),
      bus: usesBus(p) ? busSettings(p) : null,
      // As on real scopes, movement below a fraction of a division is noise.
      hysteresis: p.triggerType === 'pattern' ? 0.2 : 0.2 * source.voltsPerDiv,
      holdoff: p.holdoff,
      mode:
        run.armedAt === null ? { mode: p.triggerMode } : { mode: 'single', armedAt: run.armedAt },
      forcedAt: run.forcedAt,
      stoppedAt: run.stoppedAt,
      sweeps: Number(p.persistence),
      columns,
      sampling: sampling(p, limits),
      averages: p.acquireMode === 'average' ? Number(p.averages) : 0,
    },
  };
}
