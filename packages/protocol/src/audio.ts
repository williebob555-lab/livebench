/** Sound devices, levels and files. Mirrors the serialised types of `crates/bench-audio`. */

export type DeviceKind =
  'speakers' | 'headphones' | 'headset' | 'microphone' | 'line' | 'digital' | 'unknown';

export interface AudioDevice {
  /** Stable across restarts, and the only thing to compare. */
  id: string;
  name: string;
  kind: DeviceKind;
  isDefault: boolean;
  channels: number;
  sampleRate: number;
}

export interface AudioProblem {
  code:
    | 'noDevice'
    | 'deviceLost'
    | 'deviceBusy'
    | 'permissionDenied'
    | 'unsupported'
    | 'audioServiceMissing'
    | 'other';
  /** Ready to show, with what to do about it. */
  message: string;
}

/** The system's default device when `id` is null. `name` names it while it is unplugged. */
export interface DeviceChoice {
  id: string | null;
  name: string | null;
}

/** Limits the output, whatever the circuit does: peak and sustained level in dBFS. */
export const SAFETY_LIMITS = {
  gentle: { ceiling: -12, sustained: -26 },
  standard: { ceiling: -6, sustained: -20 },
  fullRange: { ceiling: -1, sustained: -12 },
} as const;
export type SafetyLevel = keyof typeof SAFETY_LIMITS;

export type AudioLatency = 'low' | 'balanced' | 'safe';

/** From here down, the volume is silence. */
export const SILENT_DB = -60;

export interface AudioSettings {
  output: DeviceChoice;
  input: DeviceChoice;
  /** From SILENT_DB to 0. */
  volumeDb: number;
  muted: boolean;
  safety: SafetyLevel;
  latency: AudioLatency;
  /** The microphone opens only when this is on and something needs it. */
  inputAllowed: boolean;
  inputGainDb: number;
}

export const DEFAULT_AUDIO_SETTINGS: AudioSettings = {
  output: { id: null, name: null },
  input: { id: null, name: null },
  volumeDb: -20,
  muted: false,
  safety: 'standard',
  latency: 'balanced',
  inputAllowed: false,
  inputGainDb: 0,
};

export interface StreamStatus {
  /** 'off' means that nothing needs the device now. */
  state: 'off' | 'running' | 'failed';
  device: AudioDevice | null;
  sampleRate: number;
  /** The chosen device is missing and `device` stands in for it. */
  substitute: boolean;
  problem: AudioProblem | null;
}

/** Why the output is silent although it is not muted. `audio.resume` ends it. */
export type AudioHold = 'feedback' | 'deviceChanged';

export interface AudioStatus {
  /** Changes whenever anything else here does. */
  revision: number;
  devices: { outputs: AudioDevice[]; inputs: AudioDevice[] };
  output: StreamStatus;
  input: StreamStatus;
  hold: AudioHold | null;
  /** A live microphone can probably hear the output. */
  feedbackRisk: boolean;
}

/** Left and right. */
export type Stereo = [number, number];

/** Levels since the previous request. Linear, relative to full scale. */
export interface AudioLevels {
  output: {
    peak: Stereo;
    rms: Stereo;
    /** Smallest gain of the protection: 1 when it did nothing. */
    reduction: number;
    /** DC that was removed, before volume. */
    dc: Stereo;
    /**
     * Peak of each speaker output before volume, 1 being its full-scale voltage. In the order of
     * their devices in the netlist, at most eight. Without any, those of loudspeaker drivers.
     */
    sourcePeak: number[];
  };
  input: { peak: Stereo; rms: Stereo; clipped: boolean };
  /** The input repeats its last two seconds, because time is not at normal speed. */
  inputHolding: boolean;
  /** Counters since the start. */
  underruns: number;
  interruptions: number;
  faults: number;
  driftPpm: number;
  hold: AudioHold | null;
}

export type AudioClip =
  | { state: 'loading' }
  | {
      state: 'ready';
      info: { seconds: number; channels: number; sampleRate: number; peak: number };
      /** Lowest and highest value per column. */
      overview: [number, number][];
    }
  | { state: 'failed'; code: string; message: string };

type None = Record<string, never>;

export interface AudioCommands {
  'audio.configure': { args: AudioSettings; result: null };
  'audio.status': { args: None; result: AudioStatus };
  /** Starts the next measurement, so only one place may ask. */
  'audio.levels': { args: None; result: AudioLevels };
  /** Keeps the microphone open to show its level, without any circuit. */
  'audio.monitorInput': { args: { on: boolean }; result: null };
  /** Two short notes, left then right, at the current volume. */
  'audio.testSound': { args: None; result: null };
  'audio.resume': { args: None; result: null };
  'audio.refresh': { args: None; result: null };
  /** Answers at once. Ask again while it is loading, or to retry after a failure. */
  'audio.clip': { args: { path: string; columns: number }; result: AudioClip };
}
