//! Reducing a stretch of waveform to screen columns.

use crate::source::{Segment, Source, segments};

/// Lowest and highest value in each column. Columns without data are NaN.
///
/// Every sample counts, however brief, so a glitch far narrower than a column is
/// still drawn. Neighbouring columns share the value at their boundary, so the
/// trace has no gaps.
#[derive(Clone, Debug, Default, PartialEq)]
pub struct Columns {
    pub min: Vec<f32>,
    pub max: Vec<f32>,
}

pub fn columns(source: &dyn Source, from: f64, to: f64, count: usize) -> Columns {
    let mut out = Columns {
        min: vec![f32::NAN; count],
        max: vec![f32::NAN; count],
    };
    let width = (to - from) / count as f64;
    if count == 0 || width.is_nan() || width <= 0.0 {
        return out;
    }
    let mut add = |column: usize, v: f64| {
        // `min` and `max` return the other operand when one is NaN.
        out.min[column] = out.min[column].min(v as f32);
        out.max[column] = out.max[column].max(v as f32);
    };
    segments(source, from, to, |s| {
        let column = |t: f64| (((t - from) / width) as usize).min(count - 1);
        let (first, last) = (column(s.t0), column(s.t1));
        add(first, s.v0);
        for boundary in first + 1..=last {
            let v = s.at(from + boundary as f64 * width);
            add(boundary - 1, v);
            add(boundary, v);
        }
        add(last, s.v1);
    });
    out
}

/// Values at `count` evenly spaced times. Times without data are NaN.
/// Used for X-Y display, where both channels need the same instants.
pub fn points(source: &dyn Source, from: f64, to: f64, count: usize) -> Vec<f32> {
    let mut out = vec![f32::NAN; count];
    if count < 2 || to.is_nan() || from.is_nan() || to <= from {
        return out;
    }
    let step = (to - from) / (count - 1) as f64;
    segments(source, from, to, |s| {
        let first = ((s.t0 - from) / step - 1e-9).ceil().max(0.0) as usize;
        let last = (((s.t1 - from) / step + 1e-9) as usize).min(count - 1);
        for (i, slot) in out.iter_mut().enumerate().take(last + 1).skip(first) {
            *slot = s.at(from + i as f64 * step) as f32;
        }
    });
    out
}

/// Mean value in each of `count` equal intervals, exact for the linear waveform.
/// Intervals that are not fully covered by data make the result `None`.
pub fn averages(source: &dyn Source, from: f64, to: f64, count: usize) -> Option<Vec<f64>> {
    let width = (to - from) / count as f64;
    if count == 0 || width.is_nan() || width <= 0.0 {
        return None;
    }
    let mut out = vec![0.0; count];
    let mut covered = 0.0;
    segments(source, from, to, |s: Segment| {
        covered += s.duration();
        let index = |t: f64| (((t - from) / width) as usize).min(count - 1);
        let (first, last) = (index(s.t0), index(s.t1));
        let mut start = s.t0;
        for (i, slot) in out.iter_mut().enumerate().take(last + 1).skip(first) {
            let end = if i == last {
                s.t1
            } else {
                from + (i + 1) as f64 * width
            };
            *slot += (end - start) * 0.5 * (s.at(start) + s.at(end)) / width;
            start = end;
        }
    });
    (covered >= (to - from) - 0.5 * width).then_some(out)
}
