import type { Netlist } from './netlist.ts';

/**
 * A component tester finds out what is plugged into its three contacts, in simulations of its own.
 * Carried out by crates/bench-tester.
 */
export interface TesterRequest {
  /** The whole circuit. It finds out by itself what its contacts reach. */
  netlist: Netlist;
  /** The nets at contacts 1, 2 and 3. Null where there is none. */
  contacts: [number | null, number | null, number | null];
}

export type TesterContact = 1 | 2 | 3;

export interface TesterReport {
  /** How long a real tester takes for this. */
  seconds: number;
  finding: TesterFinding;
}

export interface TesterDiode {
  anode: TesterContact;
  cathode: TesterContact;
  /** At about 6 mA. */
  volts: number;
  /** 0 if it could not be measured. */
  farads: number;
}

export type TesterFinding =
  /** Nothing there, or nothing it can make sense of. */
  | { kind: 'unknown' }
  /** There is a voltage before the test has begun. */
  | { kind: 'cell'; plus: TesterContact; minus: TesterContact; volts: number }
  /** One resistor, or two with a contact in common. */
  | {
      kind: 'resistors';
      resistors: { contacts: [TesterContact, TesterContact]; ohms: number }[];
    }
  | {
      kind: 'inductor';
      contacts: [TesterContact, TesterContact];
      henries: number;
      ohms: number;
    }
  | {
      kind: 'capacitor';
      contacts: [TesterContact, TesterContact];
      farads: number;
      /** Null for small capacitors, where it cannot be measured. */
      esr: number | null;
    }
  | { kind: 'diodes'; diodes: TesterDiode[] }
  | {
      kind: 'bipolar';
      npn: boolean;
      base: TesterContact;
      collector: TesterContact;
      emitter: TesterContact;
      gain: number;
      /** From base to emitter, without sign. */
      volts: number;
    }
  | {
      kind: 'mosfet';
      nChannel: boolean;
      gate: TesterContact;
      drain: TesterContact;
      source: TesterContact;
      /** With the sign it has on the data sheet. */
      threshold: number;
      /** At the gate. */
      farads: number;
      /** The voltage of the diode between drain and source, if there is one. */
      diode: number | null;
    }
  | {
      kind: 'jfet';
      nChannel: boolean;
      gate: TesterContact;
      drain: TesterContact;
      source: TesterContact;
      /** What it lets through while a small resistor in its source produces `gateVolts`. */
      amps: number;
      gateVolts: number;
    };
