//! Small signal processing pieces shared by the real-time code.

use std::sync::atomic::{AtomicU32, Ordering};

pub fn db_to_gain(db: f32) -> f32 {
    10f32.powf(db / 20.0)
}

/// Level in dB, floored at -120 dB so that silence stays a finite number.
pub fn gain_to_db(gain: f32) -> f32 {
    20.0 * gain.max(1e-6).log10()
}

/// An `f32` that the control side writes and the audio callback reads.
#[derive(Debug, Default)]
pub struct AtomicF32(AtomicU32);

impl AtomicF32 {
    pub fn new(value: f32) -> Self {
        Self(AtomicU32::new(value.to_bits()))
    }
    pub fn load(&self) -> f32 {
        f32::from_bits(self.0.load(Ordering::Relaxed))
    }
    pub fn store(&self, value: f32) {
        self.0.store(value.to_bits(), Ordering::Relaxed);
    }
    /// Returns the value and puts zero in its place.
    pub fn take(&self) -> f32 {
        f32::from_bits(self.0.swap(0, Ordering::Relaxed))
    }
    /// Raises the value to at least `value`.
    pub fn raise(&self, value: f32) {
        let _ = self.0.fetch_update(Ordering::Relaxed, Ordering::Relaxed, |bits| {
            (value > f32::from_bits(bits)).then(|| value.to_bits())
        });
    }
}

/// Moves towards a target without steps, so that turning a knob never clicks.
#[derive(Debug, Clone, Copy)]
pub struct Glide {
    value: f32,
    coefficient: f32,
}

impl Glide {
    pub fn new(value: f32, seconds: f32, rate: u32) -> Self {
        Self { value, coefficient: time_constant(seconds, rate) }
    }
    pub fn next(&mut self, target: f32) -> f32 {
        self.value += (target - self.value) * self.coefficient;
        self.value
    }
}

/// One-pole smoothing coefficient that reaches 63 % of a step in `seconds`.
pub fn time_constant(seconds: f32, rate: u32) -> f32 {
    1.0 - (-1.0 / (seconds * rate as f32)).exp()
}

/// A gain that moves linearly between closed (0) and open (1).
#[derive(Debug, Clone, Copy)]
pub struct Gate {
    value: f32,
    step: f32,
}

impl Gate {
    pub fn closed(seconds: f32, rate: u32) -> Self {
        Self { value: 0.0, step: 1.0 / (seconds * rate as f32).max(1.0) }
    }
    pub fn next(&mut self, open: bool) -> f32 {
        self.value = if open {
            (self.value + self.step).min(1.0)
        } else {
            (self.value - self.step).max(0.0)
        };
        // Smooth start and end, so that the fade itself has no corners.
        self.value * self.value * (3.0 - 2.0 * self.value)
    }
    pub fn is_closed(&self) -> bool {
        self.value <= 0.0
    }
}

/// First-order high-pass that removes DC from one channel.
#[derive(Debug, Clone, Copy, Default)]
pub struct DcBlocker {
    level: f64,
    coefficient: f64,
}

impl DcBlocker {
    pub fn new(corner_hz: f64, rate: u32) -> Self {
        Self {
            level: 0.0,
            coefficient: 1.0 - (-std::f64::consts::TAU * corner_hz / f64::from(rate)).exp(),
        }
    }
    pub fn next(&mut self, sample: f32) -> f32 {
        self.level += (f64::from(sample) - self.level) * self.coefficient;
        (f64::from(sample) - self.level) as f32
    }
    /// The DC level that is being removed.
    pub fn level(&self) -> f32 {
        self.level as f32
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn gate_opens_and_closes_fully() {
        let mut gate = Gate::closed(0.01, 1000);
        let open: Vec<f32> = (0..12).map(|_| gate.next(true)).collect();
        assert!(open.windows(2).all(|w| w[1] >= w[0]));
        assert_eq!(*open.last().unwrap(), 1.0);
        for _ in 0..12 {
            gate.next(false);
        }
        assert!(gate.is_closed());
    }

    #[test]
    fn dc_blocker_removes_offset_and_keeps_bass() {
        let mut blocker = DcBlocker::new(5.0, 48_000);
        let mut peak = 0f32;
        for n in 0..96_000 {
            let bass = (std::f32::consts::TAU * 50.0 * n as f32 / 48_000.0).sin();
            let out = blocker.next(3.0 + bass);
            if n > 48_000 {
                peak = peak.max(out.abs());
            }
        }
        assert!((peak - 1.0).abs() < 0.02, "peak {peak}");
        assert!((blocker.level() - 3.0).abs() < 0.15);
    }

    #[test]
    fn atomic_raise_keeps_the_largest() {
        let value = AtomicF32::new(0.0);
        value.raise(0.5);
        value.raise(0.2);
        assert_eq!(value.take(), 0.5);
        assert_eq!(value.load(), 0.0);
    }
}
