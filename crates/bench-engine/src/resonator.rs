//! The vibrating part of a quartz crystal.
//!
//! Electrically it is a coil, a capacitor and a resistor in series, which swings tens of thousands
//! of times before it comes to rest. The integration method of all other parts loses a little
//! energy on every swing, and would damp a crystal far more than its own losses do. So this arm is
//! advanced with the exact solution of its equations, for a voltage that changes evenly over a
//! step. It is so stiff that a step's own voltage hardly changes its current: it acts on the rest
//! of the circuit as a source, found from the voltage expected at the end of the step.

use crate::circuit::Circuit;
use crate::state::State;
use std::f64::consts::TAU;

/// Below this voltage to ground on both ends, nothing around a crystal can keep it swinging.
const ASLEEP: f64 = 0.05;
/// k·T at room temperature, in J.
const THERMAL: f64 = 4.0e-21;

pub(crate) struct Resonator {
    pub a: u32,
    pub b: u32,
    pub r: f64,
    pub l: f64,
    pub c: f64,
    /// Position of [current, voltage across `c`, current given to the circuit].
    pub aux: usize,
    pub device: usize,
}

/// A resonator in the middle of a step.
#[derive(Clone, Copy, Debug, Default)]
pub(crate) struct Swing {
    i: f64,
    charge: f64,
    v: f64,
    /// Current it gives to the circuit in the stage being solved.
    pub given: f64,
    awake: bool,
}

impl Resonator {
    pub fn frequency(&self) -> f64 {
        1.0 / (TAU * (self.l * self.c).sqrt())
    }

    fn voltage(&self, x: &[f64]) -> f64 {
        x[self.a as usize] - x[self.b as usize]
    }

    /// Amplitude of its current, from the energy it holds.
    pub fn amplitude(&self, aux: &[f64], x: &[f64]) -> f64 {
        let beyond = aux[self.aux + 1] - self.voltage(x);
        aux[self.aux].hypot(beyond * (self.c / self.l).sqrt())
    }

    /// Whether it may be swinging. If not, there is no need to follow every swing.
    pub fn awake(&self, s: &State) -> bool {
        let x = &s.x;
        x[self.a as usize].abs().max(x[self.b as usize].abs()) > ASLEEP
            || self.amplitude(&s.aux, x) * self.r > 1e-3
    }

    /// Heat alone keeps a crystal swinging this much. Oscillators start from it.
    fn restless(&self) -> f64 {
        (THERMAL / self.l).sqrt()
    }

    /// Current and voltage after `t`, while the voltage across the arm goes evenly to `v`.
    fn after(&self, from: &Swing, v: f64, t: f64) -> (f64, f64) {
        let &Self { r, l, c, .. } = self;
        let slope = (v - from.v) / t;
        let alpha = r / (2.0 * l);
        let beta = (1.0 / (l * c) - alpha * alpha).max(1e-30).sqrt();
        // Whatever differs from an even rise rings and dies away.
        let i = from.i - c * slope;
        let u = from.charge - from.v + r * c * slope;
        let (sin, cos) = (beta * t).sin_cos();
        let decay = (-alpha * t).exp();
        let lean = alpha / beta * sin;
        (
            decay * (i * (cos - lean) - u * sin / (l * beta)) + c * slope,
            decay * (u * (cos + lean) + i * sin / (c * beta)) + v - r * c * slope,
        )
    }
}

/// Starts a step from the state `s`.
pub(crate) fn begin(c: &Circuit, s: &State, swings: &mut [Swing]) {
    for (k, w) in c.resonators.iter().zip(swings) {
        *w = Swing {
            i: s.aux[k.aux],
            charge: s.aux[k.aux + 1],
            v: k.voltage(&s.x),
            given: 0.0,
            awake: k.awake(s),
        };
    }
}

/// Finds the currents at the end of a stage of length `t` from the voltages expected there.
pub(crate) fn expect(c: &Circuit, x: &[f64], t: f64, swings: &mut [Swing]) {
    for (k, w) in c.resonators.iter().zip(swings).filter(|(_, w)| w.awake) {
        w.given = k.after(w, k.voltage(x), t).0;
    }
}

/// Takes over the voltages a stage arrived at, and adds up the heat.
pub(crate) fn follow(c: &Circuit, x: &[f64], t: f64, swings: &mut [Swing], energy: &mut [f64]) {
    for (k, w) in c.resonators.iter().zip(swings).filter(|(_, w)| w.awake) {
        let v = k.voltage(x);
        let (i, charge) = k.after(w, v, t);
        energy[k.device] += k.r * t * 0.5 * (w.i * w.i + i * i);
        (w.i, w.charge, w.v) = (i, charge, v);
    }
}

/// Writes down where a step ended.
pub(crate) fn finish(c: &Circuit, x: &[f64], swings: &[Swing], aux: &mut [f64]) {
    for (k, w) in c.resonators.iter().zip(swings) {
        if !w.awake {
            rest(k, x, aux);
            continue;
        }
        aux[k.aux..k.aux + 3].copy_from_slice(&[w.i, w.charge, w.given]);
        let size = k.amplitude(aux, x);
        let least = k.restless();
        if size < least {
            if size > 0.0 {
                aux[k.aux] *= least / size;
                aux[k.aux + 1] = w.v + (w.charge - w.v) * least / size;
            } else {
                aux[k.aux] = least;
            }
        }
    }
}

/// The state of a crystal that nothing drives.
pub(crate) fn rest(k: &Resonator, x: &[f64], aux: &mut [f64]) {
    aux[k.aux..k.aux + 3].copy_from_slice(&[k.restless(), k.voltage(x), 0.0]);
}
