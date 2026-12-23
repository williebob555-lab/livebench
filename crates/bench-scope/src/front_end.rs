//! The limits of a real oscilloscope input.

use crate::source::{Segment, Source, segments};
use serde::{Deserialize, Serialize};
use std::f64::consts::TAU;

/// Filter memory that is kept, in time constants. The rest is below 0.01%.
const MEMORY: f64 = 10.0;

#[derive(Clone, Copy, Debug, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct FrontEnd {
    /// The -3 dB frequency in hertz. 0 leaves the signal as it is.
    pub bandwidth: f64,
    /// RMS noise in volts.
    pub noise: f64,
    /// Volts between two steps of the converter. 0 for a perfect one.
    pub step: f64,
}

impl FrontEnd {
    pub const IDEAL: Self = Self { bandwidth: 0.0, noise: 0.0, step: 0.0 };
}

/// How the converter turns the waveform into samples.
#[derive(Clone, Copy, Debug, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Sampling {
    /// Seconds between two samples.
    pub interval: f64,
    /// Converter readings that are averaged into each sample. With 1, a sample is the value at one
    /// moment, and whatever happens between two samples is missed.
    pub oversampling: f64,
}

impl Sampling {
    /// More samples than this in one straight piece of waveform look no different.
    const DETAIL: f64 = 256.0;

    fn is_valid(self) -> bool {
        self.interval.is_finite() && self.interval > 0.0
    }

    fn averages(self) -> bool {
        self.oversampling > 1.0
    }

    /// When sample `k` is taken. An average belongs to the middle of its interval.
    fn time(self, k: f64) -> f64 {
        (if self.averages() { k - 0.5 } else { k }) * self.interval
    }

    /// The last sample that is finished at `t`.
    fn last(self, t: f64) -> f64 {
        (t / self.interval + ROUNDING).floor()
    }

    /// How long after a moment the samples on both sides of it are finished.
    pub fn delay(self) -> f64 {
        2.0 * self.interval
    }
}

/// Samples lie on a grid. This much of a step off still counts as on it.
const ROUNDING: f64 = 1e-6;

/// A waveform as a real input passes it on.
///
/// The result depends only on the waveform and on simulated time, so a rewound
/// screen shows the same noise again.
pub struct Limited<S> {
    pub source: S,
    pub front_end: FrontEnd,
    /// Absent to keep every bend of the waveform, however brief.
    pub sampling: Option<Sampling>,
    /// Gives each channel noise of its own.
    pub channel: usize,
}

impl<S: Source> Limited<S> {
    fn sampling(&self) -> Option<Sampling> {
        self.sampling.filter(|s| s.is_valid())
    }

    fn finish(&self, t: f64, v: f64) -> f32 {
        let FrontEnd { noise, step, .. } = self.front_end;
        // Averaging makes noise smaller and, with it, tells finer steps apart.
        let finer = self.sampling().map_or(1.0, |s| s.oversampling.max(1.0).sqrt());
        let (noise, step) = (noise / finer, step / finer);
        let v = if noise > 0.0 { v + noise * gaussian(t, self.channel) } else { v };
        (if step > 0.0 { (v / step).round() * step } else { v }) as f32
    }

    fn sample(&self, by: Sampling, from: f64, to: f64, visit: &mut dyn FnMut(&[f64], &[f32])) {
        let Sampling { interval, .. } = by;
        let first = (from / interval - ROUNDING).floor();
        let last = (to / interval + ROUNDING).ceil() + 1.0;
        let (mut times, mut values) = (Vec::new(), Vec::new());
        let mut push = |k: f64, v: f64| {
            let t = by.time(k);
            times.push(t);
            values.push(self.finish(t, v));
        };
        let mut done = f64::NEG_INFINITY;
        // Area under the waveform since the last sample, and how much time that covers.
        let (mut area, mut covered) = (0.0, 0.0);
        let filtered = Filtered { source: &self.source, front_end: self.front_end };
        segments(&filtered, (first - 1.0) * interval, last * interval, |s| {
            let start = (s.t0 / interval - ROUNDING).ceil().max(done + 1.0);
            let end = by.last(s.t1);
            let mean = |a: f64, b: f64| 0.5 * (s.at(a) + s.at(b));
            let mut since = s.t0;
            let stride = ((end - start) / Sampling::DETAIL).floor().max(1.0);
            let mut k = start;
            while k <= end {
                let t = k * interval;
                if by.averages() {
                    let begin = since.max(t - interval);
                    area += (t - begin) * mean(begin, t);
                    covered += t - begin;
                    if covered > (1.0 - 1e-3) * interval {
                        push(k, area / covered);
                    }
                    (area, covered, since) = (0.0, 0.0, t);
                } else {
                    push(k, s.at(t));
                }
                done = k;
                k = if k < end { (k + stride).min(end) } else { k + 1.0 };
            }
            if by.averages() && s.t1 > since {
                area += (s.t1 - since) * mean(since, s.t1);
                covered += s.t1 - since;
            }
        });
        if !times.is_empty() {
            visit(&times, &values);
        }
    }
}

impl<S: Source> Source for Limited<S> {
    fn range(&self) -> Option<(f64, f64)> {
        let (from, to) = self.source.range()?;
        let Some(by) = self.sampling() else {
            return Some((from, to));
        };
        let first = (from / by.interval - ROUNDING).ceil() + f64::from(u8::from(by.averages()));
        Some((by.time(first), by.time(by.last(to)))).filter(|(from, to)| from <= to)
    }

    fn known_until(&self, t: f64) -> f64 {
        self.sampling().map_or(t, |by| by.time(by.last(t)))
    }

    fn visit(&self, from: f64, to: f64, visit: &mut dyn FnMut(&[f64], &[f32])) {
        if let Some(by) = self.sampling() {
            return self.sample(by, from, to, visit);
        }
        let FrontEnd { noise, step, .. } = self.front_end;
        let filtered = Filtered { source: &self.source, front_end: self.front_end };
        if noise <= 0.0 && step <= 0.0 {
            return filtered.visit(from, to, visit);
        }
        let mut finished = Vec::new();
        filtered.visit(from, to, &mut |times, values| {
            finished.clear();
            finished.extend(times.iter().zip(values).map(|(&t, &v)| self.finish(t, f64::from(v))));
            visit(times, &finished);
        });
    }
}

/// A waveform after the input amplifier, which is still analogue.
struct Filtered<'a, S> {
    source: &'a S,
    front_end: FrontEnd,
}

impl<S: Source> Source for Filtered<'_, S> {
    fn range(&self) -> Option<(f64, f64)> {
        self.source.range()
    }

    fn visit(&self, from: f64, to: f64, visit: &mut dyn FnMut(&[f64], &[f32])) {
        if self.front_end.bandwidth <= 0.0 {
            return self.source.visit(from, to, visit);
        }
        let tau = 1.0 / (TAU * self.front_end.bandwidth);
        let mut last: Option<(f64, f64, f64)> = None;
        let (mut out_times, mut out_values) = (Vec::new(), Vec::new());
        self.source.visit(from - MEMORY * tau, to, &mut |times, values| {
            out_times.clear();
            out_values.clear();
            let mut push = |t: f64, y: f64| {
                out_times.push(t);
                out_values.push(y as f32);
            };
            for (&t, &v) in times.iter().zip(values) {
                let v = f64::from(v);
                let y = match last {
                    Some((t0, v0, y0)) => {
                        let s = Segment { t0, v0, t1: t, v1: v };
                        // The output is a curve. Where it bends visibly, it needs more points.
                        let bend = (y0 - v0 + (v - v0) / (t - t0) * tau).abs();
                        let visible = (0.25 * self.front_end.step).max(1e-3 * (v0.abs() + v.abs()));
                        if t - t0 > 4.0 * tau && bend > visible {
                            for part in [0.5, 1.0, 2.0, 4.0] {
                                let at = t0 + part * tau;
                                push(at, response(s, y0, at, tau));
                            }
                        }
                        response(s, y0, t, tau)
                    }
                    None => v,
                };
                push(t, y);
                last = Some((t, v, y));
            }
            visit(&out_times, &out_values);
        });
    }
}

/// Output of a first-order low-pass at `t`, exact for a straight input that
/// starts when the output is at `y0`.
fn response(input: Segment, y0: f64, t: f64, tau: f64) -> f64 {
    let duration = input.duration();
    if duration <= 0.0 {
        return y0;
    }
    let slope = (input.v1 - input.v0) / duration;
    let elapsed = t - input.t0;
    let settled = input.v0 + slope * (elapsed - tau);
    settled + (y0 - input.v0 + slope * tau) * (-elapsed / tau).exp()
}

/// Normally distributed, and always the same for the same moment.
fn gaussian(t: f64, channel: usize) -> f64 {
    let mut state = t.to_bits() ^ (channel as u64 + 1).wrapping_mul(0x9E37_79B9_7F4A_7C15);
    let mut uniform = || {
        // SplitMix64.
        state = state.wrapping_add(0x9E37_79B9_7F4A_7C15);
        let mut z = state;
        z = (z ^ (z >> 30)).wrapping_mul(0xBF58_476D_1CE4_E5B9);
        z = (z ^ (z >> 27)).wrapping_mul(0x94D0_49BB_1331_11EB);
        (z ^ (z >> 31)) as f64 / u64::MAX as f64
    };
    // Twelve uniform numbers add up to a variance of exactly 1.
    (0..12).map(|_| uniform()).sum::<f64>() - 6.0
}
