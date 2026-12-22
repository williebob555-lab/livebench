//! Streaming sample rate conversion with a ratio that may change on every
//! sample. One mechanism covers three needs: matching the device's rate,
//! correcting the drift between two sound cards, and the tape-like pitch of
//! slowed-down time.

use std::sync::Arc;

const PHASES: usize = 512;
const BASE_TAPS: usize = 64;
const KAISER_BETA: f64 = 8.0;
/// Middle of the filter's transition, as a fraction of the lower sample rate.
/// With 64 taps, 20 kHz passes unchanged at 48 kHz.
const CUTOFF: f64 = 0.461;

/// Windowed-sinc filter, tabulated at `PHASES` positions between two samples.
#[derive(Debug)]
struct Kernel {
    taps: usize,
    /// `PHASES + 1` rows of `taps` coefficients.
    rows: Vec<f32>,
}

impl Kernel {
    /// `max_step` is the largest number of input frames per output frame. Above
    /// one, the filter narrows to remove what the output rate cannot hold.
    fn new(max_step: f64) -> Self {
        let stretch = max_step.max(1.0);
        let taps = ((BASE_TAPS as f64 * stretch / 2.0).ceil() as usize) * 2;
        let half = taps as f64 / 2.0;
        let cutoff = CUTOFF / stretch;
        let mut rows = Vec::with_capacity((PHASES + 1) * taps);
        for phase in 0..=PHASES {
            let offset = phase as f64 / PHASES as f64;
            let row: Vec<f64> = (0..taps)
                .map(|tap| {
                    // Distance from the output instant to this input sample.
                    let x = tap as f64 - (half - 1.0) - offset;
                    2.0 * cutoff * sinc(2.0 * cutoff * x) * kaiser(x / half)
                })
                .collect();
            // Exact unity gain at DC for every phase, or DC would be modulated.
            let sum: f64 = row.iter().sum();
            rows.extend(row.iter().map(|c| (c / sum) as f32));
        }
        Self { taps, rows }
    }
}

fn sinc(x: f64) -> f64 {
    if x.abs() < 1e-9 {
        1.0
    } else {
        let p = std::f64::consts::PI * x;
        p.sin() / p
    }
}

fn kaiser(x: f64) -> f64 {
    if x.abs() >= 1.0 {
        return 0.0;
    }
    bessel_i0(KAISER_BETA * (1.0 - x * x).sqrt()) / bessel_i0(KAISER_BETA)
}

fn bessel_i0(x: f64) -> f64 {
    let quarter = x * x / 4.0;
    let (mut sum, mut term, mut k) = (1.0, 1.0, 1.0);
    while term > sum * 1e-12 {
        term *= quarter / (k * k);
        sum += term;
        k += 1.0;
    }
    sum
}

/// Converts interleaved frames of `CHANNELS` channels. Never allocates after
/// construction.
#[derive(Debug, Clone)]
pub struct Resampler<const CHANNELS: usize> {
    kernel: Arc<Kernel>,
    /// The latest `taps` frames, stored twice so that they can always be read as
    /// one contiguous run.
    history: Vec<[f32; CHANNELS]>,
    /// Where the oldest frame is, below `taps`.
    start: usize,
    /// Position of the next output between two input frames. At 1 or above,
    /// more input is needed first.
    position: f64,
}

impl<const CHANNELS: usize> Resampler<CHANNELS> {
    pub fn new(max_step: f64) -> Self {
        let kernel = Arc::new(Kernel::new(max_step));
        Self { history: vec![[0.0; CHANNELS]; kernel.taps * 2], kernel, start: 0, position: 1.0 }
    }

    pub fn reset(&mut self) {
        self.history.fill([0.0; CHANNELS]);
        self.position = 1.0;
    }

    /// Input frames between a frame going in and its centre coming out.
    pub fn delay_frames(&self) -> usize {
        self.kernel.taps / 2
    }

    pub fn needs_input(&self) -> bool {
        self.position >= 1.0
    }

    pub fn push(&mut self, frame: [f32; CHANNELS]) {
        let taps = self.kernel.taps;
        self.history[self.start] = frame;
        self.history[self.start + taps] = frame;
        self.start = (self.start + 1) % taps;
        self.position -= 1.0;
    }

    /// Produces one frame and moves on by `step` input frames. Call only when
    /// `needs_input` is false.
    pub fn pull(&mut self, step: f64) -> [f32; CHANNELS] {
        debug_assert!(!self.needs_input());
        let taps = self.kernel.taps;
        let phase = self.position.max(0.0) * PHASES as f64;
        let index = (phase as usize).min(PHASES - 1);
        let blend = (phase - index as f64) as f32;
        let rows = &self.kernel.rows[index * taps..(index + 2) * taps];
        let (near, far) = rows.split_at(taps);
        let frames = &self.history[self.start..self.start + taps];
        let mut out = [0.0; CHANNELS];
        for ((frame, a), b) in frames.iter().zip(near).zip(far) {
            let coefficient = a + (b - a) * blend;
            for (sum, sample) in out.iter_mut().zip(frame) {
                *sum += sample * coefficient;
            }
        }
        self.position += step;
        out
    }
}

/// Converts a whole recording at once, keeping its start aligned.
pub fn convert(input: &[[f32; 2]], from: u32, to: u32) -> Vec<[f32; 2]> {
    if from == to {
        return input.to_vec();
    }
    let step = f64::from(from) / f64::from(to);
    let length = (input.len() as f64 / step).ceil() as usize;
    let mut resampler = Resampler::<2>::new(step);
    let mut source = input.iter().copied().chain(std::iter::repeat([0.0; 2]));
    // Fill the second half of the filter, so that output 0 sits on input 0.
    for _ in 0..resampler.delay_frames() {
        resampler.push(source.next().unwrap_or_default());
    }
    resampler.position = 1.0;
    let mut output = Vec::with_capacity(length);
    while output.len() < length {
        while resampler.needs_input() {
            resampler.push(source.next().unwrap_or_default());
        }
        output.push(resampler.pull(step));
    }
    output
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::f64::consts::TAU;

    fn sine(hz: f64, rate: u32, frames: usize) -> Vec<[f32; 2]> {
        (0..frames).map(|n| [(TAU * hz * n as f64 / f64::from(rate)).sin() as f32; 2]).collect()
    }

    /// Fits a sine of known frequency and returns its amplitude, its phase and
    /// the RMS of everything else.
    fn fit(signal: &[f32], hz: f64, rate: u32) -> (f64, f64, f64) {
        let (mut s, mut c) = (0.0, 0.0);
        // Whole periods only, so that sine and cosine are orthogonal.
        let period = f64::from(rate) / hz;
        let n = ((signal.len() as f64 / period).floor() * period).round() as usize;
        for (i, x) in signal[..n].iter().enumerate() {
            let w = TAU * hz * i as f64 / f64::from(rate);
            s += f64::from(*x) * w.sin();
            c += f64::from(*x) * w.cos();
        }
        let (a, b) = (2.0 * s / n as f64, 2.0 * c / n as f64);
        let mut rest = 0.0;
        for (i, x) in signal[..n].iter().enumerate() {
            let w = TAU * hz * i as f64 / f64::from(rate);
            rest += (f64::from(*x) - a * w.sin() - b * w.cos()).powi(2);
        }
        (a.hypot(b), b.atan2(a), (rest / n as f64).sqrt())
    }

    #[test]
    fn keeps_tones_clean_level_and_in_phase() {
        for (from, to) in [(44_100, 48_000), (48_000, 44_100), (96_000, 48_000)] {
            for hz in [100.0, 1000.0, 10_000.0, 18_000.0] {
                let out = convert(&sine(hz, from, from as usize), from, to);
                let middle: Vec<f32> = out[4800..to as usize - 4800].iter().map(|f| f[0]).collect();
                let (level, _, noise) = fit(&middle, hz, to);
                assert!((level - 1.0).abs() < 0.002, "{from}->{to} {hz} Hz level {level}");
                assert!(noise < 2e-4, "{from}->{to} {hz} Hz noise {noise}");
                let expected = sine(hz, to, to as usize);
                let worst = (4800..to as usize - 4800)
                    .map(|n| (out[n][0] - expected[n][0]).abs())
                    .fold(0.0, f32::max);
                assert!(worst < 0.005, "{from}->{to} {hz} Hz shifted, {worst}");
            }
        }
    }

    #[test]
    fn removes_what_the_lower_rate_cannot_hold() {
        // 30 kHz would fold to 18 kHz at 48 kHz.
        let out = convert(&sine(30_000.0, 96_000, 96_000), 96_000, 48_000);
        let peak = out[4800..43_200].iter().fold(0f32, |p, f| p.max(f[0].abs()));
        assert!(peak < 5e-4, "alias {peak}");
    }

    #[test]
    fn half_speed_is_an_octave_lower() {
        let input = sine(1000.0, 48_000, 48_000);
        let mut resampler = Resampler::<2>::new(1.0);
        let mut source = input.iter();
        let mut out = Vec::new();
        'run: loop {
            while resampler.needs_input() {
                match source.next() {
                    Some(frame) => resampler.push(*frame),
                    None => break 'run,
                }
            }
            out.push(resampler.pull(0.5)[0]);
        }
        assert!((out.len() as i64 - 96_000).abs() < 4);
        let (level, _, noise) = fit(&out[4800..91_200], 500.0, 48_000);
        assert!((level - 1.0).abs() < 0.002 && noise < 2e-4, "{level} {noise}");
    }
}
