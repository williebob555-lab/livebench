//! The last stage before the sound card. Whatever a circuit does, the signal
//! that leaves here has no DC, no invalid numbers, no peaks above a ceiling and
//! no sustained loudness above a limit. None of it can be switched off.

use crate::dsp::{DcBlocker, db_to_gain, time_constant};
use serde::{Deserialize, Serialize};

/// How loud the output may get, relative to the device's own maximum. The
/// device's volume knob sits after this, so these are not sound pressure levels.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum SafetyLevel {
    /// For headphones and late evenings.
    Gentle,
    #[default]
    Standard,
    /// For equipment with its own volume control.
    FullRange,
}

impl SafetyLevel {
    /// Highest peak, in dBFS.
    pub fn ceiling_db(self) -> f32 {
        match self {
            Self::Gentle => -12.0,
            Self::Standard => -6.0,
            Self::FullRange => -1.0,
        }
    }
    /// Highest sustained level, in dBFS RMS.
    pub fn sustained_db(self) -> f32 {
        match self {
            Self::Gentle => -26.0,
            Self::Standard => -20.0,
            Self::FullRange => -12.0,
        }
    }
    pub(crate) fn from_index(index: u32) -> Self {
        match index {
            0 => Self::Gentle,
            2 => Self::FullRange,
            _ => Self::Standard,
        }
    }
}

const LOOKAHEAD_SECONDS: f32 = 0.002;
const PEAK_RELEASE_SECONDS: f32 = 0.08;
const LOUDNESS_WINDOW_SECONDS: f32 = 0.3;
const SOFT_START_SECONDS: f32 = 1.0;
/// Anything beyond this many times full scale is a fault, not a signal.
const ABSURD: f32 = 1.0e4;

/// Limits peaks without overshoot. The gain is known before the peak leaves the
/// delay line, so it arrives smoothly instead of clipping.
#[derive(Debug)]
struct PeakLimiter {
    delay: Vec<[f32; 2]>,
    /// Gain wanted by each frame in the delay line.
    wanted: Vec<f32>,
    /// Lowest wanted gain over the window, for each recent frame.
    floors: Vec<f32>,
    /// Indices into `wanted` with increasing gain, oldest first: a sliding
    /// minimum in constant time.
    candidates: Vec<u64>,
    head: u64,
    tail: u64,
    now: u64,
    sum: f64,
    envelope: f32,
    release: f32,
}

impl PeakLimiter {
    fn new(rate: u32) -> Self {
        let length = ((LOOKAHEAD_SECONDS * rate as f32) as usize).max(8);
        Self {
            delay: vec![[0.0; 2]; length],
            wanted: vec![1.0; length],
            floors: vec![1.0; length],
            candidates: vec![0; length + 1],
            head: 0,
            tail: 0,
            now: 0,
            sum: length as f64,
            envelope: 1.0,
            release: time_constant(PEAK_RELEASE_SECONDS, rate),
        }
    }

    /// Returns the delayed, limited frame and the gain applied to it.
    fn next(&mut self, frame: [f32; 2], ceiling: f32) -> ([f32; 2], f32) {
        let length = self.delay.len() as u64;
        let slot = (self.now % length) as usize;
        let peak = frame[0].abs().max(frame[1].abs());
        let needed = if peak > ceiling { ceiling / peak } else { 1.0 };
        let recovered = self.envelope + (1.0 - self.envelope) * self.release;
        self.envelope = needed.min(recovered);
        self.wanted[slot] = self.envelope;

        let room = self.candidates.len() as u64;
        while self.tail > self.head {
            let last = self.candidates[((self.tail - 1) % room) as usize];
            if self.wanted[(last % length) as usize] < self.envelope {
                break;
            }
            self.tail -= 1;
        }
        self.candidates[(self.tail % room) as usize] = self.now;
        self.tail += 1;
        while self.candidates[(self.head % room) as usize] + length <= self.now {
            self.head += 1;
        }
        let first = self.candidates[(self.head % room) as usize];
        let floor = self.wanted[(first % length) as usize];

        self.sum += f64::from(floor) - f64::from(self.floors[slot]);
        self.floors[slot] = floor;
        let gain = (self.sum / length as f64) as f32;

        // The oldest frame leaves: the one written `length - 1` frames ago.
        self.delay[slot] = frame;
        let oldest = self.delay[((self.now + 1) % length) as usize];
        self.now += 1;
        (oldest.map(|x| (x * gain).clamp(-ceiling, ceiling)), gain.min(1.0))
    }
}

/// What the protection did to one frame.
#[derive(Debug, Clone, Copy, Default)]
pub struct Protected {
    pub frame: [f32; 2],
    /// Total gain applied by the limiter and the loudness limit, at most 1.
    pub reduction: f32,
    /// The input was not a number, infinite or absurdly large.
    pub fault: bool,
}

#[derive(Debug)]
pub struct Protection {
    blockers: [DcBlocker; 2],
    /// Bass also moves the blockers' level. Only what stays for longer than a note is DC.
    steady: [DcBlocker; 2],
    power: f32,
    power_rate: f32,
    loudness_gain: f32,
    attack: f32,
    recovery: f32,
    limiter: PeakLimiter,
    soft_start: f32,
    soft_start_step: f32,
}

impl Protection {
    pub fn new(rate: u32) -> Self {
        Self {
            blockers: [DcBlocker::new(8.0, rate); 2],
            steady: [DcBlocker::new(0.5, rate); 2],
            power: 0.0,
            power_rate: time_constant(LOUDNESS_WINDOW_SECONDS, rate),
            loudness_gain: 1.0,
            attack: time_constant(0.03, rate),
            recovery: time_constant(1.0, rate),
            limiter: PeakLimiter::new(rate),
            soft_start: 0.0,
            soft_start_step: 1.0 / (SOFT_START_SECONDS * rate as f32),
        }
    }

    /// For sounds of known, modest level that fade in by themselves.
    pub fn skip_soft_start(&mut self) {
        self.soft_start = 1.0;
    }

    /// What is being removed from each channel at this moment, bass included.
    pub fn removed(&self) -> [f32; 2] {
        [self.blockers[0].level(), self.blockers[1].level()]
    }

    /// Steady DC level removed from each channel, in full-scale units before `volume`.
    pub fn dc(&self) -> [f32; 2] {
        [self.steady[0].level(), self.steady[1].level()]
    }

    pub fn next(&mut self, input: [f32; 2], volume: f32, level: Limits) -> Protected {
        let mut fault = false;
        let mut frame = input.map(|x| {
            if x.is_finite() && x.abs() <= ABSURD {
                x
            } else {
                fault = true;
                0.0
            }
        });
        self.soft_start = (self.soft_start + self.soft_start_step).min(1.0);
        let volume = volume * self.soft_start * self.soft_start;
        for (x, blocker) in frame.iter_mut().zip(&mut self.blockers) {
            *x = blocker.next(*x) * volume;
        }
        for (steady, blocker) in self.steady.iter_mut().zip(&self.blockers) {
            steady.next(blocker.level());
        }

        let power = (frame[0] * frame[0]).max(frame[1] * frame[1]);
        self.power += (power - self.power) * self.power_rate;
        let allowed = if self.power > level.sustained * level.sustained {
            level.sustained / self.power.sqrt()
        } else {
            1.0
        };
        let rate = if allowed < self.loudness_gain { self.attack } else { self.recovery };
        self.loudness_gain += (allowed - self.loudness_gain) * rate;
        let levelled = frame.map(|x| x * self.loudness_gain);

        let (frame, peak_gain) = self.limiter.next(levelled, level.ceiling);
        Protected { frame, reduction: peak_gain * self.loudness_gain, fault }
    }
}

/// `SafetyLevel` as linear gains, worked out once per callback.
#[derive(Debug, Clone, Copy)]
pub struct Limits {
    pub ceiling: f32,
    pub sustained: f32,
}

impl From<SafetyLevel> for Limits {
    fn from(level: SafetyLevel) -> Self {
        Self {
            ceiling: db_to_gain(level.ceiling_db()),
            sustained: db_to_gain(level.sustained_db()),
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::dsp::gain_to_db;

    const RATE: u32 = 48_000;

    fn run(seconds: f32, signal: impl Fn(usize) -> f32) -> Vec<Protected> {
        let mut protection = Protection::new(RATE);
        (0..(seconds * RATE as f32) as usize)
            .map(|n| protection.next([signal(n); 2], 1.0, SafetyLevel::Standard.into()))
            .collect()
    }

    fn peak(frames: &[Protected]) -> f32 {
        frames.iter().fold(0.0, |p, f| p.max(f.frame[0].abs()))
    }

    #[test]
    fn nothing_exceeds_the_ceiling() {
        let ceiling = db_to_gain(SafetyLevel::Standard.ceiling_db()) + 1e-6;
        // A pseudo-random mix of silence, huge bursts and steps.
        let mut seed = 1u32;
        let noise: Vec<f32> = (0..RATE * 6)
            .map(|n| {
                seed = seed.wrapping_mul(1_664_525).wrapping_add(1_013_904_223);
                let x = (seed >> 8) as f32 / 8_388_608.0 - 1.0;
                if (n / 3000) % 5 == 0 { x * 500.0 } else { x * 0.01 }
            })
            .collect();
        let out = run(6.0, |n| noise[n]);
        assert!(peak(&out) <= ceiling, "{}", peak(&out));
        assert!(peak(&out) > 0.05);
    }

    #[test]
    fn quiet_sound_is_untouched() {
        let tone = |n: usize| 0.05 * (std::f32::consts::TAU * 440.0 * n as f32 / RATE as f32).sin();
        let out = run(3.0, tone);
        let settled = &out[RATE as usize * 2..];
        assert!((peak(settled) - 0.05).abs() < 0.001);
        assert!(settled.iter().all(|f| f.reduction > 0.999));
    }

    #[test]
    fn a_loud_square_wave_settles_at_the_sustained_limit() {
        let out = run(5.0, |n| if (n / 50) % 2 == 0 { 20.0 } else { -20.0 });
        let settled = &out[RATE as usize * 4..];
        let power: f32 = settled.iter().map(|f| f.frame[0].powi(2)).sum();
        let rms = gain_to_db((power / settled.len() as f32).sqrt());
        assert!(rms < SafetyLevel::Standard.sustained_db() + 0.5, "{rms} dBFS");
        assert!(rms > SafetyLevel::Standard.sustained_db() - 3.0, "{rms} dBFS");
    }

    #[test]
    fn a_stuck_output_becomes_silence_and_is_reported() {
        let mut protection = Protection::new(RATE);
        let mut last = Protected::default();
        for _ in 0..RATE * 3 {
            last = protection.next([12.0; 2], 1.0, SafetyLevel::Standard.into());
        }
        assert!(last.frame[0].abs() < 1e-3);
        assert!((protection.dc()[0] - 12.0).abs() < 0.01);
    }

    #[test]
    fn bass_notes_are_not_mistaken_for_dc() {
        let mut protection = Protection::new(RATE);
        for n in 0..RATE * 4 {
            // Plucked 55 Hz notes, each starting at the same phase.
            let t = (n % 18_000) as f32 / RATE as f32;
            let x = 0.9 * (-3.0 * t).exp() * (std::f32::consts::TAU * 55.0 * t).sin();
            protection.next([x; 2], 1.0, SafetyLevel::Standard.into());
            assert!(protection.dc()[0].abs() < 0.03, "{} at {n}", protection.dc()[0]);
        }
    }

    #[test]
    fn invalid_numbers_are_silenced_and_flagged() {
        let mut protection = Protection::new(RATE);
        for bad in [f32::NAN, f32::INFINITY, f32::NEG_INFINITY, 1e30] {
            let out = protection.next([bad, 0.0], 1.0, SafetyLevel::Standard.into());
            assert!(out.fault);
            assert!(out.frame.iter().all(|x| x.is_finite()));
        }
        let mut tail = 0.0f32;
        for _ in 0..1000 {
            tail = tail
                .max(protection.next([0.0; 2], 1.0, SafetyLevel::Standard.into()).frame[0].abs());
        }
        assert!(tail.is_finite());
    }

    #[test]
    fn starts_softly() {
        let tone = |n: usize| (std::f32::consts::TAU * 440.0 * n as f32 / RATE as f32).sin();
        let out = run(1.5, tone);
        assert!(peak(&out[..RATE as usize / 10]) < 0.02);
    }
}
