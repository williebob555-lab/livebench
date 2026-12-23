//! A component tester: finds out what is plugged into its three contacts.
//!
//! It works like the small testers built around a microcontroller. Every contact can be left open
//! or tied to 0 V or 5 V, directly or through a resistor, and the voltages that follow tell the
//! rest. It never looks at the circuit's description, so it can be fooled like a real one. The
//! measurements run in simulations of their own, and the live bench does not notice them. The
//! messages are described in `packages/protocol/src/tester.ts`.

mod identify;
mod rig;

use bench_engine::{Condition, Net, Netlist};
use rig::Rig;
use serde::{Deserialize, Serialize};

/// A contact of the socket, from 1 to 3.
pub type Contact = u8;

#[derive(Clone, Debug, Deserialize)]
pub struct Request {
    pub netlist: Netlist,
    /// The net at contacts 1, 2 and 3, or null where nothing is plugged in.
    pub contacts: [Option<Net>; 3],
}

#[derive(Clone, Debug, PartialEq, Serialize)]
pub struct Report {
    /// How long a real tester takes for this.
    pub seconds: f64,
    pub finding: Finding,
}

#[derive(Clone, Debug, PartialEq, Serialize)]
#[serde(tag = "kind", rename_all = "camelCase", rename_all_fields = "camelCase")]
pub enum Finding {
    /// Nothing there, or nothing it can make sense of.
    Unknown,
    /// There is a voltage before the test has begun.
    Cell {
        plus: Contact,
        minus: Contact,
        volts: f64,
    },
    /// One resistor, or two with a contact in common.
    Resistors {
        resistors: Vec<Resistor>,
    },
    Inductor {
        contacts: [Contact; 2],
        henries: f64,
        ohms: f64,
    },
    /// `esr` is left out for small capacitors, where it cannot be measured.
    Capacitor {
        contacts: [Contact; 2],
        farads: f64,
        esr: Option<f64>,
    },
    Diodes {
        diodes: Vec<Diode>,
    },
    /// `volts` is the voltage from base to emitter, without sign.
    Bipolar {
        npn: bool,
        base: Contact,
        collector: Contact,
        emitter: Contact,
        gain: f64,
        volts: f64,
    },
    /// `threshold` has the sign it has on the data sheet. `diode` is the voltage of the diode
    /// between drain and source.
    Mosfet {
        n_channel: bool,
        gate: Contact,
        drain: Contact,
        source: Contact,
        threshold: f64,
        farads: f64,
        diode: Option<f64>,
    },
    /// The current it lets through at the voltage from gate to source that a small resistor in its
    /// source produces.
    Jfet {
        n_channel: bool,
        gate: Contact,
        drain: Contact,
        source: Contact,
        amps: f64,
        gate_volts: f64,
    },
}

#[derive(Clone, Copy, Debug, PartialEq, Serialize)]
pub struct Resistor {
    pub contacts: [Contact; 2],
    pub ohms: f64,
}

#[derive(Clone, Copy, Debug, PartialEq, Serialize)]
pub struct Diode {
    pub anode: Contact,
    pub cathode: Contact,
    pub volts: f64,
    /// Measured in reverse, without a voltage across it at first.
    pub farads: f64,
}

/// `condition` tells which parts are broken, so that the tester finds what is left of them.
pub fn test(request: &Request, condition: &Condition) -> Report {
    let rig = Rig::new(request, condition);
    // A circuit that cannot be solved is one that the tester cannot make sense of.
    let finding = identify::identify(&rig).unwrap_or(Finding::Unknown);
    let charging = match finding {
        Finding::Capacitor { farads, .. } => 42.0 * farads,
        _ => 0.0,
    };
    Report { seconds: 1.8 + charging, finding }
}
