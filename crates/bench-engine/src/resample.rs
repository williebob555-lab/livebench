//! Turns recorded steps into evenly spaced, band-limited audio samples.

use crate::history::Recorder;
use std::f64::consts::PI;
use std::sync::OnceLock;

/// Half width of the filter in periods of the lower of the two rates.
const HALF: f64 = 24.0;
/// Passband edge as a fraction of that rate.
const CUTOFF: f64 = 0.455;
const PER_PERIOD: usize = 128;

/// Kaiser-windowed sinc, tabulated over one side.
fn table() -> &'static [f64] {
    static TABLE: OnceLock<Vec<f64>> = OnceLock::new();
    TABLE.get_or_init(|| {
        let n = HALF as usize * PER_PERIOD;
        let i0 = |x: f64| {
            let (mut sum, mut term) = (1.0, 1.0);
            for k in 1..40 {
                term *= (x / (2.0 * f64::from(k))).powi(2);
                sum += term;
            }
            sum
        };
        const BETA: f64 = 9.0;
        (0..=n + 1)
            .map(|i| {
                let x = i as f64 / PER_PERIOD as f64;
                let arg = 2.0 * PI * CUTOFF * x;
                let sinc = if x == 0.0 { 1.0 } else { arg.sin() / arg };
                let w = (1.0 - (x / HALF).powi(2)).max(0.0).sqrt();
                sinc * i0(BETA * w) / i0(BETA)
            })
            .collect()
    })
}

fn period(rate: f64, dt: f64) -> f64 {
    (1.0 / rate).max(dt)
}

/// Number of samples from time 0 whose filter lies entirely before `head`.
pub(crate) fn ready(rate: f64, dt: f64, head: f64) -> u64 {
    ((head - HALF * period(rate, dt)) * rate + 1.0).max(0.0) as u64
}

pub(crate) fn render(r: &Recorder, id: u32, rate: f64, dt: f64, first: u64, out: &mut [f32]) {
    if out.is_empty() {
        return;
    }
    let table = table();
    let period = period(rate, dt);
    let reach = HALF * period;
    let t0 = first as f64 / rate;
    let t1 = (first + out.len() as u64 - 1) as f64 / rate;
    let (mut times, mut values) = (Vec::new(), Vec::new());
    r.visit(id, t0 - reach, t1 + reach, |t, v| {
        times.extend_from_slice(t);
        values.extend_from_slice(v);
    });
    let n = times.len();
    let mut start = 0;
    for (k, o) in out.iter_mut().enumerate() {
        let t = (first + k as u64) as f64 / rate;
        while start < n && times[start] < t - reach {
            start += 1;
        }
        // Weighted by the time each step stands for, so uneven steps are fine.
        let (mut sum, mut weights) = (0.0, 0.0);
        let mut i = start;
        while i < n && times[i] <= t + reach {
            let left = if i > 0 { times[i] - times[i - 1] } else { 0.0 };
            let right = if i + 1 < n { times[i + 1] - times[i] } else { 0.0 };
            let x = (times[i] - t).abs() / period * PER_PERIOD as f64;
            let j = x as usize;
            let f = x - j as f64;
            let w = (table[j] * (1.0 - f) + table[j + 1] * f) * (left + right);
            let v = f64::from(values[i]);
            if !v.is_nan() {
                sum += w * v;
                weights += w;
            }
            i += 1;
        }
        *o = if weights.abs() > 1e-30 { (sum / weights) as f32 } else { 0.0 };
    }
}
