/** The engine's input: a circuit reduced to devices joined by numbered nets. Net 0 is ground. */
export interface Netlist {
  devices: NetlistDevice[];
}

export interface NetlistDevice {
  /** The part's id in the circuit document, so results and errors can point back at it. */
  id: string;
  /** Engine model, for example 'resistor'. */
  model: string;
  /** A real part whose values fill in what `params` leaves out, for example '2N3904'. */
  preset: string | null;
  /** Net per terminal, in the model's terminal order. */
  nets: number[];
  params: Record<string, number | string | boolean>;
  /** For sound parts: what the session joins them to. The engine never sees it. */
  sound?: Sound | undefined;
}

export type SoundSide = 'left' | 'right' | 'both';

export type Sound =
  /** The computer's microphone or line input. */
  | { kind: 'input'; side: SoundSide }
  /** Begins when it is chosen, and follows simulated time like tape. An empty path is silent. */
  | { kind: 'file'; path: string; side: SoundSide; repeat: boolean }
  | { kind: 'output'; side: SoundSide; muted: boolean };
