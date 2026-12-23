//! Oscilloscope mathematics for LiveBench.
//!
//! This crate turns full-resolution simulation history into what an
//! oscilloscope shows. It has no threads, clocks or I/O.
//!
//! The screen is a function of *simulated* time. Rewinding the bench and asking
//! for a frame returns the screen as it was at that moment, because everything
//! is derived from the retained waveform and the trigger times found in it.
//!
//! * [`source`]: how waveforms are read.
//! * [`front_end`]: the limits of a real input: bandwidth, noise and resolution.
//! * [`mask`]: pass/fail testing.
//! * [`trigger`]: finding trigger events.
//! * [`video`]: finding lines and fields in video signals.
//! * [`sweep`]: reducing a stretch of waveform to screen columns.
//! * [`measure`]: automatic measurements, with where on the waveform each was taken.
//! * [`spectrum`]: spectrum, harmonics and distortion.
//! * [`scope`]: which sweeps are on the screen at a given moment.
//! * [`view`]: a complete screen for the user interface, as bytes.

pub mod bus;
pub mod front_end;
pub mod mask;
pub mod measure;
pub mod scope;
pub mod source;
pub mod spectrum;
pub mod sweep;
pub mod trigger;
pub mod video;
pub mod view;

pub use bus::{
    Bus, BusLine, BusSettings, Fault, Masked, Parity, Protocol, Symbol, SymbolKind, Wanted,
};
pub use front_end::{FrontEnd, Limited, Sampling};
pub use mask::{MaskTest, Tally};
pub use measure::{Measurements, measure, phase_degrees};
pub use scope::{Acquisition, Averaged, Mode, Scope, ScopeFrame, ScopeSettings, Status, Sweep};
pub use source::{MathOp, Record, Source};
pub use spectrum::{Spectrum, SpectrumSettings, Window, spectrum};
pub use trigger::{Condition, Detector, Polarity, Slope, TriggerKind};
pub use video::{VideoPoint, VideoStandard};
pub use view::{ChannelInput, FrequencyRequest, MathInput, PatternInput, ScopeRequest, ScopeView};
