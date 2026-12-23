import { effectiveParams, LOGIC_INPUTS, logicAnalyzer, type ParamValue } from '@livebench/catalog';
import { deviceId, type Part } from '@livebench/document';
import type {
  BusLine,
  Polarity,
  ScopeRequest,
  ScopeTrigger,
  Slope,
  TimeCondition,
} from '@livebench/protocol';
import {
  type BusParams,
  hasClock,
  protocol,
  usesBus,
  wanted,
  withKnownEvent,
} from '../scope/bus.ts';
import type { RunState } from '../shared/run-state.ts';

/** Divisions from left to right. */
export const COLUMNS_ACROSS = 10;

export type InputId = (typeof LOGIC_INPUTS)[number]['id'];
export const INPUTS: InputId[] = LOGIC_INPUTS.map(({ id }) => id);
export const inputIndex = (id: InputId): number => INPUTS.indexOf(id);

export type Wanted = 'high' | 'low' | 'x';

export interface LogicParams extends BusParams {
  power: boolean;
  secondsPerDiv: number;
  timeOffset: number;
  /** Above it an input counts as high. */
  logicLevel: number;
  lanes: 'connected' | 'all';
  triggerType: 'edge' | 'pulse' | 'pattern' | 'serial';
  triggerSource: InputId;
  triggerSlope: Slope;
  triggerPolarity: Polarity;
  triggerWhen: 'longer' | 'shorter' | 'equal';
  triggerTime: number;
  /** How long a pattern has to stay. */
  patternTime: number;
  triggerMode: 'auto' | 'normal';
  decodeSource: InputId;
  decodeData: InputId;
  numberOn: boolean;
  numberFrom: InputId;
  numberBits: string;
  numberFormat: 'decimal' | 'hex' | 'binary';
  cursors: boolean;
  /** In divisions from the middle of the screen. */
  cursorA: number;
  cursorB: number;
  /** What the pattern trigger wants of each input. */
  pattern: Wanted[];
  /** Whether the clip of each input is on something. */
  connected: boolean[];
  grounded: boolean;
}

export const logicValues = (part: Part): Record<string, ParamValue> =>
  withKnownEvent(effectiveParams(logicAnalyzer, part));

export function readLogic(part: Part): LogicParams {
  const raw = logicValues(part);
  const touches = (terminal: string) => part.leads?.[terminal]?.on !== undefined;
  return {
    ...(raw as unknown as Omit<LogicParams, 'pattern' | 'connected' | 'grounded'>),
    pattern: INPUTS.map((id) => raw[`${id}Pattern`] as Wanted),
    connected: INPUTS.map(touches),
    grounded: touches('ground'),
  };
}

export const screenWidth = (p: LogicParams): number => p.secondsPerDiv * COLUMNS_ACROSS;

/** The inputs of the serial line. With a clock, that comes first. */
export const serialInputs = (p: LogicParams): InputId[] =>
  hasClock(p.decodeProtocol) ? [p.decodeSource, p.decodeData] : [p.decodeSource];

/** The inputs that make the number, lowest bit first. */
export function numberInputs(p: LogicParams): InputId[] {
  const first = inputIndex(p.numberFrom);
  return INPUTS.slice(first, first + Number(p.numberBits));
}

/** The inputs that decide when to draw. */
export function triggerInputs(p: LogicParams): InputId[] {
  if (p.triggerType === 'pattern') return INPUTS.filter((_, index) => p.pattern[index] !== 'x');
  return p.triggerType === 'serial' ? serialInputs(p) : [p.triggerSource];
}

/** The inputs with a lane on the screen: those in use, or all while there are none. */
export function shownInputs(p: LogicParams): InputId[] {
  if (p.lanes === 'all' || !p.connected.includes(true)) return INPUTS;
  return INPUTS.filter((_, index) => p.connected[index]);
}

/** Movement smaller than this around the logic level is noise. */
const HYSTERESIS = 0.1;

function trigger(p: LogicParams): ScopeTrigger {
  const [slope, polarity, level, time] = [
    p.triggerSlope,
    p.triggerPolarity,
    p.logicLevel,
    p.triggerTime,
  ];
  const width: TimeCondition =
    p.triggerWhen === 'equal'
      ? { is: 'between', min: time * 0.95, max: time * 1.05 }
      : { is: p.triggerWhen === 'longer' ? 'longerThan' : 'shorterThan', time };
  switch (p.triggerType) {
    case 'edge':
      return { type: 'edge', slope, level };
    case 'pulse':
      return { type: 'pulse', polarity, level, width };
    case 'pattern':
      // In volts above or below the logic level: see `pattern` in ScopeRequest.
      return { type: 'held', level: 0, time: p.patternTime };
    case 'serial':
      return { type: 'bus', wanted: wanted(p) };
  }
}

export function logicRequest(
  partId: string,
  p: LogicParams,
  run: RunState,
  columns: number,
): ScopeRequest {
  const shown = shownInputs(p);
  const line = (id: InputId | undefined): BusLine | null =>
    id ? { channel: inputIndex(id), level: p.logicLevel, hysteresis: HYSTERESIS } : null;
  const [first, second] = serialInputs(p);
  return {
    // A clip that hangs loose reads nothing, which costs nothing.
    inputs: INPUTS.map((id, index) =>
      p.connected[index]
        ? { kind: 'state', device: deviceId(partId, id), state: 'measured' }
        : null,
    ),
    channels: INPUTS.map((id) => ({ on: shown.includes(id), gain: 1 })),
    ...(p.triggerType === 'pattern' && {
      pattern: p.pattern.map((wants) =>
        wants === 'x' ? null : { high: wants === 'high', level: p.logicLevel, voltsPerDiv: 1 },
      ),
    }),
    math: null,
    spectrum: null,
    settings: {
      timePerDiv: p.secondsPerDiv,
      divisions: COLUMNS_ACROSS,
      triggerPosition: 0.5 - p.timeOffset / screenWidth(p),
      triggerChannel: inputIndex(p.triggerSource),
      trigger: trigger(p),
      bus: usesBus(p) ? { protocol: protocol(p), lines: [line(first), line(second)] } : null,
      hysteresis: HYSTERESIS,
      holdoff: 0,
      mode:
        run.armedAt === null ? { mode: p.triggerMode } : { mode: 'single', armedAt: run.armedAt },
      forcedAt: run.forcedAt,
      stoppedAt: run.stoppedAt,
      sweeps: 1,
      columns,
    },
  };
}
