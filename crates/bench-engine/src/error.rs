//! Errors and warnings as data, so a caller can point at the cause.

use crate::netlist::Net;
use serde::Serialize;
use std::fmt;

#[derive(Clone, Debug, PartialEq, Serialize)]
#[serde(tag = "code", rename_all = "snake_case")]
pub enum EngineError {
    DuplicateDevice {
        device: String,
    },
    UnknownDevice {
        device: String,
    },
    UnknownModel {
        device: String,
        model: String,
    },
    UnknownPreset {
        device: String,
        model: String,
        preset: String,
    },
    UnknownParameter {
        device: String,
        parameter: String,
    },
    UnknownTerminal {
        device: String,
        terminal: usize,
    },
    UnknownState {
        device: String,
        state: String,
    },
    UnknownNet {
        net: Net,
    },
    UnknownSignal,
    /// The device is not an audio input or output.
    NotAPort {
        device: String,
    },
    WrongTerminalCount {
        device: String,
        expected: usize,
        given: usize,
    },
    ParameterOutOfRange {
        device: String,
        parameter: String,
        value: f64,
        min: f64,
        max: f64,
    },
    InvalidTimeStep {
        value: f64,
    },
    /// The circuit does not determine these voltages or currents.
    Undetermined {
        nets: Vec<Net>,
        devices: Vec<String>,
    },
    /// No solution was found, even with the smallest time step.
    NoConvergence {
        time: f64,
        nets: Vec<Net>,
        devices: Vec<String>,
    },
}

impl fmt::Display for EngineError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        use EngineError::*;
        match self {
            DuplicateDevice { device } => write!(f, "two devices are called {device}"),
            UnknownDevice { device } => write!(f, "there is no device called {device}"),
            UnknownModel { device, model } => write!(f, "{device}: no model is called {model}"),
            UnknownPreset { device, model, preset } => {
                write!(f, "{device}: {model} has no preset {preset}")
            }
            UnknownParameter { device, parameter } => {
                write!(f, "{device} has no parameter {parameter}")
            }
            UnknownTerminal { device, terminal } => {
                write!(f, "{device} has no terminal {terminal}")
            }
            UnknownState { device, state } => write!(f, "{device} has no state {state}"),
            UnknownNet { net } => write!(f, "nothing is connected to net {net}"),
            UnknownSignal => write!(f, "that signal is not being recorded"),
            NotAPort { device } => write!(f, "{device} is not an audio port"),
            WrongTerminalCount { device, expected, given } => {
                write!(f, "{device} needs {expected} connections but has {given}")
            }
            ParameterOutOfRange { device, parameter, value, min, max } => {
                write!(f, "{device}: {parameter} is {value}, outside {min} to {max}")
            }
            InvalidTimeStep { value } => write!(f, "{value} s is not a usable time step"),
            Undetermined { nets, devices } => {
                write!(f, "the circuit does not determine nets {nets:?} (devices {devices:?})")
            }
            NoConvergence { time, nets, devices } => {
                write!(f, "no solution at {time} s around nets {nets:?} (devices {devices:?})")
            }
        }
    }
}
impl std::error::Error for EngineError {}

/// Something worth telling the user that does not stop the simulation.
#[derive(Clone, Debug, PartialEq, Serialize)]
#[serde(tag = "code", rename_all = "snake_case")]
pub enum Warning {
    /// These nets have no path to ground, so voltages there are measured from
    /// `reference` instead.
    NoGround { nets: Vec<Net>, reference: Net },
}
