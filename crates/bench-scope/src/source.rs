//! Reading waveforms.

use serde::{Deserialize, Serialize};

/// A waveform made of solver steps. Values between steps are linear.
///
/// Times never decrease. Two samples may share a time, which is an
/// instantaneous step.
pub trait Source {
    /// First and last retained time, or `None` when there is nothing yet.
    fn range(&self) -> Option<(f64, f64)>;

    /// Up to when the waveform is decided by what has happened by `t`. Earlier than `t` for a
    /// sampled waveform, whose next sample is still to come.
    fn known_until(&self, t: f64) -> f64 {
        t
    }

    /// Calls `visit` with consecutive runs of `(times, values)` that cover
    /// `from..=to`, in order. The runs include the nearest sample outside each
    /// end, where one exists, so that the ends can be interpolated.
    fn visit(&self, from: f64, to: f64, visit: &mut dyn FnMut(&[f64], &[f32]));
}

/// A straight piece of waveform.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Segment {
    pub t0: f64,
    pub v0: f64,
    pub t1: f64,
    pub v1: f64,
}

impl Segment {
    pub fn duration(&self) -> f64 {
        self.t1 - self.t0
    }

    pub fn at(&self, t: f64) -> f64 {
        if t <= self.t0 || self.t1 <= self.t0 {
            self.v0
        } else if t >= self.t1 {
            self.v1
        } else {
            self.v0 + (self.v1 - self.v0) * ((t - self.t0) / (self.t1 - self.t0))
        }
    }

    /// When the segment passes `level`. Only meaningful if it does.
    pub fn crossing(&self, level: f64) -> f64 {
        if self.v1 == self.v0 {
            return self.t0;
        }
        let x = ((level - self.v0) / (self.v1 - self.v0)).clamp(0.0, 1.0);
        self.t0 + x * (self.t1 - self.t0)
    }
}

/// Calls `f` for every straight piece in `from..=to`, clipped to that range.
pub fn segments(source: &dyn Source, from: f64, to: f64, mut f: impl FnMut(Segment)) {
    if from.is_nan() || to.is_nan() || to < from {
        return;
    }
    let mut last: Option<(f64, f64)> = None;
    source.visit(from, to, &mut |times, values| {
        for (&t, &v) in times.iter().zip(values) {
            let v = f64::from(v);
            if let Some((t0, v0)) = last {
                let whole = Segment { t0, v0, t1: t, v1: v };
                if t >= from && t0 <= to && (t > from || t0 == t) && (t0 < to || t0 == t) {
                    f(Segment {
                        t0: t0.max(from),
                        v0: if t0 < from { whole.at(from) } else { v0 },
                        t1: t.min(to),
                        v1: if t > to { whole.at(to) } else { v },
                    });
                }
            }
            last = Some((t, v));
        }
    });
}

/// A waveform held in memory.
#[derive(Clone, Debug, Default, PartialEq)]
pub struct Record {
    times: Vec<f64>,
    values: Vec<f32>,
}

impl Record {
    pub fn new() -> Self {
        Self::default()
    }

    /// Appends a sample. Samples that go back in time are refused.
    pub fn push(&mut self, t: f64, v: f64) -> bool {
        if self.times.last().is_some_and(|&last| t < last) || t.is_nan() {
            return false;
        }
        self.times.push(t);
        self.values.push(v as f32);
        true
    }

    /// Samples `f` every `dt` from `from` to `to`.
    pub fn sampled(from: f64, to: f64, dt: f64, f: impl Fn(f64) -> f64) -> Self {
        let mut record = Self::new();
        let count = ((to - from) / dt).round() as usize;
        for i in 0..=count {
            let t = from + i as f64 * dt;
            record.push(t, f(t));
        }
        record
    }

    /// Discards everything after `t`.
    pub fn truncate(&mut self, t: f64) {
        let keep = self.times.partition_point(|&x| x <= t);
        self.times.truncate(keep);
        self.values.truncate(keep);
    }

    pub fn len(&self) -> usize {
        self.times.len()
    }

    pub fn is_empty(&self) -> bool {
        self.times.is_empty()
    }

    /// Combines two waveforms, as a scope's maths channel does.
    pub fn combined(a: &dyn Source, b: &dyn Source, op: MathOp, from: f64, to: f64) -> Self {
        let mut out = Self::new();
        together(a, b, from, to, |t, a, b| {
            out.push(t, op.apply(a, b));
        });
        out
    }

    /// The lower of two waveforms, with a corner where one takes over from the other.
    pub fn lowest(a: &dyn Source, b: &dyn Source, from: f64, to: f64) -> Self {
        let mut out = Self::new();
        let mut last: Option<(f64, f64, f64)> = None;
        together(a, b, from, to, |t, a, b| {
            if let Some((t0, a0, b0)) = last
                && (a0 - b0) * (a - b) < 0.0
            {
                let meet = Segment { t0, v0: a0 - b0, t1: t, v1: a - b }.crossing(0.0);
                out.push(meet, Segment { t0, v0: a0, t1: t, v1: a }.at(meet));
            }
            out.push(t, a.min(b));
            last = Some((t, a, b));
        });
        out
    }

    fn copied(source: &dyn Source, from: f64, to: f64) -> Self {
        let mut out = Self::new();
        source.visit(from, to, &mut |t, v| {
            out.times.extend_from_slice(t);
            out.values.extend_from_slice(v);
        });
        out
    }

    /// The value at `t`, where `next` is the first sample not before `t`.
    fn value_near(&self, next: usize, t: f64) -> f64 {
        if next == 0 || self.times[next] == t {
            return f64::from(self.values[next]);
        }
        Segment {
            t0: self.times[next - 1],
            v0: f64::from(self.values[next - 1]),
            t1: self.times[next],
            v1: f64::from(self.values[next]),
        }
        .at(t)
    }
}

/// Calls `f` with the time and both values at every corner of either waveform, so that neither
/// loses one.
fn together(a: &dyn Source, b: &dyn Source, from: f64, to: f64, mut f: impl FnMut(f64, f64, f64)) {
    let (a, b) = (Record::copied(a, from, to), Record::copied(b, from, to));
    let (mut i, mut j) = (0, 0);
    while i < a.len() && j < b.len() {
        let (ta, tb) = (a.times[i], b.times[j]);
        let t = ta.min(tb);
        if t >= a.times[0].max(b.times[0]) {
            f(t, a.value_near(i, t), b.value_near(j, t));
        }
        i += usize::from(ta <= tb);
        j += usize::from(tb <= ta);
    }
}

impl Source for Record {
    fn range(&self) -> Option<(f64, f64)> {
        Some((*self.times.first()?, *self.times.last()?))
    }

    fn visit(&self, from: f64, to: f64, visit: &mut dyn FnMut(&[f64], &[f32])) {
        let start = self.times.partition_point(|&t| t < from).saturating_sub(1);
        let end = (self.times.partition_point(|&t| t <= to) + 1).min(self.times.len());
        if start < end {
            visit(&self.times[start..end], &self.values[start..end]);
        }
    }
}

/// What a maths channel does with its two inputs.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum MathOp {
    Add,
    Subtract,
    Multiply,
}

impl MathOp {
    fn apply(self, a: f64, b: f64) -> f64 {
        match self {
            Self::Add => a + b,
            Self::Subtract => a - b,
            Self::Multiply => a * b,
        }
    }
}
