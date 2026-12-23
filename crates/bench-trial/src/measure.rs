//! Measurements on a recorded waveform.

use bench_engine::{EngineError, SignalId, Simulation};
use std::f64::consts::TAU;

/// Samples of one signal over a window, straight lines in between.
pub struct Waveform {
    times: Vec<f64>,
    values: Vec<f64>,
    from: f64,
    to: f64,
}

/// Evenly spaced samples taken per period when looking at a frequency.
const SAMPLES_PER_PERIOD: usize = 256;
/// Below this amplitude there is no signal to speak of, only rounding.
const SILENCE: f64 = 1e-7;

impl Waveform {
    pub fn read(sim: &Simulation, id: SignalId, from: f64, to: f64) -> Result<Self, EngineError> {
        let (mut times, mut values) = (Vec::new(), Vec::new());
        sim.visit(id, from, to, |t, v| {
            times.extend_from_slice(t);
            values.extend(v.iter().map(|&v| f64::from(v)));
        })?;
        // The sample before the window was taken before recording began.
        let first = values.iter().position(|v| !v.is_nan()).unwrap_or(values.len());
        Ok(Self { times: times.split_off(first), values: values.split_off(first), from, to })
    }

    #[cfg(test)]
    fn from_fn(from: f64, to: f64, step: f64, f: impl Fn(f64) -> f64) -> Self {
        let count = ((to - from) / step).ceil() as usize + 2;
        let times: Vec<f64> = (0..count).map(|i| from + i as f64 * step).collect();
        let values = times.iter().map(|&t| f(t)).collect();
        Self { times, values, from, to }
    }

    fn at(&self, time: f64) -> f64 {
        let after = self.times.partition_point(|&t| t < time);
        match (after.checked_sub(1), self.times.get(after)) {
            (Some(before), Some(&end)) => {
                let (start, a, b) = (self.times[before], self.values[before], self.values[after]);
                if end > start { a + (b - a) * (time - start) / (end - start) } else { b }
            }
            (None, Some(_)) => self.values[0],
            (Some(before), None) => self.values[before],
            (None, None) => f64::NAN,
        }
    }

    /// Corner points of the waveform inside the window, including its two ends.
    fn points(&self) -> impl Iterator<Item = (f64, f64)> {
        let inside = self.times.iter().copied().zip(self.values.iter().copied());
        std::iter::once((self.from, self.at(self.from)))
            .chain(inside.filter(|&(t, _)| t > self.from && t < self.to))
            .chain(std::iter::once((self.to, self.at(self.to))))
    }

    /// Integrates `f` over pairs of neighbouring values, divided by the window.
    fn average(&self, f: impl Fn(f64, f64) -> f64) -> f64 {
        let mut previous = None;
        let mut sum = 0.0;
        for (t, v) in self.points() {
            if let Some((t0, v0)) = previous.replace((t, v)) {
                sum += (t - t0) * f(v0, v);
            }
        }
        sum / (self.to - self.from)
    }

    pub fn mean(&self) -> f64 {
        self.average(|a, b| (a + b) / 2.0)
    }

    pub fn ac_rms(&self) -> f64 {
        let mean = self.mean();
        // Exact for straight lines between samples.
        self.average(|a, b| {
            let (a, b) = (a - mean, b - mean);
            (a * a + a * b + b * b) / 3.0
        })
        .sqrt()
    }

    pub fn min(&self) -> f64 {
        self.points().map(|(_, v)| v).fold(f64::INFINITY, f64::min)
    }

    pub fn max(&self) -> f64 {
        self.points().map(|(_, v)| v).fold(f64::NEG_INFINITY, f64::max)
    }

    /// Seconds into the window, or infinity if the level is never reached.
    pub fn time_to_reach(&self, level: f64) -> f64 {
        let mut previous: Option<(f64, f64)> = None;
        for (t, v) in self.points() {
            match previous.replace((t, v)) {
                None if v == level => return 0.0,
                Some((t0, v0)) if (v0 - level) * (v - level) <= 0.0 && v != v0 => {
                    return t0 + (t - t0) * (level - v0) / (v - v0) - self.from;
                }
                _ => {}
            }
        }
        f64::INFINITY
    }

    /// How often per second the signal rises through a level. NaN if it does so less than twice.
    pub fn frequency(&self, level: f64) -> f64 {
        // Noise around the level must not count as many crossings.
        let margin = 0.05 * (self.max() - self.min());
        let mut is_ready = false;
        let mut previous: Option<(f64, f64)> = None;
        let mut crossings: Option<(f64, f64, u32)> = None;
        for (t, v) in self.points() {
            let before = previous.replace((t, v));
            if v < level - margin {
                is_ready = true;
            }
            let Some((t0, v0)) = before else { continue };
            if is_ready && v0 < level && v >= level {
                is_ready = false;
                let at = t0 + (t - t0) * (level - v0) / (v - v0);
                crossings = Some(crossings.map_or((at, at, 0), |(first, _, n)| (first, at, n + 1)));
            }
        }
        match crossings {
            Some((first, last, periods)) if periods > 0 => f64::from(periods) / (last - first),
            _ => f64::NAN,
        }
    }

    /// Amplitude of the sine at `frequency`, over the whole periods that fit.
    pub fn amplitude(&self, frequency: f64) -> f64 {
        let amplitude = self.harmonics(frequency, 1)[0];
        if amplitude < SILENCE { 0.0 } else { amplitude }
    }

    /// Harmonics 2 to 20 relative to the fundamental.
    pub fn distortion(&self, frequency: f64) -> f64 {
        let harmonics = self.harmonics(frequency, 20);
        if harmonics[0] < SILENCE {
            return f64::NAN;
        }
        harmonics[1..].iter().map(|a| a * a).sum::<f64>().sqrt() / harmonics[0]
    }

    fn harmonics(&self, frequency: f64, count: usize) -> Vec<f64> {
        // The small allowance keeps a window of exactly n periods at n.
        let periods = ((self.to - self.from) * frequency + 1e-6).floor() as usize;
        let samples = periods * SAMPLES_PER_PERIOD;
        if samples == 0 {
            return vec![f64::NAN; count];
        }
        let step = 1.0 / (frequency * SAMPLES_PER_PERIOD as f64);
        let mut sums = vec![(0.0, 0.0); count];
        for i in 0..samples {
            let value = self.at(self.from + i as f64 * step);
            for (k, (re, im)) in sums.iter_mut().enumerate() {
                let turn = (i * (k + 1)) % SAMPLES_PER_PERIOD;
                let (sin, cos) = (TAU * turn as f64 / SAMPLES_PER_PERIOD as f64).sin_cos();
                *re += value * cos;
                *im += value * sin;
            }
        }
        sums.iter().map(|(re, im)| 2.0 * re.hypot(*im) / samples as f64).collect()
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn steady_and_varying_parts_are_told_apart() {
        let w = Waveform::from_fn(0.0, 0.01, 5e-6, |t| 3.0 + 2.0 * (TAU * 1000.0 * t).sin());
        assert!((w.mean() - 3.0).abs() < 1e-4);
        assert!((w.ac_rms() - 2.0_f64.sqrt()).abs() < 1e-3);
        assert!((w.max() - 5.0).abs() < 1e-3 && (w.min() - 1.0).abs() < 1e-3);
        assert!((w.amplitude(1000.0) - 2.0).abs() < 1e-3);
    }

    #[test]
    fn distortion_adds_up_the_harmonics() {
        let sine = |t: f64, k: f64| (TAU * 1000.0 * k * t).sin();
        let w = Waveform::from_fn(0.1, 0.11, 5e-6, |t| {
            sine(t, 1.0) + 0.03 * sine(t, 2.0) + 0.04 * sine(t, 3.0)
        });
        assert!((w.distortion(1000.0) - 0.05).abs() < 1e-3);
        let clean = Waveform::from_fn(0.0, 0.01, 5e-6, |t| sine(t, 1.0));
        assert!(clean.distortion(1000.0) < 2e-4, "{}", clean.distortion(1000.0));
        assert!(Waveform::from_fn(0.0, 0.01, 5e-6, |_| 1.0).distortion(1000.0).is_nan());
    }

    #[test]
    fn reaching_a_level() {
        let w = Waveform::from_fn(1.0, 2.0, 0.01, |t| t);
        assert!((w.time_to_reach(1.255) - 0.255).abs() < 1e-9);
        assert!(w.time_to_reach(5.0).is_infinite());
    }

    #[test]
    fn frequency_of_waves_with_and_without_noise() {
        let sine = |t: f64| (TAU * 440.0 * t).sin();
        let w = Waveform::from_fn(0.0, 0.1, 5e-6, |t| 2.5 + 2.5 * sine(t));
        assert!((w.frequency(2.5) - 440.0).abs() < 0.01, "{}", w.frequency(2.5));
        assert!(w.frequency(6.0).is_nan());
        let noisy = Waveform::from_fn(0.0, 0.1, 5e-6, |t| sine(t) + 0.02 * (TAU * 40e3 * t).sin());
        assert!((noisy.frequency(0.0) - 440.0).abs() < 1.0, "{}", noisy.frequency(0.0));
        let once = Waveform::from_fn(0.0, 0.1, 5e-6, |t| t);
        assert!(once.frequency(0.05).is_nan());
    }
}
