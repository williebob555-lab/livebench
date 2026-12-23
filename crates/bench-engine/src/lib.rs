//! A circuit simulator whose time runs both ways.
//!
//! [`Simulation`] is built from a [`Netlist`], advances only when asked, and can
//! return to any moment of its history. Replaying from there gives bit-identical
//! results, because a step depends on nothing but the [`State`] it starts from
//! and on recorded inputs.
//!
//! The library has no threads, clocks, files or audio devices.
//!
//! ```
//! use bench_engine::{Config, Netlist, Simulation};
//!
//! let circuit = Netlist::new()
//!     .with("V1", "voltage_source", &[1, 0], &[("voltage", 5.0)])
//!     .with("R1", "resistor", &[1, 2], &[("resistance", 1e3)])
//!     .with("C1", "capacitor", &[2, 0], &[("capacitance", 1e-6)]);
//! let mut sim = Simulation::new(&circuit, Config::default())?;
//! sim.advance(1e-3)?; // one time constant
//! assert!((sim.voltage(2)? - 3.16).abs() < 0.01);
//! sim.rewind(0.5e-3)?;
//! assert!((sim.voltage(2)? - 1.97).abs() < 0.01);
//! # Ok::<(), bench_engine::EngineError>(())
//! ```

// Index loops over parallel arrays mirror the equations they implement.
#![allow(clippy::needless_range_loop)]

mod ac;
mod circuit;
mod devices;
mod dual;
mod error;
mod explain;
mod history;
mod lanes;
mod lu;
mod models;
mod netlist;
mod noise;
mod resample;
mod resonator;
mod sim;
mod solver;
mod spec;
mod state;
mod wave;

pub use ac::Response;
pub use circuit::{Cause, DeviceLayout, Layout};
pub use error::{EngineError, Warning};
pub use explain::Explanation;
pub use history::{Pin, Signal, SignalId};
pub use models::{find as model, models};
pub use netlist::{Device, GROUND, Net, Netlist, Value};
pub use sim::{Condition, Config, Progress, Simulation, Start, Wear};
pub use solver::{StepEvents, Tolerances};
pub use spec::{
    COMMON_STATES, Change, ModelSpec, Param, Preset, Role, Spread, StateInfo, Terminal,
};
pub use state::{Failure, State};
pub use wave::SHAPES;
