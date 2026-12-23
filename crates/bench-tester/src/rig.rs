//! The electrical side of the tester: what its contacts can do.

use crate::Request;
use bench_engine::{Condition, Config, EngineError, GROUND, Net, Netlist, Simulation, Start};
use std::collections::HashSet;

/// The tester's own supply, in volts.
pub const SUPPLY: f64 = 5.0;
/// The two resistors that every contact has, in ohms.
pub const LOW: f64 = 680.0;
pub const HIGH: f64 = 470e3;
/// What an output of the microcontroller has inside when it is tied to 0 V and to 5 V.
pub const PIN_DOWN: f64 = 19.0;
pub const PIN_UP: f64 = 22.0;

/// Solver steps in one look at something that changes.
const STEPS: usize = 400;

/// What one contact is tied to.
#[derive(Clone, Copy, Debug, PartialEq)]
pub enum Tie {
    Open,
    To { volts: f64, ohms: f64 },
}
impl Tie {
    pub const DOWN: Tie = Tie::To { volts: 0.0, ohms: PIN_DOWN };
    pub const UP: Tie = Tie::To { volts: SUPPLY, ohms: PIN_UP };
    pub fn down(ohms: f64) -> Tie {
        Tie::To { volts: 0.0, ohms }
    }
    pub fn up(ohms: f64) -> Tie {
        Tie::To { volts: SUPPLY, ohms }
    }
}

/// How the three contacts are tied, by index.
pub type Ties = [Tie; 3];

/// The voltages at the contacts at one moment.
#[derive(Clone, Copy, Debug)]
pub struct Reading {
    ties: Ties,
    pub volts: [f64; 3],
}
impl Reading {
    /// Current out of the tester into the part.
    pub fn amps(&self, contact: usize) -> f64 {
        match self.ties[contact] {
            Tie::Open => 0.0,
            Tie::To { volts, ohms } => (volts - self.volts[contact]) / ohms,
        }
    }
    pub fn across(&self, from: usize, to: usize) -> f64 {
        self.volts[from] - self.volts[to]
    }
}

pub struct Rig<'a> {
    /// Everything that is connected to the contacts, floating.
    parts: Netlist,
    nets: [Net; 3],
    condition: &'a Condition,
}

impl<'a> Rig<'a> {
    pub fn new(request: &Request, condition: &'a Condition) -> Self {
        let highest = request.netlist.devices.iter().flat_map(|d| &d.nets).copied().max();
        let free = highest.unwrap_or(0) + 1;
        // The bench's ground is a net like any other for a tester that runs on a battery.
        let floating = |net: Net| if net == GROUND { free } else { net };
        let mut parts = connected(&request.netlist, &request.contacts);
        for net in parts.devices.iter_mut().flat_map(|d| &mut d.nets) {
            *net = floating(*net);
        }
        let nets = [0, 1, 2].map(|i| match request.contacts[i] {
            Some(net) => floating(net),
            None => free + 1 + i as Net,
        });
        Self { parts, nets, condition }
    }

    fn start(&self, ties: Ties, start: Start, max_step: f64) -> Result<Simulation, EngineError> {
        let mut netlist = self.parts.clone();
        for (i, tie) in ties.into_iter().enumerate() {
            let nets = [self.nets[i], GROUND];
            netlist = match tie {
                // Something has to be there for the voltage to be readable.
                Tie::Open => {
                    netlist.with(&format!("tester:{i}"), "resistor", &nets, &[("resistance", 1e12)])
                }
                Tie::To { volts, ohms } => netlist.with(
                    &format!("tester:{i}"),
                    "voltage_source",
                    &nets,
                    &[("voltage", volts), ("resistance", ohms)],
                ),
            };
        }
        let config = Config {
            max_step,
            start,
            fragile: false,
            heating: false,
            noise: false,
            history_bytes: 1 << 20,
            ..Config::default()
        };
        Simulation::with_condition(&netlist, config, self.condition)
    }

    fn read(&self, sim: &Simulation, ties: Ties) -> Result<Reading, EngineError> {
        let mut volts = [0.0; 3];
        for (volts, net) in volts.iter_mut().zip(self.nets) {
            *volts = sim.voltage(net)?;
        }
        Ok(Reading { ties, volts })
    }

    /// The voltages once nothing changes any more.
    pub fn settle(&self, ties: Ties) -> Result<Reading, EngineError> {
        let sim = self.start(ties, Start::Settled, 1e-5)?;
        self.read(&sim, ties)
    }

    /// The readings after the discharged part is tied like this, at regular times until `window`.
    pub fn watch(&self, ties: Ties, window: f64) -> Result<Vec<(f64, Reading)>, EngineError> {
        let step = window / STEPS as f64;
        let mut sim = self.start(ties, Start::PowerOn, step)?;
        (1..=STEPS)
            .map(|i| {
                sim.advance_until(i as f64 * step, 100_000)?;
                Ok((sim.time(), self.read(&sim, ties)?))
            })
            .collect()
    }
}

/// The devices that a current from the contacts can reach.
fn connected(netlist: &Netlist, contacts: &[Option<Net>; 3]) -> Netlist {
    let mut nets: HashSet<Net> = contacts.iter().flatten().copied().collect();
    loop {
        let before = nets.len();
        for device in &netlist.devices {
            if device.nets.iter().any(|net| nets.contains(net)) {
                nets.extend(&device.nets);
            }
        }
        if nets.len() == before {
            break;
        }
    }
    let reached = |d: &&bench_engine::Device| d.nets.iter().any(|net| nets.contains(net));
    Netlist { devices: netlist.devices.iter().filter(reached).cloned().collect() }
}
