//! Automatic measurements.
//!
//! Integrals are exact for the linear waveform between solver steps. Each timing
//! measurement also reports *where* it was taken, so that the display can point
//! at it instead of only printing a number.

use crate::source::{Segment, Source, segments};
use serde::{Deserialize, Serialize};

/// A stretch of time on the waveform.
#[derive(Clone, Copy, Debug, PartialEq, Serialize, Deserialize)]
pub struct Span {
    pub from: f64,
    pub to: f64,
}

/// Results in SI units. Timing results are absent when the visible waveform does
/// not contain what they need, for example less than one full cycle.
#[derive(Clone, Copy, Debug, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Measurements {
    pub min: f64,
    pub max: f64,
    /// Settled high level. Equals `max` unless the waveform has a flat top.
    pub top: f64,
    /// Settled low level. Equals `min` unless the waveform has a flat bottom.
    pub base: f64,
    /// Over whole cycles where possible, otherwise over everything visible.
    pub mean: f64,
    /// RMS including any DC.
    pub rms: f64,
    /// RMS with the mean removed.
    pub ac_rms: f64,
    pub frequency: Option<f64>,
    pub period: Option<f64>,
    /// Fraction of the period spent high, 0 to 1.
    pub duty: Option<f64>,
    pub rise_time: Option<f64>,
    pub fall_time: Option<f64>,
    /// How far the signal overshoots its settled high level, as a fraction of
    /// `top - base`.
    pub overshoot: f64,
    pub cycles: u32,
    /// The whole cycles that `mean`, `rms` and `frequency` cover.
    pub cycles_span: Option<Span>,
    pub period_span: Option<Span>,
    pub rise_span: Option<Span>,
    pub fall_span: Option<Span>,
}

impl Measurements {
    pub fn peak_to_peak(&self) -> f64 {
        self.max - self.min
    }

    pub fn amplitude(&self) -> f64 {
        self.top - self.base
    }
}

const LEVEL_BINS: usize = 256;

pub fn measure(source: &dyn Source, from: f64, to: f64) -> Option<Measurements> {
    let (mut min, mut max) = (f64::INFINITY, f64::NEG_INFINITY);
    segments(source, from, to, |s| {
        min = min.min(s.v0).min(s.v1);
        max = max.max(s.v0).max(s.v1);
    });
    if !(min.is_finite() && max.is_finite()) {
        return None;
    }

    let (base, top) = settled_levels(source, from, to, min, max);
    let amplitude = top - base;
    // Below this, movement is numerical residue rather than a signal.
    let has_signal = amplitude > 1e-9 * (1.0 + max.abs().max(min.abs()));
    let edges = if has_signal {
        edges(source, from, to, base, top)
    } else {
        Edges::default()
    };

    let rising = &edges.rising;
    let falling = &edges.falling;
    let main = if rising.len() >= falling.len() {
        rising
    } else {
        falling
    };
    let cycles = main.len().saturating_sub(1);
    let cycles_span = (cycles > 0).then(|| Span {
        from: main[0],
        to: main[cycles],
    });
    let period = cycles_span.map(|s| (s.to - s.from) / cycles as f64);

    let (a, b) = cycles_span.map_or((from, to), |s| (s.from, s.to));
    let (mean, rms) = mean_and_rms(source, a, b)?;

    Some(Measurements {
        min,
        max,
        top,
        base,
        mean,
        rms,
        ac_rms: (rms * rms - mean * mean).max(0.0).sqrt(),
        frequency: period.map(|p| 1.0 / p),
        period,
        duty: cycles_span
            .zip(period)
            .map(|(s, p)| edges.high_time(s) / (p * cycles as f64)),
        rise_time: average(&edges.rises),
        fall_time: average(&edges.falls),
        overshoot: if has_signal {
            (max - top) / amplitude
        } else {
            0.0
        },
        cycles: cycles as u32,
        cycles_span,
        period_span: (cycles > 0).then(|| Span {
            from: main[0],
            to: main[1],
        }),
        rise_span: edges.rises.first().copied(),
        fall_span: edges.falls.first().copied(),
    })
}

/// Phase of `b` relative to `a` in degrees, -180 to 180. Positive means `b` leads.
pub fn phase_degrees(a: &dyn Source, b: &dyn Source, from: f64, to: f64) -> Option<f64> {
    let (ma, mb) = (measure(a, from, to)?, measure(b, from, to)?);
    let (pa, pb) = (ma.period?, mb.period?);
    if (pa - pb).abs() > 0.02 * pa {
        return None;
    }
    let crossings = |s: &dyn Source, m: &Measurements| {
        // Crossings of the mean, which are unaffected by unequal amplitudes.
        edges(
            s,
            from,
            to,
            m.mean - m.amplitude() / 2.0,
            m.mean + m.amplitude() / 2.0,
        )
        .rising
    };
    let (ca, cb) = (crossings(a, &ma), crossings(b, &mb));
    if ca.is_empty() || cb.is_empty() {
        return None;
    }
    // Averaged as vectors, because 179 and -179 degrees are neighbours.
    let (mut x, mut y) = (0.0, 0.0);
    for t in &ca {
        let nearest = cb
            .iter()
            .min_by(|p, q| (*p - t).abs().total_cmp(&(*q - t).abs()))?;
        let angle = (t - nearest) / pa * std::f64::consts::TAU;
        x += angle.cos();
        y += angle.sin();
    }
    Some(y.atan2(x).to_degrees())
}

/// Mean and RMS, exact for the linear waveform.
pub fn mean_and_rms(source: &dyn Source, from: f64, to: f64) -> Option<(f64, f64)> {
    let (mut time, mut sum, mut squares) = (0.0, 0.0, 0.0);
    let mut only = None;
    segments(source, from, to, |s| {
        let dt = s.duration();
        time += dt;
        sum += dt * 0.5 * (s.v0 + s.v1);
        squares += dt * (s.v0 * s.v0 + s.v0 * s.v1 + s.v1 * s.v1) / 3.0;
        only = Some(s.v1);
    });
    if time > 0.0 {
        Some((sum / time, (squares / time).sqrt()))
    } else {
        only.map(|v| (v, v.abs()))
    }
}

/// Finds flat tops and bottoms from how long the waveform spends at each voltage.
fn settled_levels(source: &dyn Source, from: f64, to: f64, min: f64, max: f64) -> (f64, f64) {
    let range = max - min;
    if range <= 0.0 {
        return (min, max);
    }
    let mut dwell = [0.0f64; LEVEL_BINS];
    let mut weighted = [0.0f64; LEVEL_BINS];
    let mut total = 0.0;
    let bin = |v: f64| (((v - min) / range * LEVEL_BINS as f64) as usize).min(LEVEL_BINS - 1);
    segments(source, from, to, |s| {
        let dt = s.duration();
        total += dt;
        let (lo, hi) = (bin(s.v0.min(s.v1)), bin(s.v0.max(s.v1)));
        let share = dt / (hi - lo + 1) as f64;
        let middle = 0.5 * (s.v0 + s.v1);
        for i in lo..=hi {
            dwell[i] += share;
            let centre = min + (i as f64 + 0.5) * range / LEVEL_BINS as f64;
            weighted[i] += share * if lo == hi { middle } else { centre };
        }
    });
    let level = |bins: std::ops::Range<usize>, fallback: f64| {
        let peak = bins
            .clone()
            .max_by(|&a, &b| dwell[a].total_cmp(&dwell[b]))
            .unwrap_or(0);
        // A settled level may straddle a bin boundary, so include its neighbours.
        let near = peak.saturating_sub(1).max(bins.start)..(peak + 2).min(bins.end);
        let time: f64 = near.clone().map(|i| dwell[i]).sum();
        // A sine spends about 7% of its time in the outer three bins; a settled
        // level holds clearly more.
        if time > 0.12 * total {
            near.map(|i| weighted[i]).sum::<f64>() / time
        } else {
            fallback
        }
    };
    let base = level(0..LEVEL_BINS * 2 / 5, min);
    let top = level(LEVEL_BINS * 3 / 5..LEVEL_BINS, max);
    (base, top)
}

#[derive(Default)]
struct Edges {
    /// Mid-level crossings.
    rising: Vec<f64>,
    falling: Vec<f64>,
    /// 10% to 90% transitions.
    rises: Vec<Span>,
    falls: Vec<Span>,
}

impl Edges {
    /// Time spent above the middle level inside `span`, which starts and ends on
    /// edges of the same direction.
    fn high_time(&self, span: Span) -> f64 {
        let inside = |t: &&f64| **t >= span.from && **t <= span.to;
        if self.rising.first() == Some(&span.from) {
            let ups = self.rising.iter().filter(|t| **t < span.to);
            let downs = self.falling.iter().filter(inside);
            ups.zip(downs).map(|(up, down)| down - up).sum()
        } else {
            let downs = self.falling.iter().filter(|t| **t < span.to);
            let ups = self.rising.iter().filter(inside);
            let low: f64 = downs.zip(ups).map(|(down, up)| up - down).sum();
            (span.to - span.from) - low
        }
    }
}

fn edges(source: &dyn Source, from: f64, to: f64, base: f64, top: f64) -> Edges {
    let swing = top - base;
    let (low, mid, high) = (base + 0.1 * swing, base + 0.5 * swing, base + 0.9 * swing);
    // An edge counts once the signal has travelled from below 40% to above 60%,
    // or back, so ripple around the middle is not mistaken for cycles.
    let (lower, upper) = (base + 0.4 * swing, base + 0.6 * swing);
    let mut out = Edges::default();
    let mut state: Option<bool> = None;
    let (mut mid_up, mut mid_down) = (None, None);
    let (mut left_low, mut left_high) = (None, None);

    segments(source, from, to, |s: Segment| {
        let up = |level: f64| s.v0 < level && s.v1 >= level;
        let down = |level: f64| s.v0 > level && s.v1 <= level;
        if up(low) {
            left_low = Some(s.crossing(low));
        }
        if down(high) {
            left_high = Some(s.crossing(high));
        }
        if up(mid) {
            mid_up = Some(s.crossing(mid));
        }
        if down(mid) {
            mid_down = Some(s.crossing(mid));
        }
        if s.v1 >= upper && state != Some(true) {
            if let (Some(false), Some(t)) = (state, mid_up) {
                out.rising.push(t);
            }
            state = Some(true);
        } else if s.v1 <= lower && state != Some(false) {
            if let (Some(true), Some(t)) = (state, mid_down) {
                out.falling.push(t);
            }
            state = Some(false);
        }
        if up(high)
            && let Some(t) = left_low.take()
        {
            out.rises.push(Span {
                from: t,
                to: s.crossing(high),
            });
        }
        if down(low) {
            left_low = None;
            if let Some(t) = left_high.take() {
                out.falls.push(Span {
                    from: t,
                    to: s.crossing(low),
                });
            }
        }
        if up(high) {
            left_high = None;
        }
    });
    out
}

fn average(spans: &[Span]) -> Option<f64> {
    (!spans.is_empty())
        .then(|| spans.iter().map(|s| s.to - s.from).sum::<f64>() / spans.len() as f64)
}
