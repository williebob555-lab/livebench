//! The hiss real parts make: thermal, shot and flicker noise.
//!
//! Each source is a random value at evenly spaced knots with straight lines
//! between them. Seen through the solver's steps that has a flat spectrum up to
//! half the knot rate. The values come from hashing the knot's number, and the
//! level and the slow part live in `State`, so a replay hears the same hiss.

use crate::circuit::{Read, View};
use crate::devices::KELVIN;
use crate::state::State;
use std::f64::consts::TAU;

const BOLTZMANN: f64 = 1.380_649e-23;
const ELECTRON: f64 = 1.602_176_634e-19;
/// Knots are not closer than this. Real circuits have stray capacitance that
/// keeps noise from growing with bandwidth forever; ideal ones do not.
const SPACING: f64 = 1e-6;

/// Slow components that add up to a 1/f spectrum, their lowest corner frequency
/// and the ratio between one corner and the next.
pub(crate) const SLOW: usize = 6;
const LOWEST: f64 = 2.0;
const RATIO: f64 = 6.0;

/// Resistances outside this range make no noise worth computing.
pub(crate) const AUDIBLE: std::ops::RangeInclusive<f64> = 1.0..=1e10;

/// Where a source acts.
#[derive(Clone, Copy, Debug)]
pub(crate) enum Place {
    /// A current from the first unknown to the second.
    Between(u32, u32),
    /// A voltage in series with a branch.
    Branch(u32),
}

/// Power per hertz of the flat part, in A² or V².
pub(crate) enum Density {
    /// Thermal noise of a conductor of a device.
    Conductor {
        index: usize,
        device: usize,
    },
    Measured(Read),
}

pub(crate) struct Source {
    pub place: Place,
    pub density: Density,
    /// Frequency below which noise rises as 1/f, with the position of its slow
    /// components, if it has any.
    pub flicker: Option<(f64, usize)>,
    pub seed: u64,
}

/// Thermal noise current of a conductance at `t` °C.
pub(crate) fn thermal(g: f64, t: f64) -> f64 {
    4.0 * BOLTZMANN * (t + KELVIN) * g
}
/// Noise of a current that arrives in single electrons.
pub(crate) fn shot(i: f64) -> f64 {
    2.0 * ELECTRON * i.abs()
}

pub(crate) fn hash(seed: u64, n: u64) -> u64 {
    let mut z = n
        .wrapping_mul(0x9E37_79B9_7F4A_7C15)
        .wrapping_add(seed.wrapping_mul(0xD1B5_4A32_D192_ED03));
    z = (z ^ (z >> 30)).wrapping_mul(0xBF58_476D_1CE4_E5B9);
    z = (z ^ (z >> 27)).wrapping_mul(0x94D0_49BB_1331_11EB);
    z ^ (z >> 31)
}

/// Hash of a name, for giving every part a seed of its own.
pub(crate) fn seed(name: &str) -> u64 {
    name.bytes()
        .fold(0xCBF2_9CE4_8422_2325, |h, b| (h ^ u64::from(b)).wrapping_mul(0x0000_0100_0000_01B3))
}

/// Part `i` of four of a hash, as a number spread evenly around zero with
/// variance 1.
fn even(h: u64, i: usize) -> f64 {
    (((h >> (16 * i)) & 0xFFFF) as f64 / 65535.0 - 0.5) * 12f64.sqrt()
}

/// Unit-variance value, close to a normal distribution.
pub(crate) fn bell(h: u64) -> f64 {
    0.5 * (0..4).map(|i| even(h, i)).sum::<f64>()
}

/// Grid intervals between knots.
fn stride(dt: f64) -> u64 {
    (SPACING / dt * (1.0 - 1e-9)).ceil().max(1.0) as u64
}

/// How far `offset` seconds after the last grid point lies between two knots.
pub(crate) fn phase(s: &State, offset: f64) -> f64 {
    let n = stride(s.dt);
    ((s.grid_index % n) as f64 + offset / s.dt) / n as f64
}

/// Value of source `i` at a phase.
#[inline(always)]
pub(crate) fn at(s: &State, i: usize, phase: f64) -> f64 {
    s.hiss_from[i] + (s.hiss_to[i] - s.hiss_from[i]) * phase
}

/// Called at every grid point: draws the next values at a knot.
pub(crate) fn advance(s: &mut State, sources: &[Source]) {
    let n = stride(s.dt);
    if !s.noise || !s.grid_index.is_multiple_of(n) {
        return;
    }
    s.knot += 1;
    let spacing = n as f64 * s.dt;
    // Noise of density 1 per hertz up to half the knot rate.
    let flat = (0.5 / spacing).sqrt();
    let mut decay = [(0.0, 0.0); SLOW];
    if !s.flicker.is_empty() {
        let mut corner = LOWEST;
        for d in &mut decay {
            let keep = crate::dual::exp(-TAU * corner * spacing);
            *d = (keep, (1.0 - keep * keep).sqrt());
            corner *= RATIO;
        }
    }
    for (i, source) in sources.iter().enumerate() {
        let mut v = flat * bell(hash(source.seed, s.knot));
        if let Some((corner, first)) = source.flicker {
            let (a, b) = (hash(source.seed ^ 1, s.knot), hash(source.seed ^ 2, s.knot));
            let mut sum = 0.0;
            for (k, (keep, add)) in decay.iter().enumerate() {
                let y = &mut s.flicker[first + k];
                *y = *y * keep + even(if k < 4 { a } else { b }, k % 4) * add;
                sum += *y;
            }
            v += (corner * RATIO.ln()).sqrt() * sum;
        }
        s.hiss_from[i] = s.hiss_to[i];
        s.hiss_to[i] = s.hiss_level[i] * v;
    }
}

/// Follows currents and temperatures, on which the levels depend.
pub(crate) fn measure(s: &mut State, c: &crate::circuit::Circuit) {
    if !s.noise {
        return;
    }
    for (i, source) in c.noise.iter().enumerate() {
        let density = match &source.density {
            Density::Conductor { index, device } => thermal(s.g[*index], s.tc[*device]),
            Density::Measured(f) => f(&View { s, c }),
        };
        s.hiss_level[i] = density.max(0.0).sqrt();
    }
}
