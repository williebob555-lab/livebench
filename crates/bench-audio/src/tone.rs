//! Finds acoustic feedback: the howl when a live microphone hears the speaker.
//!
//! A tone that is both heard and played is only suspicious, since a generator
//! playing near a microphone looks the same. A howl need not be a clean tone
//! either: a loop that amplifies many pitches at once swells and fades as a
//! mixture, and once a pause has cut a gap into it, the gap goes round with the
//! sound and the howl pulses. So three things get a test: a clean tone, a sound
//! that has gone on evenly for two seconds, and a circuit that follows the
//! microphone while repeating itself. In the test the output falls silent for a
//! moment. If the circuit's own signal then collapses too, the sound was feeding
//! itself. A pulsing sound has to stay away for half a second, since every
//! rhythm has short gaps of its own.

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
    Watching,
    Dipped(Test),
}

/// The output is silenced to see what the source does.
#[derive(Debug, Clone, Copy, PartialEq)]
struct Test {
    /// The source's highest level since the test began.
    highest: f32,
    /// Blocks in a row in which the source had collapsed, and how many prove it.
    collapsed: u32,
    proof: u32,
    /// Blocks until the test ends without a result.
    left: u32,
    /// The same, for a simulation that keeps falling behind.
    gaps_left: u32,
}

const WINDOW: usize = 40;
/// Shorter than a beat of most music, and than `PULSE_PROOF_BLOCKS`.
const LONGEST_ROUND: usize = 8;
const HISTORY: usize = WINDOW + LONGEST_ROUND;

/// The last levels of the circuit and the microphone, in dB, newest last.
#[derive(Debug)]
struct History {
    source: [f32; HISTORY],
    heard: [f32; HISTORY],
    filled: usize,
}

impl History {
    fn new() -> Self {
        Self { source: [0.0; HISTORY], heard: [0.0; HISTORY], filled: 0 }
    }

    fn push(&mut self, source: f32, heard: f32) {
        for (levels, rms, floor) in
            [(&mut self.source, source, -60.0), (&mut self.heard, heard, -90.0)]
        {
            levels.copy_within(1.., 0);
            levels[HISTORY - 1] = (20.0 * rms.log10()).max(floor);
        }
        self.filled = (self.filled + 1).min(HISTORY);
    }

    /// Whether the circuit plays what the microphone hears, and that is what
    /// the circuit played shortly before. Returns their level difference in dB.
    fn goes_round(&self) -> Option<f32> {
        if self.filled < HISTORY {
            return None;
        }
        let source = &self.source[LONGEST_ROUND..];
        let heard = &self.heard[LONGEST_ROUND..];
        // The two are measured at different moments, up to one block apart.
        let follows = likeness(source, heard)
            .max(likeness(&source[1..], &heard[..WINDOW - 1]))
            .max(likeness(&source[..WINDOW - 1], &heard[1..]));
        let repeats = || {
            (2..=LONGEST_ROUND).any(|round| {
                let earlier = &self.source[LONGEST_ROUND - round..HISTORY - round];
                likeness(source, earlier) > 0.75
            })
        };
        (follows > 0.8 && repeats()).then(|| mean(source) - mean(heard))
    }
}

fn mean(x: &[f32]) -> f32 {
    x.iter().sum::<f32>() / x.len() as f32
}

/// Correlation of two level curves. Zero for a curve that hardly moves.
fn likeness(a: &[f32], b: &[f32]) -> f32 {
    let (mean_a, mean_b) = (mean(a), mean(b));
    let (mut aa, mut bb, mut ab) = (0.0, 0.0, 0.0);
    for (a, b) in a.iter().zip(b) {
        let (a, b) = (a - mean_a, b - mean_b);
        aa += a * a;
        bb += b * b;
        ab += a * b;
    }
    let least = 9.0 * a.len() as f32;
    if aa < least || bb < least { 0.0 } else { ab / (aa * bb).sqrt() }
}

/// What a test was about, to recognise the same harmless sound again.
#[derive(Debug, Clone, Copy, Default)]
struct Tested {
    hz: f32,
    /// How much louder the circuit's signal is than the microphone's.
    ratio: f32,
}

/// Decides, once per block, whether the output has to be silenced.
#[derive(Debug)]
pub struct FeedbackGuard {
    stage: Stage,
    /// Blocks in a row with the same clean tone played and heard.
    tones: u32,
    /// Grows while the source stays even, and shrinks quickly when it drops.
    evenness: u32,
    previous: Option<f32>,
    history: History,
    /// Blocks left in which a drop is not held against the sound.
    forgiving: u32,
    /// Blocks to wait before testing the same sound again.
    patience: u32,
    waiting: u32,
    tested: Tested,
}

#[derive(Debug, Clone, Copy, PartialEq)]
pub enum Verdict {
    Clear,
    /// Play nothing while the test runs.
    Dip,
    Feedback,
}

const SUSPICIOUS_TONES: u32 = 4;
const SUSPICIOUS_EVENNESS: u32 = 40;
/// Speech and music drop faster than this within one block, many times in two
/// seconds. A limited howl swells and fades more slowly.
const NATURAL_DROP_DB: f32 = -6.0;
const DROP_PENALTY: u32 = 10;
const GAP_ECHO_BLOCKS: u32 = 10;
/// How far the source has to fall during the dip.
const COLLAPSE_DB: f32 = -20.0;
const DIP_BLOCKS: u32 = 9;
const PULSE_DIP_BLOCKS: u32 = 20;
const PULSE_PROOF_BLOCKS: u32 = 10;
const DIP_GAP_BLOCKS: u32 = 20;
const FIRST_PATIENCE: u32 = 60;
const LONGEST_PATIENCE: u32 = 1200;

impl Default for FeedbackGuard {
    fn default() -> Self {
        Self {
            stage: Stage::Watching,
            tones: 0,
            evenness: 0,
            previous: None,
            history: History::new(),
            forgiving: 0,
            patience: FIRST_PATIENCE,
            waiting: 0,
            tested: Tested::default(),
        }
    }
}

fn same_pitch(a: f32, b: f32) -> bool {
    a > 0.0 && b > 0.0 && (a - b).abs() < 0.04 * a.max(b)
}

impl Tested {
    fn is_like(self, other: Self) -> bool {
        let apart = self.ratio / other.ratio;
        same_pitch(self.hz, other.hz) || (db_to_gain(-6.0)..db_to_gain(6.0)).contains(&apart)
    }
}

impl FeedbackGuard {
    /// The simulation fell behind for a moment, which left a gap in this block.
    /// A loop repeats the gap for a while, so drops soon after it mean little.
    pub fn gap(&mut self, source: Tone, heard: Tone) -> Verdict {
        self.tones = 0;
        self.previous = None;
        self.forgiving = GAP_ECHO_BLOCKS;
        self.history.push(source.rms, heard.rms);
        match &mut self.stage {
            Stage::Watching => Verdict::Clear,
            Stage::Dipped(test) if test.gaps_left == 0 => self.give_up(),
            Stage::Dipped(test) => {
                test.gaps_left -= 1;
                Verdict::Dip
            }
        }
    }

    /// Time was paused or changed, so what comes next is another sound.
    pub fn interrupted(&mut self) -> Verdict {
        self.stage = Stage::Watching;
        self.tones = 0;
        self.previous = None;
        self.history.filled = 0;
        Verdict::Clear
    }

    fn give_up(&mut self) -> Verdict {
        self.interrupted();
        self.waiting = self.patience;
        self.patience = (self.patience * 2).min(LONGEST_PATIENCE);
        Verdict::Clear
    }

    /// `source` is the circuit's signal before volume and dipping, `played_rms`
    /// the level at the sound card, `heard` the microphone.
    pub fn next(&mut self, source: Tone, played_rms: f32, heard: Tone) -> Verdict {
        self.history.push(source.rms, heard.rms);
        let Stage::Dipped(test) = &mut self.stage else {
            return self.watch(source, played_rms, heard);
        };
        if source.rms < test.highest * db_to_gain(COLLAPSE_DB) {
            test.collapsed += 1;
            if test.collapsed >= test.proof {
                *self = Self::default();
                return Verdict::Feedback;
            }
        } else {
            test.collapsed = 0;
            test.highest = test.highest.max(source.rms);
        }
        test.left -= 1;
        if test.left == 0 { self.give_up() } else { Verdict::Dip }
    }

    fn watch(&mut self, source: Tone, played_rms: f32, heard: Tone) -> Verdict {
        self.waiting = self.waiting.saturating_sub(1);
        let dropped = self
            .previous
            .replace(source.rms)
            .is_some_and(|previous| source.rms < previous * db_to_gain(NATURAL_DROP_DB));
        let audible = played_rms > db_to_gain(-40.0) && heard.rms > db_to_gain(-60.0);
        self.forgiving = self.forgiving.saturating_sub(1);
        if dropped && self.forgiving == 0 {
            self.evenness = self.evenness.saturating_sub(DROP_PENALTY);
        } else if audible && !dropped {
            self.evenness = (self.evenness + 1).min(SUSPICIOUS_EVENNESS);
        }
        let tone = audible && heard.rms > db_to_gain(-50.0) && same_pitch(source.hz, heard.hz);
        self.tones = if tone { self.tones + 1 } else { 0 };

        if !audible {
            return Verdict::Clear;
        }
        let even = self.tones >= SUSPICIOUS_TONES || self.evenness >= SUSPICIOUS_EVENNESS;
        let (ratio, proof, left) = if even {
            (source.rms / heard.rms, 1, DIP_BLOCKS)
        } else if let Some(difference) = self.history.goes_round() {
            (db_to_gain(difference), PULSE_PROOF_BLOCKS, PULSE_DIP_BLOCKS)
        } else {
            return Verdict::Clear;
        };
        let now = Tested { hz: source.hz, ratio };
        if !now.is_like(self.tested) {
            self.patience = FIRST_PATIENCE;
        } else if self.waiting > 0 {
            return Verdict::Clear;
        }
        self.tested = now;
        self.tones = 0;
        self.evenness = 0;
        self.stage = Stage::Dipped(Test {
            highest: source.rms,
            collapsed: 0,
            proof,
            left,
            gaps_left: DIP_GAP_BLOCKS,
        });
        Verdict::Dip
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

    #[test]
    fn an_even_mixture_that_dies_with_the_output_is_feedback() {
        let mut guard = FeedbackGuard::default();
        let mut dipped = false;
        for n in 0..60 {
            // Swells and fades by 40 dB, as measured on a real loop.
            let level = db_to_gain(20.0 * (n as f32 * 0.14).sin() - 20.0);
            let source = Tone { rms: if dipped { level * 0.01 } else { level }, hz: 0.0 };
            match guard.next(source, 0.1, Tone { rms: level * 0.1, hz: 0.0 }) {
                Verdict::Dip => dipped = true,
                Verdict::Feedback => return,
                Verdict::Clear => {}
            }
        }
        panic!("missed");
    }

    #[test]
    fn a_rhythm_is_never_interrupted() {
        let mut guard = FeedbackGuard::default();
        for n in 0..1200 {
            // Two beats a second, each fading by 7 dB at first.
            let level = [0.4, 0.17, 0.12, 0.09, 0.07, 0.06, 0.05, 0.05, 0.04, 0.04][n % 10];
            let source = Tone { rms: level, hz: 0.0 };
            assert_eq!(guard.next(source, 0.1, source), Verdict::Clear);
        }
    }

    #[test]
    fn pausing_during_a_test_is_not_feedback() {
        let mut guard = FeedbackGuard::default();
        while guard.next(LOUD, 0.1, LOUD) != Verdict::Dip {}
        assert_eq!(guard.interrupted(), Verdict::Clear);
        assert_eq!(guard.next(Tone::default(), 0.1, LOUD), Verdict::Clear);
    }

    /// The level of a sound that pulses five times a second.
    fn pulse(n: usize) -> f32 {
        [0.4, 0.1, 0.02, 0.005][n % 4]
    }

    #[test]
    fn a_pulsing_loop_is_feedback() {
        let mut guard = FeedbackGuard::default();
        let mut dipped = false;
        for n in 0..90 {
            let level = if dipped { 0.0001 } else { pulse(n) };
            let source = Tone { rms: level, hz: 0.0 };
            match guard.next(source, 0.1, Tone { rms: level * 0.1, hz: 0.0 }) {
                Verdict::Dip => dipped = true,
                Verdict::Feedback => return,
                Verdict::Clear => {}
            }
        }
        panic!("missed");
    }

    #[test]
    fn a_pulsing_generator_is_not_feedback() {
        let mut guard = FeedbackGuard::default();
        let mut dips = 0;
        for n in 0..1200 {
            let tone = Tone { rms: pulse(n), hz: 0.0 };
            match guard.next(tone, 0.1, tone) {
                Verdict::Feedback => panic!("a generator is not feedback"),
                Verdict::Dip => dips += 1,
                Verdict::Clear => {}
            }
        }
        assert!(dips <= 5 * PULSE_DIP_BLOCKS, "{dips}");
    }

    #[test]
    fn a_simulation_that_keeps_falling_behind_does_not_stay_silent() {
        let mut guard = FeedbackGuard::default();
        while guard.next(LOUD, 0.1, LOUD) != Verdict::Dip {}
        let silent = (0..100).filter(|_| guard.gap(LOUD, LOUD) == Verdict::Dip).count();
        assert_eq!(silent, DIP_GAP_BLOCKS as usize);
    }
}
