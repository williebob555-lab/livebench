//! Sound in and out of the simulation.
//!
//! ```text
//! microphone ─► InputCapture ═ring═► InputPort ─► simulation
//! file ───────► Clip ────────────────────────────► simulation
//! simulation ─► OutputPort ═ring═► OutputRenderer ─► Protection ─► speaker
//! ```
//!
//! [`AudioSystem`] opens devices and keeps them running. The two ports belong
//! to the simulation thread. This crate knows nothing about circuits: a source
//! is a voltage, and the session decides which part it comes from.

pub mod backend;
pub mod clip;
pub mod dsp;
pub mod hardware;
pub mod input;
pub mod library;
pub mod output;
pub mod protect;
pub mod resample;
pub mod system;
pub mod tone;

pub use backend::{AudioProblem, DeviceInfo, DeviceKind, Devices, ProblemCode};
pub use clip::{Clip, ClipError, ClipInfo};
pub use hardware::Hardware;
pub use input::{InputFrame, InputPort};
pub use library::{ClipLibrary, ClipState};
pub use output::{Demand, Hold, MAX_SOURCES, OutputPort, Route, Side, SourceFrame};
pub use protect::SafetyLevel;
pub use system::{
    AudioLevels, AudioSettings, AudioStatus, AudioSystem, DeviceChoice, Latency, StreamState,
    StreamStatus,
};
