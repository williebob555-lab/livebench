import type { AudioCommands } from './audio.ts';
import type { Netlist } from './netlist.ts';
import type { ScopeRequest } from './scope.ts';
import type { Trial, TrialReport } from './trial.ts';

export type Direction = 'forward' | 'backward';

export type StepUnit =
  { kind: 'solver' } | { kind: 'duration'; seconds: number } | { kind: 'event' };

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
    result: { deviceReadings: string[][] };
  };
  'circuit.unload': { args: Record<string, never>; result: null };
  'circuit.setParam': {
    args: { device: string; param: string; value: number | string | boolean };
    result: null;
  };
  'transport.play': { args: { direction: Direction; speed: number }; result: null };
  'transport.pause': { args: Record<string, never>; result: null };
  'transport.step': { args: { direction: Direction; unit: StepUnit }; result: null };
  'transport.seek': { args: { time: number }; result: null };
  'taps.set': { args: { taps: Tap[] }; result: null };
  /** Replaces all scope screens. Frames after the result hold them in this order. */
  'scopes.set': { args: { scopes: ScopeRequest[] }; result: null };
  /** Tests a circuit in simulations of its own. The live circuit is not affected. */
  'trial.run': { args: Trial; result: TrialReport };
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
