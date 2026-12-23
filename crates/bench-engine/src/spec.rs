//! Self-description of the models, for building palettes and parameter forms.

use crate::circuit::Builder;
use serde::Serialize;

/// How a parameter behaves when it is changed while the circuit runs.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum Change {
    /// Glides to the new value over a few milliseconds, like turning a knob.
    Smooth,
    /// Jumps to the new value, like flipping a switch.
    Instant,
    /// Swaps the part for one with the new value, keeping its stored energy.
    Swap,
}

/// How far real parts stray from the value printed on them. Nearly all parts
/// lie within the limits given here, most of them well inside.
#[derive(Clone, Copy, Debug, PartialEq, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum Spread {
    /// Always exactly as stated.
    None,
    /// Up to this fraction above, and as many times below.
    Relative(f64),
    /// Up to as many percent as this other parameter says.
    Percent(&'static str),
    /// Up to as many units either way as this other parameter says.
    Within(&'static str),
}

#[derive(Clone, Copy, Debug, Serialize)]
pub struct Terminal {
    pub name: &'static str,
    pub about: &'static str,
    /// Number of the leg on the real chip, or 0 if the part has no numbered legs.
    #[serde(skip_serializing_if = "is_zero")]
    pub leg: u8,
    #[serde(skip_serializing_if = "Role::is_other")]
    pub role: Role,
}

/// What a terminal of a digital part is for.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum Role {
    Other,
    Input,
    Output,
    /// Input or output, depending on another input.
    Both,
    Supply,
    Ground,
}
impl Role {
    fn is_other(&self) -> bool {
        *self == Role::Other
    }
    /// Whether it only listens, so that it has no voltage of its own.
    pub(crate) fn listens(self) -> bool {
        matches!(self, Role::Input | Role::Both)
    }
}

fn is_zero(n: &u8) -> bool {
    *n == 0
}

#[derive(Clone, Copy, Debug, Serialize)]
pub struct Param {
    pub name: &'static str,
    /// SI unit, or empty for a plain number.
    pub unit: &'static str,
    pub default: f64,
    pub min: f64,
    pub max: f64,
    pub change: Change,
    pub spread: Spread,
    pub about: &'static str,
}
impl Param {
    pub(crate) const fn varies(self, spread: Spread) -> Param {
        Param { spread, ..self }
    }
}

#[derive(Clone, Copy, Debug, Serialize)]
pub struct StateInfo {
    pub name: &'static str,
    pub unit: &'static str,
    pub about: &'static str,
}

#[derive(Clone, Copy, Debug, Serialize)]
pub struct Preset {
    pub name: &'static str,
    pub about: &'static str,
    pub params: &'static [(&'static str, f64)],
}

#[derive(Clone, Copy, Debug, Serialize)]
pub struct ModelSpec {
    pub name: &'static str,
    pub about: &'static str,
    pub terminals: &'static [Terminal],
    pub params: &'static [Param],
    /// States specific to this model. Every device also has [`COMMON_STATES`],
    /// which come first in every reading.
    pub states: &'static [StateInfo],
    pub presets: &'static [Preset],
    #[serde(skip)]
    pub(crate) build: fn(&mut Builder),
}

/// States every device has, in this order, before the model's own.
pub const COMMON_STATES: &[StateInfo] = &[
    st("temperature", "°C", "Temperature of the hottest part inside the device."),
    st("heat", "W", "Power being turned into heat, averaged over 20 ms."),
    st("stress", "", "The worst rating in use, as a fraction of its limit. Above 1 is abuse."),
    st("damage", "", "Accumulated damage. The device fails at 1."),
    st("failed", "", "1 once the device has failed."),
];

pub(crate) const fn t(name: &'static str, about: &'static str) -> Terminal {
    leg(0, Role::Other, name, about)
}
pub(crate) const fn leg(leg: u8, role: Role, name: &'static str, about: &'static str) -> Terminal {
    Terminal { name, about, leg, role }
}
pub(crate) const fn st(name: &'static str, unit: &'static str, about: &'static str) -> StateInfo {
    StateInfo { name, unit, about }
}
const fn par(
    name: &'static str,
    unit: &'static str,
    default: f64,
    range: (f64, f64),
    change: Change,
    about: &'static str,
) -> Param {
    Param { name, unit, default, min: range.0, max: range.1, change, spread: Spread::None, about }
}
/// A fixed property of the part.
pub(crate) const fn fixed(
    name: &'static str,
    unit: &'static str,
    default: f64,
    range: (f64, f64),
    about: &'static str,
) -> Param {
    par(name, unit, default, range, Change::Swap, about)
}
/// How closely a part keeps to its value.
pub(crate) const fn tolerance(percent: f64) -> Param {
    fixed(
        "tolerance",
        "%",
        percent,
        (0.0, 90.0),
        "How far its value may stray from the one printed on it. Counts when tolerances are on.",
    )
}
/// A continuous control.
pub(crate) const fn knob(
    name: &'static str,
    unit: &'static str,
    default: f64,
    range: (f64, f64),
    about: &'static str,
) -> Param {
    par(name, unit, default, range, Change::Smooth, about)
}
/// A control that jumps.
pub(crate) const fn switch(
    name: &'static str,
    unit: &'static str,
    default: f64,
    range: (f64, f64),
    about: &'static str,
) -> Param {
    par(name, unit, default, range, Change::Instant, about)
}
pub(crate) const fn preset(
    name: &'static str,
    about: &'static str,
    params: &'static [(&'static str, f64)],
) -> Preset {
    Preset { name, about, params }
}

impl ModelSpec {
    pub fn param_index(&self, name: &str) -> Option<usize> {
        self.params.iter().position(|p| p.name == name)
    }
    pub fn preset(&self, name: &str) -> Option<&Preset> {
        self.presets.iter().find(|p| p.name == name)
    }
    /// Index of a state in the device's readings, counting the common ones.
    pub fn state_index(&self, name: &str) -> Option<usize> {
        COMMON_STATES.iter().chain(self.states).position(|s| s.name == name)
    }
    pub fn state_count(&self) -> usize {
        COMMON_STATES.len() + self.states.len()
    }
}
