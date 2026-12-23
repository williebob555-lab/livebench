import type { AudioCommands } from './audio.ts';
import type { Netlist } from './netlist.ts';
import type { ScopeRequest } from './scope.ts';
import type { TesterReport, TesterRequest } from './tester.ts';
import type { Trial, TrialReport } from './trial.ts';

export type Direction = 'forward' | 'backward';

export type StepUnit =
  | { kind: 'solver' }
  | { kind: 'duration'; seconds: number }
  /** To the next whole multiple of `spacing` seconds, as the marks of a ruler are. */
  | { kind: 'mark'; spacing: number }
  | { kind: 'event' };

/**
 * What a tap measures: the voltage between two nets, the current into a device terminal, or a named
 * state of a device, such as the voltage behind a scope's probe.
 */
export type TapSource =
  | { kind: 'voltage'; positive: number; negative: number }
  | { kind: 'current'; device: string; terminal: number }
  | { kind: 'state'; device: string; state: string };

export interface Tap {
  id: string;
  source: TapSource;
  /** Length of the time window, in simulated seconds. */
  window: number;
  /** Number of min/max columns across the window. */
  columns: number;
}

/** Why a part failed, ready to show. */
export interface Failure {
  device: string;
  cause:
    | 'overheated'
    | 'over_voltage'
    | 'reverse_voltage'
    | 'over_current'
    | 'over_travel'
    | 'over_drive'
    | 'blown';
  /** Simulated time at which it failed. */
  time: number;
  /** The measured quantity and its limit, in the unit of the rating. */
  value: number;
  limit: number;
  /** What the part is rated for in lasting use. Short surges may go beyond it, up to `limit`. */
  rated: number;
  /** Heat it was producing, in watts. */
  power: number;
  explanation: { what: string; why: string; remedy: string };
}

export interface CircuitStatus {
  /** Why time stopped by itself, until something changes. */
  problem: { time: number; error: CoreError } | null;
  /** Parts that have failed by the moment shown, oldest first. */
  failures: Failure[];
  warnings: { code: 'no_ground'; nets: number[]; reference: number }[];
  /** Sound outputs beyond the eight that can play at once. */
  silentOutputs: string[];
  /** Recordings that play into the circuit, and the simulated time at which each begins. */
  recordings: { device: string; began: number }[];
}

export interface CoreInfo {
  version: string;
  target: string;
}

/** Everything the UI can ask of the core: argument type and result type per command. */
export interface CoreCommands extends AudioCommands {
  'core.info': { args: Record<string, never>; result: CoreInfo };
  /**
   * Replaces the circuit. With `keepState`, devices that exist before and after keep their charge,
   * current and temperature, so a running circuit can be edited.
   */
  'circuit.load': {
    args: { netlist: Netlist; keepState: boolean };
    /**
     * The names of the readings of every device, in the netlist's order: `current.0` and so on for
     * each terminal, `power`, `temperature`, `heat`, `stress`, `damage`, `failed`, then the states
     * of the model.
     */
    result: { deviceReadings: string[][] };
  };
  'circuit.unload': { args: Record<string, never>; result: null };
  'circuit.setParam': {
    args: { device: string; param: string; value: number | string | boolean };
    result: null;
  };
  /** Puts in a fresh part for a broken one. */
  'circuit.repair': { args: { device: string }; result: null };
  /**
   * Builds this and every later circuit from parts that stray from their printed values, as real
   * ones do. Every number is another draw of parts, and null stands for exact ones.
   */
  'circuit.setSpread': { args: { draw: number | null }; result: null };
  /**
   * What the parameters of a part that stray from their printed values really are at the shown time.
   * Empty while all parts are exact.
   */
  'circuit.realParams': { args: { device: string }; result: Record<string, number> };
  /** Ask again whenever a frame's `statusRevision` changes. */
  'circuit.status': { args: Record<string, never>; result: CircuitStatus };
  'transport.play': { args: { direction: Direction; speed: number }; result: null };
  'transport.pause': { args: Record<string, never>; result: null };
  'transport.step': { args: { direction: Direction; unit: StepUnit }; result: null };
  'transport.seek': { args: { time: number }; result: null };
  'taps.set': { args: { taps: Tap[] }; result: null };
  /** Replaces all scope screens. Frames after the result hold them in this order. */
  'scopes.set': { args: { scopes: ScopeRequest[] }; result: null };
  /** Tests a circuit in simulations of its own. The live circuit is not affected. */
  'trial.run': { args: Trial; result: TrialReport };
  /** Tests a part as it is now in the live circuit, which is not affected. */
  'tester.run': { args: TesterRequest; result: TesterReport };
}

export type CoreCommandName = keyof CoreCommands;
export type CoreArgs<C extends CoreCommandName> = CoreCommands[C]['args'];
export type CoreResult<C extends CoreCommandName> = CoreCommands[C]['result'];

/** A failure the UI can explain and, where possible, point at on the bench. */
export interface CoreError {
  code: string;
  message: string;
  devices: string[];
  nets: number[];
}

export type ToCore =
  { kind: 'request'; id: number; command: CoreCommandName; args: unknown } | { kind: 'frame' };

export type FromCore =
  | { kind: 'result'; id: number; value: unknown }
  | { kind: 'error'; id: number; error: CoreError }
  /** `data` is null while no circuit is loaded. */
  | { kind: 'frame'; data: ArrayBuffer | null };
