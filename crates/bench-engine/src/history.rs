//! Full-resolution recordings of chosen signals.

use crate::netlist::Net;
use serde::{Deserialize, Serialize};
use std::collections::{HashMap, VecDeque};

/// One terminal of a device.
#[derive(Clone, Debug, PartialEq, Eq, Hash, Serialize, Deserialize)]
pub struct Pin {
    pub device: String,
    pub terminal: usize,
}

/// Something that can be recorded.
#[derive(Clone, Debug, PartialEq, Eq, Hash, Serialize, Deserialize)]
#[serde(tag = "kind", rename_all = "snake_case")]
pub enum Signal {
    /// Voltage from `plus` to `minus`.
    Voltage { plus: Net, minus: Net },
    /// Voltage from one device terminal to another, or to ground. Unlike net
    /// numbers, which may be given anew with every edit, this keeps its meaning
    /// for as long as the devices exist.
    Between { plus: Pin, minus: Option<Pin> },
    /// Current into a terminal.
    Current { device: String, terminal: usize },
    /// Power flowing into a device: what it burns, stores or, if negative, delivers.
    Power { device: String },
    /// A named state, such as `temperature` or `displacement`.
    State { device: String, state: String },
    /// What an audio output or speaker plays, at full scale 1.
    Output { device: String },
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash, Serialize, Deserialize)]
pub struct SignalId(pub u32);

const CHUNK: usize = 4096;
/// Values per entry of a column's summary.
const BLOCK: usize = 64;

#[derive(Default)]
struct Column {
    /// `NaN` where the signal was not being recorded.
    values: Vec<f32>,
    /// Smallest and largest value of each complete block.
    blocks: Vec<(f32, f32)>,
}

struct Chunk {
    first: u64,
    times: Vec<f64>,
    columns: HashMap<u32, Column>,
}

#[derive(Default)]
pub(crate) struct Recorder {
    chunks: VecDeque<Chunk>,
}

fn extend(range: (f32, f32), v: f32) -> (f32, f32) {
    // `min` and `max` ignore NaN.
    (range.0.min(v), range.1.max(v))
}
const EMPTY: (f32, f32) = (f32::INFINITY, f32::NEG_INFINITY);

impl Recorder {
    /// Appends step `step`. Steps must come in order without gaps.
    pub fn push(&mut self, step: u64, time: f64, values: impl Iterator<Item = (u32, f32)>) {
        if self.chunks.back().is_none_or(|c| c.times.len() == CHUNK) {
            self.chunks.push_back(Chunk {
                first: step,
                times: Vec::with_capacity(CHUNK),
                columns: HashMap::new(),
            });
        }
        let c = self.chunks.back_mut().expect("just ensured");
        debug_assert_eq!(c.first + c.times.len() as u64, step);
        let row = c.times.len();
        c.times.push(time);
        for (id, v) in values {
            c.columns.entry(id).or_default().put(row, v);
        }
    }

    /// Writes one value of a signal recorded after the fact.
    pub fn fill(&mut self, id: u32, step: u64, v: f32) {
        let i = self.chunks.partition_point(|c| c.first + c.times.len() as u64 <= step);
        if let Some(c) = self.chunks.get_mut(i).filter(|c| c.first <= step) {
            let row = (step - c.first) as usize;
            c.columns.entry(id).or_default().put(row, v);
        }
    }

    /// Whether a value of the signal is known for `step`.
    pub fn knows(&self, id: u32, step: u64) -> bool {
        let i = self.chunks.partition_point(|c| c.first + c.times.len() as u64 <= step);
        self.chunks.get(i).filter(|c| c.first <= step).is_some_and(|c| {
            let row = (step - c.first) as usize;
            c.columns.get(&id).and_then(|c| c.values.get(row)).is_some_and(|v| !v.is_nan())
        })
    }

    pub fn forget(&mut self, id: u32) {
        for c in &mut self.chunks {
            c.columns.remove(&id);
        }
    }

    /// Drops everything after `step`.
    pub fn truncate(&mut self, step: u64) {
        while self.chunks.back().is_some_and(|c| c.first > step) {
            self.chunks.pop_back();
        }
        if let Some(c) = self.chunks.back_mut() {
            let keep = (step - c.first + 1) as usize;
            c.times.truncate(keep);
            for col in c.columns.values_mut() {
                col.values.truncate(keep);
                col.blocks.truncate(keep / BLOCK);
            }
        }
    }

    /// Drops whole chunks before `step`.
    pub fn trim(&mut self, step: u64) {
        while self.chunks.len() > 1 && self.chunks[1].first <= step {
            self.chunks.pop_front();
        }
    }

    pub fn bytes(&self) -> usize {
        self.chunks.iter().map(|c| CHUNK * (8 + 5 * c.columns.len())).sum()
    }

    /// First step whose removal would free about a tenth of the memory.
    pub fn tenth(&self) -> Option<u64> {
        self.chunks.get((self.chunks.len() / 10).max(1)).map(|c| c.first)
    }

    /// Calls `f` with runs of times and values covering `from..=to`, plus one
    /// sample on either side. Values are `NaN` where nothing was recorded.
    pub fn visit(&self, id: u32, from: f64, to: f64, mut f: impl FnMut(&[f64], &[f32])) {
        let start = self.chunks.partition_point(|c| c.times.last().is_some_and(|&t| t < from));
        // The sample before the range may be the last of the previous chunk.
        let mut i = start.saturating_sub(1);
        while let Some(c) = self.chunks.get(i) {
            let a = c.times.partition_point(|&t| t < from);
            let b = c.times.partition_point(|&t| t <= to);
            let next_starts_in_range =
                self.chunks.get(i + 1).is_some_and(|n| n.times.first().is_some_and(|&t| t >= from));
            let a =
                if a == c.times.len() && !next_starts_in_range { a } else { a.saturating_sub(1) };
            let previous_ended_past =
                i > 0 && self.chunks[i - 1].times.last().is_some_and(|&t| t > to);
            if previous_ended_past {
                break;
            }
            let b = (b + 1).min(c.times.len());
            if a < b
                && let Some(col) = c.columns.get(&id)
            {
                let b = b.min(col.values.len());
                if a < b {
                    f(&c.times[a..b], &col.values[a..b]);
                }
            }
            if c.times.last().is_some_and(|&t| t > to) {
                break;
            }
            i += 1;
        }
    }

    /// Smallest and largest value in each of `out.len()` equal slices of
    /// `from..to`. A slice without samples of its own is interpolated.
    pub fn columns(&self, id: u32, from: f64, to: f64, out: &mut [(f32, f32)]) {
        out.fill(EMPTY);
        let n = out.len();
        if n == 0 || to <= from {
            return;
        }
        let scale = n as f64 / (to - from);
        let mut last: Option<(f64, f32)> = None;
        let start = self.chunks.partition_point(|c| c.times.last().is_some_and(|&t| t < from));
        for c in self.chunks.iter().skip(start.saturating_sub(1)) {
            if c.times.first().is_some_and(|&t| t > to) && last.is_none_or(|(t, _)| t > to) {
                break;
            }
            let Some(col) = c.columns.get(&id) else {
                last = None;
                continue;
            };
            let len = col.values.len().min(c.times.len());
            let mut r = c.times[..len].partition_point(|&t| t < from).saturating_sub(1);
            while r < len {
                let slot = |t: f64| ((t - from) * scale).floor();
                // A whole block inside one slice needs no closer look.
                if r % BLOCK == 0 && r + BLOCK <= len && r / BLOCK < col.blocks.len() {
                    let (s0, s1) = (slot(c.times[r]), slot(c.times[r + BLOCK - 1]));
                    if s0 == s1 && s0 >= 0.0 && s0 < n as f64 {
                        let b = col.blocks[r / BLOCK];
                        let o = &mut out[s0 as usize];
                        *o = (o.0.min(b.0), o.1.max(b.1));
                        r += BLOCK;
                        last = Some((c.times[r - 1], col.values[r - 1]));
                        continue;
                    }
                }
                let (t, v) = (c.times[r], col.values[r]);
                if let Some((t0, v0)) = last.filter(|(_, v0)| !v0.is_nan() && !v.is_nan()) {
                    // Connect the dots across slices between two samples.
                    let first = slot(t0).max(-1.0) as i64 + 1;
                    let end = slot(t).min(n as f64 - 1.0) as i64;
                    for k in first..=end {
                        let edge = from + k as f64 / scale;
                        let f = ((edge - t0) / (t - t0)).clamp(0.0, 1.0) as f32;
                        let at = v0 + (v - v0) * f;
                        let k = k as usize;
                        out[k] = extend(out[k], at);
                        if k > 0 {
                            out[k - 1] = extend(out[k - 1], at);
                        }
                    }
                }
                let s = slot(t);
                if s >= 0.0 && s < n as f64 {
                    out[s as usize] = extend(out[s as usize], v);
                }
                last = Some((t, v));
                if t > to {
                    return clean(out);
                }
                r += 1;
            }
        }
        clean(out);
    }
}

fn clean(out: &mut [(f32, f32)]) {
    for o in out {
        if o.0 > o.1 {
            *o = (f32::NAN, f32::NAN);
        }
    }
}

impl Column {
    fn put(&mut self, row: usize, v: f32) {
        if row >= self.values.len() {
            self.values.resize(row, f32::NAN);
            self.values.push(v);
        } else {
            self.values[row] = v;
        }
        // Summaries of blocks completed so far, including skipped ones.
        while (self.blocks.len() + 1) * BLOCK <= self.values.len() {
            let b = self.blocks.len() * BLOCK;
            let range = self.values[b..b + BLOCK].iter().fold(EMPTY, |r, &v| extend(r, v));
            self.blocks.push(range);
        }
        let b = row / BLOCK;
        if b < self.blocks.len()
            && (b + 1) * BLOCK < self.values.len() + usize::from(row + 1 < self.values.len())
        {
            self.blocks[b] = extend(self.blocks[b], v);
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn ramp(n: usize) -> Recorder {
        let mut r = Recorder::default();
        for i in 0..n {
            r.push(i as u64, i as f64, [(0u32, i as f32)].into_iter());
        }
        r
    }

    #[test]
    fn visiting_gives_each_sample_once_with_a_neighbour_on_each_side() {
        let r = ramp(3 * CHUNK);
        for (from, to) in
            [(10.0, 20.0), (4090.0, 4100.0), (4096.0, 4096.0), (5.5, 9000.5), (4095.5, 4095.6)]
        {
            let mut seen = Vec::new();
            r.visit(0, from, to, |t, v| {
                assert_eq!(t.len(), v.len());
                seen.extend_from_slice(t);
            });
            let want: Vec<f64> =
                ((from.ceil() as i64 - 1)..=(to.floor() as i64 + 1)).map(|i| i as f64).collect();
            assert_eq!(seen, want, "{from}..{to}");
        }
    }

    #[test]
    fn columns_match_a_direct_search() {
        let mut r = Recorder::default();
        let f = |i: usize| ((i as f64 * 0.37).sin() * 100.0) as f32;
        let n = 2 * CHUNK + 100;
        for i in 0..n {
            r.push(i as u64, i as f64, [(0u32, f(i))].into_iter());
        }
        let mut out = vec![(0.0, 0.0); 40];
        r.columns(0, 0.0, 8000.0, &mut out);
        for (k, o) in out.iter().enumerate() {
            let own = (k * 200..(k + 1) * 200).map(f).fold(EMPTY, extend);
            assert!(o.0 <= own.0 && o.1 >= own.1);
            assert!(o.0 >= own.0 - 60.0 && o.1 <= own.1 + 60.0);
        }
        // Zoomed in further than the samples: interpolated, without holes.
        let mut out = vec![(0.0, 0.0); 50];
        r.columns(0, 100.2, 103.7, &mut out);
        assert!(out.iter().all(|o| o.0.is_finite() && o.1.is_finite()));
    }

    #[test]
    fn truncating_and_filling_late() {
        let mut r = ramp(CHUNK + 10);
        r.truncate(100);
        for s in 0..=100u64 {
            r.fill(7, s, -(s as f32));
        }
        let mut last = 0.0;
        r.visit(7, 0.0, 1e9, |_, v| last = v[v.len() - 1]);
        assert_eq!(last, -100.0);
        r.push(101, 101.0, [(0u32, 5.0)].into_iter());
    }
}
