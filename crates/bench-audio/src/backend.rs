//! What the rest of the crate needs from an operating system's audio.

use serde::{Deserialize, Serialize};
use std::any::Any;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum DeviceKind {
    Speakers,
    Headphones,
    /// Headphones with a microphone.
    Headset,
    Microphone,
    Line,
    /// HDMI, DisplayPort or S/PDIF: a screen or a receiver.
    Digital,
    #[default]
    Unknown,
}

impl DeviceKind {
    /// True when a microphone in the same room can probably not hear it.
    pub fn is_worn(self) -> bool {
        matches!(self, Self::Headphones | Self::Headset)
    }
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DeviceInfo {
    /// Stable across restarts, and the only thing to compare.
    pub id: String,
    pub name: String,
    pub kind: DeviceKind,
    pub is_default: bool,
    pub channels: u16,
    pub sample_rate: u32,
}

#[derive(Debug, Clone, PartialEq, Eq, Default, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Devices {
    pub outputs: Vec<DeviceInfo>,
    pub inputs: Vec<DeviceInfo>,
}

/// A problem in words that a user can act on.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, thiserror::Error)]
#[serde(rename_all = "camelCase")]
#[error("{message}")]
pub struct AudioProblem {
    pub code: ProblemCode,
    pub message: String,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub enum ProblemCode {
    NoDevice,
    DeviceLost,
    DeviceBusy,
    PermissionDenied,
    Unsupported,
    AudioServiceMissing,
    Other,
}

impl AudioProblem {
    pub fn new(code: ProblemCode, message: impl Into<String>) -> Self {
        Self { code, message: message.into() }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct StreamFormat {
    pub sample_rate: u32,
    pub channels: usize,
}

pub type OutputCallback = Box<dyn FnMut(&mut [f32]) + Send>;
pub type InputCallback = Box<dyn FnMut(&[f32]) + Send>;
/// Called from any thread when a running stream has ended by itself.
pub type OnFailure = Box<dyn FnMut(AudioProblem) + Send>;

/// A running stream. Dropping `guard` stops it and drops its callback.
pub struct OpenStream {
    pub format: StreamFormat,
    pub guard: Box<dyn Any>,
}

/// Lives on one thread, which also owns its streams.
pub trait Backend {
    fn devices(&mut self) -> Result<Devices, AudioProblem>;

    /// Opens and starts a stream. `callback` may be asked for more than once
    /// when a first attempt fails; the earlier callback is dropped before.
    fn open_output(
        &mut self,
        id: &str,
        buffer_seconds: f32,
        callback: &mut dyn FnMut(StreamFormat) -> Option<OutputCallback>,
        failed: &dyn Fn() -> OnFailure,
    ) -> Result<OpenStream, AudioProblem>;

    fn open_input(
        &mut self,
        id: &str,
        buffer_seconds: f32,
        callback: &mut dyn FnMut(StreamFormat) -> Option<InputCallback>,
        failed: &dyn Fn() -> OnFailure,
    ) -> Result<OpenStream, AudioProblem>;
}
