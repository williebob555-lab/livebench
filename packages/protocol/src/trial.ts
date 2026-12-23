import type { Netlist } from './netlist.ts';

/**
 * A trial runs a circuit in simulations of its own, apart from the live bench, and measures it.
 * Carried out by crates/bench-trial.
 */
export interface Trial {
  netlist: Netlist;
  runs: TrialRun[];
}

/** One test: set the knobs, switch on, wait, then measure for a while. */
export interface TrialRun {
  id: string;
  set: { device: string; param: string; value: number | boolean }[];
  /** 'settled' starts as if the circuit had been on for a long time. */
  begin: 'power_on' | 'settled';
  /** Seconds to wait before measuring. Parts can already fail in this time. */
  settle: number;
  /** Seconds to measure for. */
  window: number;
  /**
   * What somebody does at the bench meanwhile, such as pressing a button. `at` is in seconds after
   * the power comes on.
   */
  actions: { at: number; device: string; param: string; value: number | boolean }[];
  measures: ({ id: string } & TrialQuantity)[];
}

export type TrialSignal =
  | { kind: 'voltage'; plus: number; minus: number }
  | { kind: 'current'; device: string; terminal: number }
  | { kind: 'power'; device: string }
  | { kind: 'state'; device: string; state: string };

/** Generic over how a signal is named, because challenges use terminals instead of nets. */
export type SignalQuantity<Signal> =
  | { quantity: 'mean' | 'min' | 'max' | 'peak_to_peak' | 'ac_rms'; signal: Signal }
  /** Amplitude of `output` over amplitude of `input` at one frequency. */
  | { quantity: 'gain'; input: Signal; output: Signal; frequency: number }
  /** Harmonics 2 to 20 together, relative to the fundamental. */
  | { quantity: 'distortion'; signal: Signal; frequency: number }
  /** Seconds from the start of the window until the signal first reaches a level. */
  | { quantity: 'time_to_reach'; signal: Signal; level: number }
  /** How often per second the signal rises through a level. Null if it does so less than twice. */
  | { quantity: 'frequency'; signal: Signal; level: number };

export type TrialQuantity =
  | SignalQuantity<TrialSignal>
  /** Gain for small signals from a source device to a pair of nets. */
  | { quantity: 'response'; source: string; plus: number; minus: number; frequency: number };

export interface TrialReport {
  runs: TrialRunReport[];
}

export interface TrialRunReport {
  id: string;
  /** Null where the quantity does not exist, such as the distortion of silence. */
  values: Record<string, number | null>;
  /** Parts destroyed in this run, first one first. */
  failures: TrialFailure[];
  /** Parts that lasted for the test, but would not if the circuit stayed on. */
  worn: TrialFailure[];
  /** Why the run could not be finished. */
  error: { code: string; message: string; devices?: string[]; device?: string } | null;
}

export interface TrialFailure {
  device: string;
  cause:
    | 'overheated'
    | 'over_voltage'
    | 'reverse_voltage'
    | 'over_current'
    | 'over_travel'
    | 'over_drive'
    | 'blown';
  time: number;
  /** The measured quantity and its limit, in the unit of the rating. */
  value: number;
  limit: number;
  /** What the part is rated for in lasting use. Short surges may go beyond it, up to `limit`. */
  rated: number;
}
