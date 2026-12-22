//! The parts this engine knows, described as data and built from primitives.

use crate::spec::ModelSpec;

mod audio;
mod diodes;
mod integrated;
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
