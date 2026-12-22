//! The limits of a real oscilloscope input.

use crate::source::{Segment, Source};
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

/// A waveform as a real input passes it on.
///
/// The result depends only on the waveform and on simulated time, so a rewound
/// screen shows the same noise again.
pub struct Limited<S> {
    pub source: S,
    pub front_end: FrontEnd,
    /// Gives each channel noise of its own.
    pub channel: usize,
}

impl<S: Source> Limited<S> {
    fn finish(&self, t: f64, v: f64) -> f32 {
        let FrontEnd { noise, step, .. } = self.front_end;
        let v = if noise > 0.0 { v + noise * gaussian(t, self.channel) } else { v };
        (if step > 0.0 { (v / step).round() * step } else { v }) as f32
    }
}

impl<S: Source> Source for Limited<S> {
    fn range(&self) -> Option<(f64, f64)> {
        self.source.range()
    }

    fn visit(&self, from: f64, to: f64, visit: &mut dyn FnMut(&[f64], &[f32])) {
        if self.front_end == FrontEnd::IDEAL {
            return self.source.visit(from, to, visit);
        }
        let filtered = self.front_end.bandwidth > 0.0;
        let tau = if filtered { 1.0 / (TAU * self.front_end.bandwidth) } else { 0.0 };
        let mut last: Option<(f64, f64, f64)> = None;
        let (mut out_times, mut out_values) = (Vec::new(), Vec::new());
        self.source.visit(from - MEMORY * tau, to, &mut |times, values| {
            out_times.clear();
            out_values.clear();
            let mut push = |t: f64, y: f64| {
                out_times.push(t);
                out_values.push(self.finish(t, y));
            };
            for (&t, &v) in times.iter().zip(values) {
                let v = f64::from(v);
                let y = match last {
                    Some((t0, v0, y0)) if filtered => {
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
                    _ => v,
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
