//! Time functions that drive sources.

use std::f64::consts::TAU;

/// What a source's value follows. Indices refer to the live parameter array.
#[derive(Clone, Debug)]
pub enum Wave {
    Const(f64),
    /// A parameter times a constant.
    Level {
        param: usize,
        scale: f64,
    },
    Generator(Generator),
    /// Samples fed in from outside, times a parameter and a constant.
    Port {
        port: usize,
        gain: usize,
        scale: f64,
    },
}

/// Positions of a function generator's parameters and latched states.
#[derive(Clone, Debug)]
pub struct Generator {
    pub shape: usize,
    pub frequency: usize,
    pub amplitude: usize,
    pub offset: usize,
    pub duty: usize,
    pub phase: usize,
    pub rise_time: usize,
    pub on: usize,
    pub sweep: usize,
    pub sweep_stop: usize,
    pub sweep_time: usize,
    pub seed: usize,
    /// Two states: accumulated phase in cycles, and time into the sweep.
    pub aux: usize,
}

pub const SHAPES: [&str; 9] = [
    "sine",
    "square",
    "triangle",
    "ramp",
    "pulse",
    "white noise",
    "pink noise",
    "exponential",
    "dc",
];

/// Noise is defined at this rate and interpolated between.
const NOISE_RATE: f64 = 192_000.0;

impl Generator {
    /// Frequency `dt` after the last grid point.
    pub fn frequency_at(&self, ctl: &[f64], aux: &[f64], dt: f64) -> f64 {
        let f0 = ctl[self.frequency];
        let mode = ctl[self.sweep];
        if mode < 0.5 {
            return f0;
        }
        let (f1, total) = (ctl[self.sweep_stop], ctl[self.sweep_time]);
        let s = ((aux[self.aux + 1] + dt) / total).rem_euclid(1.0);
        if mode < 1.5 || f0 <= 0.0 || f1 <= 0.0 {
            f0 + (f1 - f0) * s
        } else {
            f0 * (f1 / f0).powf(s)
        }
    }

    /// Phase in cycles `dt` after the last grid point, in `0..1`.
    fn cycle(&self, ctl: &[f64], aux: &[f64], dt: f64) -> f64 {
        // The frequency is taken as constant over a grid interval.
        let p = aux[self.aux] + self.frequency_at(ctl, aux, 0.0) * dt + ctl[self.phase] / 360.0;
        p - p.floor()
    }

    /// Moves the phase on by one grid interval.
    pub fn advance(&self, ctl: &[f64], aux: &mut [f64], dt: f64) {
        let p = aux[self.aux] + self.frequency_at(ctl, aux, 0.0) * dt;
        aux[self.aux] = p - p.floor();
        if ctl[self.sweep] >= 0.5 {
            aux[self.aux + 1] = (aux[self.aux + 1] + dt).rem_euclid(ctl[self.sweep_time]);
        } else {
            aux[self.aux + 1] = 0.0;
        }
    }

    /// Fraction of a cycle spent on an edge, and the fraction spent high.
    fn edges(&self, ctl: &[f64], f: f64) -> (f64, f64) {
        let duty = if ctl[self.shape].round() == 1.0 { 0.5 } else { ctl[self.duty] };
        let rise = (ctl[self.rise_time] * f).clamp(1e-9, 0.5 * duty.min(1.0 - duty).max(1e-6));
        (rise, duty)
    }

    fn value(&self, ctl: &[f64], aux: &[f64], t: f64, dt: f64) -> f64 {
        if ctl[self.on] < 0.5 {
            return 0.0;
        }
        let shape = ctl[self.shape].round() as usize;
        let seed = ctl[self.seed] as u64;
        let w = match shape {
            0 => (TAU * self.cycle(ctl, aux, dt)).sin(),
            1 | 4 => {
                let p = self.cycle(ctl, aux, dt);
                let (rise, duty) = self.edges(ctl, self.frequency_at(ctl, aux, 0.0));
                if p < rise {
                    2.0 * p / rise - 1.0
                } else if p < duty {
                    1.0
                } else if p < duty + rise {
                    1.0 - 2.0 * (p - duty) / rise
                } else {
                    -1.0
                }
            }
            2 => {
                let p = self.cycle(ctl, aux, dt);
                if p < 0.25 {
                    4.0 * p
                } else if p < 0.75 {
                    2.0 - 4.0 * p
                } else {
                    4.0 * p - 4.0
                }
            }
            3 => {
                let p = self.cycle(ctl, aux, dt);
                let (fall, _) = self.edges(ctl, self.frequency_at(ctl, aux, 0.0));
                let top = 1.0 - fall;
                if p < top { 2.0 * p / top - 1.0 } else { 1.0 - 2.0 * (p - top) / fall }
            }
            5 => 0.33 * noise(seed, t * NOISE_RATE),
            6 => 0.33 * pink(seed, t * NOISE_RATE),
            7 => {
                // Charges towards the top for `duty`, then discharges.
                let p = self.cycle(ctl, aux, dt);
                let duty = ctl[self.duty];
                const SETTLE: f64 = 5.0;
                let end = 1.0 - (-SETTLE).exp();
                if p < duty {
                    2.0 * (1.0 - (-SETTLE * p / duty).exp()) / end - 1.0
                } else {
                    let q = (p - duty) / (1.0 - duty);
                    1.0 - 2.0 * (1.0 - (-SETTLE * q).exp()) / end
                }
            }
            _ => 0.0,
        };
        ctl[self.offset] + ctl[self.amplitude] * w
    }

    /// Time after `dt` until the waveform next bends sharply.
    fn next_corner(&self, ctl: &[f64], aux: &[f64], dt: f64) -> f64 {
        let f = self.frequency_at(ctl, aux, 0.0);
        if ctl[self.on] < 0.5 || f <= 0.0 {
            return f64::INFINITY;
        }
        let (e, duty) = self.edges(ctl, f);
        let corners: [f64; 4] = match ctl[self.shape].round() as usize {
            1 | 4 => [0.0, e, duty, duty + e],
            2 => [0.25, 0.75, 0.25, 0.75],
            3 => [0.0, 1.0 - e, 0.0, 1.0 - e],
            7 => [0.0, ctl[self.duty], 0.0, ctl[self.duty]],
            _ => return f64::INFINITY,
        };
        let p = self.cycle(ctl, aux, dt);
        corners
            .iter()
            .map(|c| {
                let d = c - p;
                // A corner we are standing on counts as passed.
                let d = if d <= 1e-9 { d + 1.0 } else { d };
                d / f
            })
            .fold(f64::INFINITY, f64::min)
    }
}

impl Wave {
    /// Value at time `t`, which lies `dt` after the last grid point.
    #[inline]
    pub fn at(
        &self,
        ctl: &[f64],
        aux: &[f64],
        ports: &[(String, InputPort)],
        t: f64,
        dt: f64,
    ) -> f64 {
        match self {
            Wave::Const(v) => *v,
            Wave::Level { param, scale } => ctl[*param] * scale,
            Wave::Generator(g) => g.value(ctl, aux, t, dt),
            Wave::Port { port, gain, scale } => {
                ports.get(*port).map_or(0.0, |p| p.1.at(t)) * ctl[*gain] * scale
            }
        }
    }

    pub fn next_corner(&self, ctl: &[f64], aux: &[f64], dt: f64) -> f64 {
        match self {
            Wave::Generator(g) => g.next_corner(ctl, aux, dt),
            _ => f64::INFINITY,
        }
    }
}

fn hash(seed: u64, n: u64) -> u64 {
    let mut z = n
        .wrapping_mul(0x9E37_79B9_7F4A_7C15)
        .wrapping_add(seed.wrapping_mul(0xD1B5_4A32_D192_ED03));
    z = (z ^ (z >> 30)).wrapping_mul(0xBF58_476D_1CE4_E5B9);
    z = (z ^ (z >> 27)).wrapping_mul(0x94D0_49BB_1331_11EB);
    z ^ (z >> 31)
}

/// Unit-variance, nearly Gaussian value number `n` of a noise sequence.
fn gaussian(seed: u64, n: u64) -> f64 {
    let (a, b) = (hash(seed, n), hash(seed ^ 0x5555, n));
    // Sum of eight 16-bit uniforms, centred and scaled to unit variance.
    let sum: u64 = (0..4).map(|i| ((a >> (16 * i)) & 0xFFFF) + ((b >> (16 * i)) & 0xFFFF)).sum();
    (sum as f64 / 65535.0 - 4.0) * (12.0f64 / 8.0).sqrt()
}

/// Being a pure function of time, noise replays identically.
fn noise(seed: u64, x: f64) -> f64 {
    let n = x.floor();
    let f = x - n;
    let n = n as u64;
    gaussian(seed, n) * (1.0 - f) + gaussian(seed, n + 1) * f
}

/// One noise source per octave adds up to a spectrum close to 1/f.
fn pink(seed: u64, x: f64) -> f64 {
    const OCTAVES: u32 = 14;
    let sum: f64 =
        (0..OCTAVES).map(|k| noise(seed + 1000 + u64::from(k), x / f64::from(1u32 << k))).sum();
    sum * 1.2 / f64::from(OCTAVES).sqrt()
}

/// Samples fed into an audio input, kept with their time so that a replay
/// hears them again.
#[derive(Clone, Debug)]
pub struct InputPort {
    pub(crate) rate: f64,
    /// Simulated time of the first sample.
    pub(crate) start: f64,
    /// Samples already forgotten at the front.
    dropped: usize,
    pub(crate) samples: std::collections::VecDeque<f32>,
    /// Samples made up because the caller fell behind.
    pub(crate) missing: u64,
}

impl InputPort {
    /// Interpolation needs one sample before and two after a point.
    pub(crate) const LOOKAHEAD: f64 = 2.0;

    pub fn new(rate: f64, start: f64) -> Self {
        Self { rate, start, dropped: 0, samples: Default::default(), missing: 0 }
    }

    /// Cubic interpolation, delayed by [`Self::LOOKAHEAD`] samples.
    pub fn at(&self, t: f64) -> f64 {
        let x = (t - self.start) * self.rate - Self::LOOKAHEAD;
        let n = x.floor();
        let f = x - n;
        let s = |k: f64| {
            if k < self.dropped as f64 {
                0.0
            } else {
                self.samples.get(k as usize - self.dropped).map_or(0.0, |&v| f64::from(v))
            }
        };
        let (a, b, c, d) = (s(n - 1.0), s(n), s(n + 1.0), s(n + 2.0));
        let c1 = 0.5 * (c - a);
        let c2 = a - 2.5 * b + 2.0 * c - 0.5 * d;
        let c3 = 0.5 * (d - a) + 1.5 * (b - c);
        ((c3 * f + c2) * f + c1) * f + b
    }

    /// Makes sure samples exist up to time `t`, holding silence if they do not.
    /// What was made up becomes part of the record, so replays stay identical.
    pub(crate) fn cover(&mut self, t: f64) {
        let need = ((t - self.start) * self.rate).floor() as i64 + 2;
        while ((self.dropped + self.samples.len()) as i64) < need {
            self.samples.push_back(0.0);
            self.missing += 1;
        }
    }

    /// Time up to which samples exist.
    pub(crate) fn end(&self) -> f64 {
        self.start + (self.dropped + self.samples.len()) as f64 / self.rate
    }

    /// Forgets samples that belong to a discarded future.
    pub(crate) fn discard_after(&mut self, t: f64) {
        let keep = ((t - self.start) * self.rate).floor().max(0.0) as usize + 1;
        self.samples.truncate(keep.saturating_sub(self.dropped));
    }

    /// Forgets samples no longer needed to replay from `t` on.
    pub(crate) fn trim(&mut self, t: f64) {
        let gone = ((t - self.start) * self.rate - Self::LOOKAHEAD - 2.0).floor().max(0.0);
        let gone = (gone as usize).saturating_sub(self.dropped).min(self.samples.len());
        self.samples.drain(..gone);
        self.dropped += gone;
    }
}
