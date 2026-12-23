//! Time functions that drive sources.

use crate::noise::hash;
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
    pub modulation: usize,
    pub mod_shape: usize,
    pub mod_frequency: usize,
    pub mod_depth: usize,
    pub deviation: usize,
    pub burst: usize,
    pub burst_cycles: usize,
    pub burst_period: usize,
    pub burst_trigger: usize,
    /// The first of [`TABLE_PARAMS`] that hold a drawn waveform.
    pub table: usize,
    /// The first of [`Generator::STATES`] latched states: phase in cycles, time into the sweep,
    /// phase of the modulation in cycles, time into the burst, whether a triggered burst has
    /// started, and one more than the last trigger count seen.
    pub aux: usize,
}

/// Points in one cycle of a drawn waveform, with straight lines between them.
pub const TABLE_POINTS: usize = 128;
/// Points are whole numbers from 0, the lowest, to 4095. Each parameter holds four of them, as the
/// digits of a number to base 4096, the first point lowest.
const TABLE_STEPS: f64 = 4096.0;
const TABLE_PACK: usize = 4;
pub const TABLE_PARAMS: usize = TABLE_POINTS / TABLE_PACK;
pub const TABLE_MAX: f64 = TABLE_STEPS * TABLE_STEPS * TABLE_STEPS * TABLE_STEPS - 1.0;

pub const SHAPES: [&str; 10] = [
    "sine",
    "square",
    "triangle",
    "ramp",
    "pulse",
    "white noise",
    "pink noise",
    "exponential",
    "dc",
    "drawn",
];

/// Noise is defined at this rate and interpolated between.
const NOISE_RATE: f64 = 192_000.0;

/// Rounding that is allowed when a moment is compared with a corner, in cycles.
const ON_CORNER: f64 = 1e-9;

/// The shapes a signal can be modulated with, from -1 to 1. `rise` is the part of a cycle that an
/// edge takes.
fn modulator(shape: f64, p: f64, rise: f64) -> f64 {
    match shape.round() as usize {
        1 if p < rise => 2.0 * p / rise - 1.0,
        1 if p < 0.5 => 1.0,
        1 if p < 0.5 + rise => 1.0 - 2.0 * (p - 0.5) / rise,
        1 => -1.0,
        2 => triangle(p),
        3 if p < 1.0 - rise => 2.0 * p / (1.0 - rise) - 1.0,
        3 => 1.0 - 2.0 * (p - 1.0 + rise) / rise,
        _ => (TAU * p).sin(),
    }
}

/// Area under [`modulator`] from the start of its cycle, for edges that take no time.
fn modulator_area(shape: f64, p: f64) -> f64 {
    match shape.round() as usize {
        1 => p.min(1.0 - p),
        2 if p < 0.25 => 2.0 * p * p,
        2 if p < 0.75 => 0.25 - 2.0 * (0.5 - p) * (0.5 - p),
        2 => 2.0 * (1.0 - p) * (1.0 - p),
        3 => p * p - p,
        _ => (1.0 - (TAU * p).cos()) / TAU,
    }
}

fn triangle(p: f64) -> f64 {
    if p < 0.25 {
        4.0 * p
    } else if p < 0.75 {
        2.0 - 4.0 * p
    } else {
        4.0 * p - 4.0
    }
}

/// Where a generator is at one moment.
struct Moment {
    /// In cycles, `0..1`.
    phase: f64,
    /// False between bursts.
    sounding: bool,
}

impl Generator {
    pub const STATES: usize = 6;

    /// Frequency `dt` after the last grid point, before modulation.
    fn carrier(&self, ctl: &[f64], aux: &[f64], dt: f64) -> f64 {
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

    /// Frequency `dt` after the last grid point.
    pub fn frequency_at(&self, ctl: &[f64], aux: &[f64], dt: f64) -> f64 {
        let f = self.carrier(ctl, aux, dt);
        let deviation = self.deviation(ctl, f);
        if deviation == 0.0 {
            return f;
        }
        f + deviation * modulator(ctl[self.mod_shape], self.mod_phase(ctl, aux, dt), ON_CORNER)
    }

    /// How far frequency modulation moves the frequency. It cannot go below zero.
    fn deviation(&self, ctl: &[f64], carrier: f64) -> f64 {
        let on = ctl[self.modulation].round() == 2.0 && !self.is_burst(ctl);
        if on && ctl[self.mod_frequency] > 0.0 { ctl[self.deviation].min(carrier) } else { 0.0 }
    }

    fn mod_phase(&self, ctl: &[f64], aux: &[f64], dt: f64) -> f64 {
        (aux[self.aux + 2] + ctl[self.mod_frequency] * dt).rem_euclid(1.0)
    }

    fn is_burst(&self, ctl: &[f64]) -> bool {
        ctl[self.burst] >= 0.5
    }

    /// Cycles since the last grid point.
    fn progress(&self, ctl: &[f64], aux: &[f64], dt: f64) -> f64 {
        // A sweep's frequency is taken as constant over a grid interval.
        let f = self.carrier(ctl, aux, 0.0);
        let deviation = self.deviation(ctl, f);
        if deviation == 0.0 {
            return f * dt;
        }
        let (shape, rate) = (ctl[self.mod_shape], ctl[self.mod_frequency]);
        let area = |dt| modulator_area(shape, self.mod_phase(ctl, aux, dt));
        f * dt + deviation / rate * (area(dt) - area(0.0))
    }

    /// Cycles in a burst, the length of a burst, and the time from one to the next.
    fn burst_plan(&self, ctl: &[f64]) -> (f64, f64, f64) {
        let cycles = ctl[self.burst_cycles].round().max(1.0);
        let length = cycles / ctl[self.frequency];
        let period =
            if ctl[self.burst] < 1.5 { ctl[self.burst_period].max(length) } else { f64::INFINITY };
        (cycles, length, period)
    }

    /// Time since the present burst began, `dt` after the last grid point. `None` while a
    /// triggered burst is still to come.
    fn burst_time(&self, ctl: &[f64], aux: &[f64], dt: f64) -> Option<f64> {
        let (_, _, period) = self.burst_plan(ctl);
        let t = aux[self.aux + 3] + dt;
        if period.is_infinite() {
            return (aux[self.aux + 4] > 0.5).then_some(t);
        }
        let t = t.rem_euclid(period);
        Some(if period - t <= ON_CORNER * period { 0.0 } else { t })
    }

    fn moment(&self, ctl: &[f64], aux: &[f64], dt: f64) -> Moment {
        let start = ctl[self.phase] / 360.0;
        let (cycles, sounding) = if self.is_burst(ctl) {
            let (count, _, _) = self.burst_plan(ctl);
            let since = self.burst_time(ctl, aux, dt).map(|t| t * ctl[self.frequency]);
            match since.filter(|c| *c < count - ON_CORNER) {
                Some(c) => (c, true),
                // Between bursts it rests where a cycle starts.
                None => (0.0, false),
            }
        } else {
            (aux[self.aux] + self.progress(ctl, aux, dt), true)
        };
        Moment { phase: (cycles + start).rem_euclid(1.0), sounding }
    }

    /// Moves everything on by one grid interval.
    pub fn advance(&self, ctl: &[f64], aux: &mut [f64], dt: f64) {
        let p = aux[self.aux] + self.progress(ctl, aux, dt);
        aux[self.aux] = p - p.floor();
        aux[self.aux + 2] = self.mod_phase(ctl, aux, dt);
        if ctl[self.sweep] >= 0.5 {
            aux[self.aux + 1] = (aux[self.aux + 1] + dt).rem_euclid(ctl[self.sweep_time]);
        } else {
            aux[self.aux + 1] = 0.0;
        }
        let trigger = ctl[self.burst_trigger] + 1.0;
        let seen = std::mem::replace(&mut aux[self.aux + 5], trigger);
        if !self.is_burst(ctl) {
            (aux[self.aux + 3], aux[self.aux + 4]) = (0.0, 0.0);
        } else if ctl[self.burst] >= 1.5 && seen > 0.0 && trigger > seen {
            (aux[self.aux + 3], aux[self.aux + 4]) = (0.0, 1.0);
        } else {
            aux[self.aux + 3] = self.burst_time(ctl, aux, dt).unwrap_or(0.0);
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
        let Moment { phase: p, sounding } = self.moment(ctl, aux, dt);
        let w = match shape {
            0 => (TAU * p).sin(),
            1 | 4 => {
                let (rise, duty) = self.edges(ctl, self.carrier(ctl, aux, 0.0));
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
            2 => triangle(p),
            3 => {
                let (fall, _) = self.edges(ctl, self.carrier(ctl, aux, 0.0));
                let top = 1.0 - fall;
                if p < top { 2.0 * p / top - 1.0 } else { 1.0 - 2.0 * (p - top) / fall }
            }
            9 => {
                let x = p * TABLE_POINTS as f64;
                let (n, f) = (x.floor(), x - x.floor());
                let (a, b) = (self.point(ctl, n as usize), self.point(ctl, n as usize + 1));
                a + (b - a) * f
            }
            5 | 6 if !sounding => 0.0,
            5 => 0.33 * noise(seed, t * NOISE_RATE),
            6 => 0.33 * pink(seed, t * NOISE_RATE),
            7 => {
                // Charges towards the top for `duty`, then discharges.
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
        ctl[self.offset] + ctl[self.amplitude] * w * self.envelope(ctl, aux, dt)
    }

    /// A point of the drawn waveform, from -1 to 1.
    fn point(&self, ctl: &[f64], n: usize) -> f64 {
        let n = n % TABLE_POINTS;
        let pack = ctl[self.table + n / TABLE_PACK];
        let digit = (pack / TABLE_STEPS.powi((n % TABLE_PACK) as i32)).floor() % TABLE_STEPS;
        2.0 * digit / (TABLE_STEPS - 1.0) - 1.0
    }

    /// Cycles from phase `p` to the next point where a drawn waveform bends visibly.
    fn cycles_to_bend(&self, ctl: &[f64], p: f64) -> f64 {
        const VISIBLE: f64 = 0.02;
        /// So that a smooth waveform is not searched to its end at every step.
        const FARTHEST: usize = 8;
        let x = p * TABLE_POINTS as f64;
        let next = (x + ON_CORNER * TABLE_POINTS as f64).floor() as usize + 1;
        let bends = |n: &usize| {
            let [a, b, c] = [n + TABLE_POINTS - 1, *n, n + 1].map(|n| self.point(ctl, n));
            (a - 2.0 * b + c).abs() > VISIBLE
        };
        let bend = (next..next + FARTHEST).find(bends).unwrap_or(next + FARTHEST);
        (bend as f64 - x) / TABLE_POINTS as f64
    }

    /// What amplitude modulation multiplies the signal by. The highest point stays at the set
    /// amplitude, so without any depth the signal is half as large.
    fn envelope(&self, ctl: &[f64], aux: &[f64], dt: f64) -> f64 {
        if ctl[self.modulation].round() != 1.0 || self.is_burst(ctl) {
            return 1.0;
        }
        let p = self.mod_phase(ctl, aux, dt);
        0.5 + 0.5 * ctl[self.mod_depth] * modulator(ctl[self.mod_shape], p, self.mod_rise(ctl))
    }

    fn mod_rise(&self, ctl: &[f64]) -> f64 {
        (ctl[self.rise_time] * ctl[self.mod_frequency]).clamp(ON_CORNER, 0.1)
    }

    /// Frequency of the fastest sine in the signal, 0 for none. The other shapes have corners that
    /// time steps end on.
    fn fastest_sine(&self, ctl: &[f64], aux: &[f64], dt: f64) -> f64 {
        if ctl[self.on] < 0.5 {
            return 0.0;
        }
        let mut fastest = 0.0;
        if ctl[self.shape].round() == 0.0 {
            let f = self.carrier(ctl, aux, 0.0).max(self.carrier(ctl, aux, dt));
            fastest = f + self.deviation(ctl, f);
        }
        let is_modulated = ctl[self.modulation] >= 0.5 && !self.is_burst(ctl);
        if is_modulated && !matches!(ctl[self.mod_shape].round() as usize, 1..=3) {
            fastest = fastest.max(ctl[self.mod_frequency]);
        }
        fastest
    }

    /// Time after `dt` until the waveform next bends sharply.
    fn next_corner(&self, ctl: &[f64], aux: &[f64], dt: f64) -> f64 {
        if ctl[self.on] < 0.5 {
            return f64::INFINITY;
        }
        if self.is_burst(ctl) {
            return self.next_burst_corner(ctl, aux, dt);
        }
        let f = self.frequency_at(ctl, aux, dt);
        let mut corner = f64::INFINITY;
        if f > 0.0 {
            let cycles = self.cycles_to_corner(ctl, aux, self.moment(ctl, aux, dt).phase);
            corner = cycles / f;
            if cycles.is_finite() && self.deviation(ctl, self.carrier(ctl, aux, 0.0)) > 0.0 {
                // The frequency changes on the way there.
                let from = self.progress(ctl, aux, dt);
                for _ in 0..4 {
                    let missing = cycles - (self.progress(ctl, aux, dt + corner) - from);
                    let slope = self.frequency_at(ctl, aux, dt + corner).max(0.05 * f);
                    corner = (corner + missing / slope).max(ON_CORNER / f);
                }
            }
        }
        if ctl[self.modulation] >= 0.5 && ctl[self.mod_frequency] > 0.0 {
            let rise = self.mod_rise(ctl);
            let corners: &[f64] = match ctl[self.mod_shape].round() as usize {
                1 => &[0.0, rise, 0.5, 0.5 + rise],
                2 => &[0.25, 0.75],
                3 => &[0.0, 1.0 - rise],
                _ => &[],
            };
            let p = self.mod_phase(ctl, aux, dt);
            corner = corner.min(cycles_to(corners, p) / ctl[self.mod_frequency]);
        }
        corner
    }

    fn next_burst_corner(&self, ctl: &[f64], aux: &[f64], dt: f64) -> f64 {
        let f = ctl[self.frequency];
        let Some(t) = self.burst_time(ctl, aux, dt).filter(|_| f > 0.0) else {
            return f64::INFINITY;
        };
        let (cycles, length, period) = self.burst_plan(ctl);
        let again = period - t;
        if t * f >= cycles - ON_CORNER {
            return again;
        }
        let within = self.cycles_to_corner(ctl, aux, self.moment(ctl, aux, dt).phase) / f;
        within.min(length - t).min(again)
    }

    /// Cycles from phase `p` to the next corner of the shape.
    fn cycles_to_corner(&self, ctl: &[f64], aux: &[f64], p: f64) -> f64 {
        let (e, duty) = self.edges(ctl, self.carrier(ctl, aux, 0.0));
        match ctl[self.shape].round() as usize {
            1 | 4 => cycles_to(&[0.0, e, duty, duty + e], p),
            2 => cycles_to(&[0.25, 0.75], p),
            3 => cycles_to(&[0.0, 1.0 - e], p),
            7 => cycles_to(&[0.0, ctl[self.duty]], p),
            9 => self.cycles_to_bend(ctl, p),
            _ => f64::INFINITY,
        }
    }
}

/// Cycles from phase `p` to the nearest of `corners` ahead. One we are standing on is passed.
fn cycles_to(corners: &[f64], p: f64) -> f64 {
    let ahead = |c: &f64| if c - p <= ON_CORNER { c - p + 1.0 } else { c - p };
    corners.iter().map(ahead).fold(f64::INFINITY, f64::min)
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

    pub fn fastest_sine(&self, ctl: &[f64], aux: &[f64], dt: f64) -> f64 {
        match self {
            Wave::Generator(g) => g.fastest_sine(ctl, aux, dt),
            _ => 0.0,
        }
    }

    pub fn next_corner(&self, ctl: &[f64], aux: &[f64], dt: f64) -> f64 {
        match self {
            Wave::Generator(g) => g.next_corner(ctl, aux, dt),
            _ => f64::INFINITY,
        }
    }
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
