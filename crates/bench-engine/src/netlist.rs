//! The circuit description the engine is built from.

use serde::{Deserialize, Serialize};
use std::collections::BTreeMap;

/// A net number. All terminals carrying the same number are connected.
/// Net `0` is ground.
pub type Net = u32;

pub const GROUND: Net = 0;

#[derive(Clone, Debug, Default, PartialEq, Serialize, Deserialize)]
pub struct Netlist {
    pub devices: Vec<Device>,
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct Device {
    /// Unique, chosen by the caller, and used in every reading and error.
    pub id: String,
    /// One of the names in [`crate::models`].
    pub model: String,
    /// A real part's values, such as `"2N3904"`. `params` override it.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub preset: Option<String>,
    /// One net per terminal, in the model's terminal order.
    pub nets: Vec<Net>,
    /// SI units. Anything left out takes the preset's or model's default.
    #[serde(default)]
    pub params: BTreeMap<String, Value>,
}

/// A parameter value. Switches may be written as `true` / `false`.
#[derive(Clone, Copy, Debug, PartialEq, Serialize, Deserialize)]
#[serde(untagged)]
pub enum Value {
    Number(f64),
    Flag(bool),
}

impl Value {
    pub fn number(self) -> f64 {
        match self {
            Value::Number(v) => v,
            Value::Flag(b) => f64::from(u8::from(b)),
        }
    }
}
impl From<f64> for Value {
    fn from(v: f64) -> Self {
        Value::Number(v)
    }
}
impl From<bool> for Value {
    fn from(v: bool) -> Self {
        Value::Flag(v)
    }
}

impl Netlist {
    pub fn new() -> Self {
        Self::default()
    }

    /// Adds a device and returns the netlist, for building circuits in code.
    pub fn with(mut self, id: &str, model: &str, nets: &[Net], params: &[(&str, f64)]) -> Self {
        self.devices.push(Device {
            id: id.into(),
            model: model.into(),
            preset: None,
            nets: nets.to_vec(),
            params: params.iter().map(|&(k, v)| (k.to_string(), Value::Number(v))).collect(),
        });
        self
    }

    /// Like [`Netlist::with`], starting from a real part's values.
    pub fn with_part(
        self,
        id: &str,
        model: &str,
        preset: &str,
        nets: &[Net],
        params: &[(&str, f64)],
    ) -> Self {
        let mut s = self.with(id, model, nets, params);
        if let Some(d) = s.devices.last_mut() {
            d.preset = Some(preset.into());
        }
        s
    }

    pub fn device(&self, id: &str) -> Option<&Device> {
        self.devices.iter().find(|d| d.id == id)
    }
}
