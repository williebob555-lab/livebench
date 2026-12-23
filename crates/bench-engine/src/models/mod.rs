//! The parts this engine knows, described as data and built from primitives.

use crate::spec::ModelSpec;

mod audio;
mod chips;
mod diodes;
mod integrated;
mod logic;
mod logic_chips;
mod logic_io;
mod passive;
mod sources;
mod transistors;
mod tubes;

const GROUPS: &[&[ModelSpec]] = &[
    passive::MODELS,
    sources::MODELS,
    diodes::MODELS,
    transistors::MODELS,
    integrated::MODELS,
    chips::MODELS,
    logic::MODELS,
    logic_chips::MODELS,
    logic_io::MODELS,
    tubes::MODELS,
    audio::MODELS,
];

/// Every model, with its terminals, parameters, states and presets.
pub fn models() -> impl Iterator<Item = &'static ModelSpec> {
    GROUPS.iter().flat_map(|g| g.iter())
}

pub fn find(name: &str) -> Option<&'static ModelSpec> {
    models().find(|m| m.name == name)
}
