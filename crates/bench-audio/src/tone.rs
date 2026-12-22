//! Finds acoustic feedback: the howl when a live microphone hears the speaker.
//!
//! A tone that is both heard and played is only suspicious, since a generator
//! playing near a microphone looks the same. So the output is dipped for a
//! moment. If the circuit's own signal then collapses too, the sound was
//! feeding itself.

use crate::dsp::{AtomicF32, db_to_gain};

const BLOCK_SECONDS: f32 = 0.05;

/// Level and pitch of a signal, measured in short blocks.
#[derive(Debug, Clone, Copy, Default, PartialEq)]
pub struct Tone {
    pub rms: f32,
    /// Zero when the block was not a steady tone.
    pub hz: f32,
}

/// Published by one audio callback and read by the other.
#[derive(Debug, Default)]
pub struct SharedTone {
    rms: AtomicF32,
    hz: AtomicF32,
}

impl SharedTone {
    pub fn store(&self, tone: Tone) {
        self.rms.store(tone.rms);
        self.hz.store(tone.hz);
    }
    pub fn load(&self) -> Tone {
        Tone { rms: self.rms.load(), hz: self.hz.load() }
    }
}

#[derive(Debug)]
pub struct ToneTracker {
    rate: f32,
    block: u32,
    count: u32,
    power: f32,
    previous: f32,
    /// Time since the last upward zero crossing, in samples.
    since: f32,
    periods: f32,
    period_sum: f32,
    period_squares: f32,
    armed: bool,
}

impl ToneTracker {
    pub fn new(rate: u32) -> Self {
        Self {
            rate: rate as f32,
            block: (BLOCK_SECONDS * rate as f32) as u32,
            count: 0,
            power: 0.0,
            previous: 0.0,
            since: 0.0,
            periods: 0.0,
            period_sum: 0.0,
            period_squares: 0.0,
            armed: false,
        }
    }

    /// Returns a measurement at the end of each block.
    pub fn next(&mut self, x: f32) -> Option<Tone> {
        self.power += x * x;
        self.since += 1.0;
        if self.previous < 0.0 && x >= 0.0 {
            let fraction = x / (x - self.previous);
            let period = self.since - fraction;
            if self.armed {
                self.periods += 1.0;
                self.period_sum += period;
                self.period_squares += period * period;
            }
            self.armed = true;
            self.since = fraction;
        }
        self.previous = x;
        self.count += 1;
        if self.count < self.block {
            return None;
        }
        let rms = (self.power / self.count as f32).sqrt();
        let mut hz = 0.0;
        if self.periods >= 4.0 {
            let mean = self.period_sum / self.periods;
            let variance = (self.period_squares / self.periods - mean * mean).max(0.0);
            if variance.sqrt() < mean * 0.05 + 0.1 {
                hz = self.rate / mean;
            }
        }
        self.count = 0;
        self.power = 0.0;
        self.periods = 0.0;
        self.period_sum = 0.0;
        self.period_squares = 0.0;
        Some(Tone { rms, hz })
    }
}

#[derive(Debug, Clone, Copy, PartialEq)]
enum Stage {
    /// Blocks in a row that looked suspicious.
    Watching(u32),
    /// Output dipped; the source's level before the dip, and blocks since.
    Dipped { before: f32, blocks: u32 },
}

/// Decides, once per block, whether the output has to be silenced.
#[derive(Debug)]
pub struct FeedbackGuard {
    stage: Stage,
    /// Blocks to wait before testing the same tone again.
    patience: u32,
    waiting: u32,
    tested_hz: f32,
}

#[derive(Debug, Clone, Copy, PartialEq)]
pub enum Verdict {
    Clear,
    /// Play this quietly while the test runs.
    Dip,
    Feedback,
}

const SUSPICIOUS_BLOCKS: u32 = 4;
const DIP_BLOCKS: u32 = 9;
const FIRST_PATIENCE: u32 = 60;
const LONGEST_PATIENCE: u32 = 1200;

impl Default for FeedbackGuard {
    fn default() -> Self {
        Self { stage: Stage::Watching(0), patience: FIRST_PATIENCE, waiting: 0, tested_hz: 0.0 }
    }
}

fn same_pitch(a: f32, b: f32) -> bool {
    a > 0.0 && b > 0.0 && (a - b).abs() < 0.04 * a.max(b)
}

impl FeedbackGuard {
    /// `source` is the circuit's signal before volume and dipping, `played_rms`
    /// the level at the sound card, `heard` the microphone.
    pub fn next(&mut self, source: Tone, played_rms: f32, heard: Tone) -> Verdict {
        match self.stage {
            Stage::Watching(blocks) => {
                self.waiting = self.waiting.saturating_sub(1);
                let suspicious = same_pitch(source.hz, heard.hz)
                    && played_rms > db_to_gain(-40.0)
                    && heard.rms > db_to_gain(-50.0);
                if !suspicious {
                    self.stage = Stage::Watching(0);
                    return Verdict::Clear;
                }
                if self.waiting > 0 && same_pitch(source.hz, self.tested_hz) {
                    return Verdict::Clear;
                }
                if blocks + 1 < SUSPICIOUS_BLOCKS {
                    self.stage = Stage::Watching(blocks + 1);
                    return Verdict::Clear;
                }
                if !same_pitch(source.hz, self.tested_hz) {
                    self.patience = FIRST_PATIENCE;
                }
                self.tested_hz = source.hz;
                self.stage = Stage::Dipped { before: source.rms, blocks: 0 };
                Verdict::Dip
            }
            Stage::Dipped { before, blocks } => {
                if source.rms < before * db_to_gain(-10.0) {
                    *self = Self::default();
                    return Verdict::Feedback;
                }
                if blocks + 1 >= DIP_BLOCKS {
                    self.stage = Stage::Watching(0);
                    self.waiting = self.patience;
                    self.patience = (self.patience * 2).min(LONGEST_PATIENCE);
                    return Verdict::Clear;
                }
                self.stage = Stage::Dipped { before, blocks: blocks + 1 };
                Verdict::Dip
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn measure(signal: impl Fn(f32) -> f32) -> Tone {
        let mut tracker = ToneTracker::new(48_000);
        let mut last = Tone::default();
        for n in 0..9600 {
            if let Some(tone) = tracker.next(signal(n as f32 / 48_000.0)) {
                last = tone;
            }
        }
        last
    }

    #[test]
    fn recognises_tones_and_rejects_chords() {
        for hz in [120.0, 1000.0, 3150.0, 9000.0] {
            let tone = measure(|t| (std::f32::consts::TAU * hz * t).sin());
            assert!((tone.hz - hz).abs() < hz * 0.01, "{hz}: {tone:?}");
            assert!((tone.rms - 0.707).abs() < 0.02);
        }
        let w = std::f32::consts::TAU;
        let chord =
            measure(|t| (w * 261.0 * t).sin() + (w * 329.0 * t).sin() + (w * 622.0 * t).sin());
        assert_eq!(chord.hz, 0.0);
    }

    const LOUD: Tone = Tone { rms: 0.3, hz: 2000.0 };

    #[test]
    fn a_generator_near_the_microphone_is_left_alone() {
        let mut guard = FeedbackGuard::default();
        let mut dips = 0;
        for _ in 0..1200 {
            match guard.next(LOUD, 0.1, LOUD) {
                Verdict::Feedback => panic!("a generator is not feedback"),
                Verdict::Dip => dips += 1,
                Verdict::Clear => {}
            }
        }
        // One minute of tone: a few short tests, ever further apart.
        assert!(dips <= 5 * 10, "{dips}");
    }

    #[test]
    fn a_loop_that_dies_with_the_output_is_feedback() {
        let mut guard = FeedbackGuard::default();
        let mut level = 0.3;
        for _ in 0..20 {
            let source = Tone { rms: level, hz: 2000.0 };
            match guard.next(source, 0.1, source) {
                Verdict::Dip => level *= 0.4,
                Verdict::Feedback => return,
                Verdict::Clear => {}
            }
        }
        panic!("missed");
    }
}
