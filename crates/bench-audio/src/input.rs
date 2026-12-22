//! From the microphone or line input to the simulation.
//!
//! The input device has its own clock, which never quite agrees with the
//! output's. [`InputPort`] measures how many samples wait and bends its
//! conversion ratio by a few parts per million to keep that number steady.

use crate::dsp::{AtomicF32, Gate, db_to_gain, time_constant};
use crate::resample::Resampler;
use crate::tone::{SharedTone, ToneTracker};
use rtrb::{Consumer, Producer, RingBuffer};
use serde::Serialize;
use std::sync::Arc;
use std::sync::atomic::{AtomicBool, AtomicU32, Ordering::*};

/// Left and right. A mono microphone appears on both.
pub type InputFrame = [f32; 2];

const RING_SECONDS: f32 = 1.0;
const HIGHEST_RATE: u32 = 192_000;
const FADE_SECONDS: f32 = 0.004;
/// How much recent sound is kept, to have something to listen to in slow time.
pub const HELD_SECONDS: f32 = 2.0;
const SEAM_SECONDS: f32 = 0.02;
/// Sound cards are within 0.02 % of each other. The rest is margin.
const LARGEST_CORRECTION: f64 = 0.005;

/// Levels since the last reading. Linear, relative to full scale.
#[derive(Debug, Clone, Copy, Default, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct InputLevels {
    pub peak: [f32; 2],
    pub rms: [f32; 2],
    /// The device itself ran out of range: turn down its own gain.
    pub clipped: bool,
}

#[derive(Debug)]
pub struct InputShared {
    rate: u32,
    connected: AtomicBool,
    generation: AtomicU32,
    device_rate: AtomicU32,
    largest_callback: AtomicU32,
    callbacks: AtomicU32,
    latency: AtomicF32,
    gain: AtomicF32,
    peak: [AtomicF32; 2],
    power: [AtomicF32; 2],
    clipped: AtomicBool,
    interruptions: AtomicU32,
    drift_ppm: AtomicF32,
    holding: AtomicBool,
}

impl InputShared {
    pub fn set_connected(&self, connected: bool) {
        self.connected.store(connected, Release);
        self.generation.fetch_add(1, Release);
        if !connected {
            self.power.iter().for_each(|p| p.store(0.0));
        }
    }
    pub fn set_gain_db(&self, db: f32) {
        self.gain.store(db_to_gain(db.clamp(-60.0, 40.0)));
    }
    pub fn set_latency(&self, seconds: f32) {
        self.latency.store(seconds);
    }
    pub fn callbacks(&self) -> u32 {
        self.callbacks.load(Relaxed)
    }
    /// Times that input was missing or had to be skipped at normal speed.
    pub fn interruptions(&self) -> u32 {
        self.interruptions.load(Relaxed)
    }
    /// How much faster the input's clock runs than the output's.
    pub fn drift_ppm(&self) -> f32 {
        self.drift_ppm.load()
    }
    /// True while the last seconds repeat because time is not running normally.
    pub fn is_holding(&self) -> bool {
        self.holding.load(Relaxed)
    }
    /// Reads the meters and starts the next measurement.
    pub fn take_levels(&self) -> InputLevels {
        InputLevels {
            peak: std::array::from_fn(|i| self.peak[i].take()),
            rms: std::array::from_fn(|i| self.power[i].load().max(0.0).sqrt()),
            clipped: self.clipped.swap(false, Relaxed),
        }
    }
}

/// The audio callback's end. `write` never locks, allocates or waits.
#[derive(Debug)]
pub struct InputCapture {
    shared: Arc<InputShared>,
    heard: Arc<SharedTone>,
    ring: Producer<InputFrame>,
    tone: ToneTracker,
    power: [f32; 2],
    power_rate: f32,
}

impl InputCapture {
    pub fn shared(&self) -> &Arc<InputShared> {
        &self.shared
    }

    /// Prepares for a device, before its stream starts.
    pub fn for_device(mut self, rate: u32) -> Self {
        let rate = rate.clamp(1, HIGHEST_RATE);
        self.shared.device_rate.store(rate, Relaxed);
        self.shared.largest_callback.store(0, Relaxed);
        self.tone = ToneTracker::new(rate);
        self.power_rate = time_constant(0.3, rate);
        self.power = [0.0; 2];
        self
    }

    /// Takes what the device recorded. Uses its first two channels.
    pub fn write(&mut self, data: &[f32], channels: usize) {
        let channels = channels.max(1);
        let right = usize::from(channels > 1);
        let gain = self.shared.gain.load();
        let mut peaks = [0f32; 2];
        let mut clipped = false;
        for raw in data.chunks_exact(channels) {
            let frame = [raw[0], raw[right]].map(|x| {
                let x = if x.is_finite() { x } else { 0.0 };
                clipped |= x.abs() >= 0.999;
                x * gain
            });
            for ((x, peak), power) in frame.iter().zip(&mut peaks).zip(&mut self.power) {
                *peak = peak.max(x.abs());
                *power += (x * x - *power) * self.power_rate;
            }
            if let Some(tone) = self.tone.next(frame[0] + frame[1]) {
                self.heard.store(tone);
            }
            // A full ring means that nobody is reading, as in slow time.
            let _ = self.ring.push(frame);
        }
        for (side, peak) in peaks.into_iter().enumerate() {
            self.shared.peak[side].raise(peak);
            self.shared.power[side].store(self.power[side]);
        }
        if clipped {
            self.shared.clipped.store(true, Relaxed);
        }
        self.shared.largest_callback.fetch_max((data.len() / channels) as u32, Relaxed);
        self.shared.callbacks.fetch_add(1, Release);
    }
}

/// The last seconds of input, repeated while time does not run normally.
#[derive(Debug)]
struct Held {
    frames: Vec<InputFrame>,
    filled: usize,
    next: usize,
    /// Playback position, counted from the oldest frame.
    position: usize,
    seam: usize,
}

impl Held {
    fn new(rate: u32) -> Self {
        Self {
            frames: vec![[0.0; 2]; (HELD_SECONDS * rate as f32) as usize],
            filled: 0,
            next: 0,
            position: 0,
            seam: (SEAM_SECONDS * rate as f32) as usize,
        }
    }

    fn record(&mut self, frame: InputFrame) {
        self.frames[self.next] = frame;
        self.next = (self.next + 1) % self.frames.len();
        self.filled = (self.filled + 1).min(self.frames.len());
    }

    fn at(&self, position: usize) -> InputFrame {
        let oldest = self.next + self.frames.len() - self.filled;
        self.frames[(oldest + position) % self.frames.len()]
    }

    fn rewind(&mut self) {
        self.position = 0;
    }

    /// The end of the recording blends into its beginning, so it repeats
    /// without a click.
    fn play(&mut self) -> InputFrame {
        if self.filled < self.seam * 4 {
            return [0.0; 2];
        }
        let mut frame = self.at(self.position);
        if let Some(offset) = (self.position + self.seam).checked_sub(self.filled) {
            let blend = (offset + 1) as f32 / self.seam as f32;
            let start = self.at(offset);
            for (x, start) in frame.iter_mut().zip(start) {
                *x += (start - *x) * blend;
            }
        }
        self.position += 1;
        if self.position >= self.filled {
            self.position = self.seam;
        }
        frame
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum Mode {
    /// Silent until enough input has arrived.
    Filling,
    Live,
    /// Fading out, because input is missing or far too late.
    Refilling,
    /// Fading out, because time no longer runs normally.
    Stopping,
    Holding,
}

/// The simulation's end.
#[derive(Debug)]
pub struct InputPort {
    shared: Arc<InputShared>,
    ring: Consumer<InputFrame>,
    resampler: Resampler<2>,
    generation: u32,
    device_rate: u32,
    want_live: bool,
    /// Largest recent request, in frames.
    block: f64,
    mode: Mode,
    gate: Gate,
    last: InputFrame,
    held: Held,
    /// Smoothed seconds waiting in the ring, and the drift learnt so far.
    waiting: f64,
    drift: f64,
}

pub fn input(rate: u32, heard: Arc<SharedTone>) -> (InputPort, InputCapture) {
    let shared = Arc::new(InputShared {
        rate,
        connected: AtomicBool::new(false),
        generation: AtomicU32::new(0),
        device_rate: AtomicU32::new(rate),
        largest_callback: AtomicU32::new(0),
        callbacks: AtomicU32::new(0),
        latency: AtomicF32::new(0.02),
        gain: AtomicF32::new(1.0),
        peak: Default::default(),
        power: Default::default(),
        clipped: AtomicBool::new(false),
        interruptions: AtomicU32::new(0),
        drift_ppm: AtomicF32::default(),
        holding: AtomicBool::new(false),
    });
    let (producer, consumer) = RingBuffer::new((RING_SECONDS * HIGHEST_RATE as f32) as usize);
    let capture = InputCapture {
        shared: shared.clone(),
        heard,
        ring: producer,
        tone: ToneTracker::new(rate),
        power: [0.0; 2],
        power_rate: time_constant(0.3, rate),
    };
    let port = InputPort {
        ring: consumer,
        resampler: Resampler::new(1.0),
        generation: 0,
        device_rate: rate,
        want_live: true,
        block: 0.0,
        mode: Mode::Filling,
        gate: Gate::closed(FADE_SECONDS, rate),
        last: [0.0; 2],
        held: Held::new(rate),
        waiting: 0.0,
        drift: 0.0,
        shared,
    };
    (port, capture)
}

impl InputPort {
    /// A microphone cannot be slowed down or reversed. While time runs at
    /// normal speed it is live; otherwise the last two seconds repeat, so a
    /// circuit in slow motion still has a real signal to work on.
    pub fn set_live(&mut self, live: bool) {
        self.want_live = live;
    }

    fn target_seconds(&self) -> f64 {
        let gulp =
            f64::from(self.shared.largest_callback.load(Relaxed)) / f64::from(self.device_rate);
        // One block for the simulation to take, and one that the device may be
        // just about to deliver.
        let block = self.block / f64::from(self.shared.rate);
        f64::from(self.shared.latency.load()).max(gulp + block + 0.004)
    }

    fn waiting_seconds(&self) -> f64 {
        self.ring.slots() as f64 / f64::from(self.device_rate)
    }

    fn discard_to(&mut self, seconds: f64) {
        let keep = (seconds * f64::from(self.device_rate)) as usize;
        let surplus = self.ring.slots().saturating_sub(keep);
        if let Ok(chunk) = self.ring.read_chunk(surplus) {
            chunk.commit_all();
        }
    }

    fn device_changed(&mut self) {
        self.device_rate = self.shared.device_rate.load(Relaxed).max(1);
        self.discard_to(0.0);
        self.resampler = Resampler::new(f64::from(self.device_rate) / f64::from(self.shared.rate));
        self.drift = 0.0;
        self.mode = Mode::Filling;
        self.gate = Gate::closed(FADE_SECONDS, self.shared.rate);
    }

    /// Fills `out` with the next input frames, one per simulated sample. Always
    /// succeeds: without a device or in a gap, the input is silent.
    pub fn pull(&mut self, out: &mut [InputFrame]) {
        let generation = self.shared.generation.load(Acquire);
        if generation != self.generation {
            self.generation = generation;
            self.device_changed();
        }
        self.block = (self.block * 0.999).max(out.len() as f64);
        let target = self.target_seconds();
        let mut correction = self.drift;
        if self.mode == Mode::Live {
            self.follow_clock(out.len(), target);
            correction = (self.drift + 0.2 * (self.waiting - target))
                .clamp(-LARGEST_CORRECTION, LARGEST_CORRECTION);
            if self.waiting_seconds() > (target * 4.0).max(0.2) {
                self.interrupted();
            }
        }
        let nominal = f64::from(self.device_rate) / f64::from(self.shared.rate);
        let step = nominal * (1.0 + correction);
        for frame in out {
            *frame = self.next_frame(step, target);
        }
        self.shared.holding.store(self.mode == Mode::Holding, Relaxed);
    }

    fn follow_clock(&mut self, frames: usize, target: f64) {
        let elapsed = frames as f64 / f64::from(self.shared.rate);
        // Devices deliver in gulps, so look at the average, not the moment.
        self.waiting += (self.waiting_seconds() - self.waiting) * (1.0 - (-elapsed / 0.5).exp());
        self.drift = (self.drift + 0.01 * (self.waiting - target) * elapsed)
            .clamp(-LARGEST_CORRECTION, LARGEST_CORRECTION);
        self.shared.drift_ppm.store((self.drift * 1e6) as f32);
    }

    fn interrupted(&mut self) {
        self.shared.interruptions.fetch_add(1, Relaxed);
        self.mode = Mode::Refilling;
    }

    fn next_frame(&mut self, step: f64, target: f64) -> InputFrame {
        if self.mode == Mode::Live && !self.want_live {
            self.mode = Mode::Stopping;
        }
        if self.mode == Mode::Filling {
            if !self.want_live {
                self.held.rewind();
                self.mode = Mode::Holding;
            } else if self.shared.connected.load(Relaxed) && self.waiting_seconds() >= target {
                self.discard_to(target);
                self.waiting = target;
                self.resampler.reset();
                self.last = [0.0; 2];
                self.mode = Mode::Live;
            } else {
                return [0.0; 2];
            }
        }
        if self.mode == Mode::Holding {
            let gate = self.gate.next(!self.want_live);
            if self.want_live && self.gate.is_closed() {
                // What arrived meanwhile is old. Wait for new sound.
                self.discard_to(0.0);
                self.mode = Mode::Filling;
            }
            return self.held.play().map(|x| x * gate);
        }

        while self.resampler.needs_input() {
            if let Ok(frame) = self.ring.pop() {
                self.last = frame;
            } else if self.mode == Mode::Live {
                self.interrupted();
            }
            self.resampler.push(self.last);
        }
        let gate = self.gate.next(self.mode == Mode::Live);
        let frame = self.resampler.pull(step);
        if self.mode == Mode::Live {
            self.held.record(frame);
        } else if self.gate.is_closed() {
            // `Filling` goes on to repeat the recording when time is not normal.
            self.mode = Mode::Filling;
        }
        frame.map(|x| x * gate)
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::f64::consts::TAU;

    const RATE: u32 = 48_000;

    /// An input device whose clock runs `ppm` faster than the simulation's.
    struct Room {
        port: InputPort,
        capture: InputCapture,
        device_rate: f64,
        nominal: f64,
        recorded: u64,
        now: f64,
        chunk: usize,
        hz: f64,
    }

    impl Room {
        fn new(nominal: u32, ppm: f64) -> Self {
            let (port, capture) = input(RATE, Arc::default());
            let capture = capture.for_device(nominal);
            capture.shared.set_connected(true);
            Self {
                port,
                capture,
                device_rate: f64::from(nominal) * (1.0 + ppm * 1e-6),
                nominal: f64::from(nominal),
                recorded: 0,
                now: 0.0,
                chunk: nominal as usize / 100,
                hz: 1000.0,
            }
        }

        fn record_until(&mut self, time: f64) {
            while (self.recorded + self.chunk as u64) as f64 / self.device_rate <= time {
                let data: Vec<f32> = (0..self.chunk as u64)
                    .map(|n| {
                        let t = (self.recorded + n) as f64 / self.nominal;
                        (0.5 * (TAU * self.hz * t).sin()) as f32
                    })
                    .collect();
                self.capture.write(&data, 1);
                self.recorded += self.chunk as u64;
            }
        }

        fn run(&mut self, seconds: f64) -> Vec<f32> {
            let mut out = Vec::new();
            for _ in 0..(seconds * 100.0) as usize {
                self.now += 0.01;
                self.record_until(self.now);
                let mut block = [[0.0; 2]; RATE as usize / 100];
                self.port.pull(&mut block);
                out.extend(block.map(|f| f[0]));
            }
            out
        }
    }

    fn largest_step(signal: &[f32]) -> f32 {
        signal.windows(2).fold(0.0, |m, w| m.max((w[1] - w[0]).abs()))
    }

    #[test]
    fn follows_drifting_clocks_without_a_gap() {
        for (rate, ppm) in [(48_000, 180.0), (44_100, -180.0), (96_000, 60.0), (16_000, 0.0)] {
            let mut room = Room::new(rate, ppm);
            room.run(60.0);
            assert_eq!(room.port.shared.interruptions(), 0, "{rate} {ppm}");
            // The device's chunks slide slowly past the simulation's blocks, and
            // the momentary estimate wobbles with them. The average is exact
            // over the 167 s that one slide takes at 60 ppm.
            let mut learnt = 0.0;
            for _ in 0..167 {
                room.run(1.0);
                learnt += f64::from(room.port.shared.drift_ppm()) / 167.0;
            }
            assert_eq!(room.port.shared.interruptions(), 0, "{rate} {ppm}");
            assert!((learnt - ppm).abs() < 40.0, "{rate}: {learnt} for {ppm}");
            let error = room.port.waiting - room.port.target_seconds();
            assert!(error.abs() < 0.006, "{rate}: {error}");
            let tail = room.run(1.0);
            let peak = tail.iter().fold(0f32, |m, x| m.max(x.abs()));
            assert!((peak - 0.5).abs() < 0.01, "{rate}: {peak}");
        }
    }

    #[test]
    fn slow_time_repeats_the_last_seconds_smoothly() {
        let mut room = Room::new(RATE, 0.0);
        room.hz = 440.3;
        let before = room.run(3.0);
        room.port.set_live(false);
        let held = room.run(5.0);
        assert!(room.port.shared.is_holding());
        room.port.set_live(true);
        let after = room.run(1.0);
        assert!(!room.port.shared.is_holding());
        let all = [&before[4800..], &held[..], &after[..]].concat();
        let slope = 0.5 * (TAU * 440.3 / f64::from(RATE)) as f32;
        assert!(largest_step(&all) < slope * 1.5, "{}", largest_step(&all));
        let second = &held[RATE as usize..];
        assert!(second.chunks(960).all(|c| c.iter().any(|x| x.abs() > 0.02)));
        assert!(after[RATE as usize / 2..].iter().any(|x| x.abs() > 0.45));
        assert_eq!(room.port.shared.interruptions(), 0);
    }

    #[test]
    fn a_stalled_simulation_skips_ahead_instead_of_lagging() {
        let mut room = Room::new(RATE, 0.0);
        room.run(1.0);
        room.now += 0.7;
        room.run(1.0);
        assert_eq!(room.port.shared.interruptions(), 1);
        assert!(room.port.waiting_seconds() < 0.1);
    }

    #[test]
    fn silence_without_a_device_and_after_unplugging() {
        let (mut port, _capture) = input(RATE, Arc::default());
        let mut out = [[1.0; 2]; 256];
        port.pull(&mut out);
        assert!(out.iter().all(|f| *f == [0.0; 2]));

        let mut room = Room::new(RATE, 0.0);
        room.run(1.0);
        room.capture.shared.set_connected(false);
        let mut out = [[1.0; 2]; 480];
        room.port.pull(&mut out);
        assert!(out.iter().all(|f| *f == [0.0; 2]));
    }

    #[test]
    fn reports_clipping_and_levels() {
        let mut room = Room::new(RATE, 0.0);
        room.run(1.0);
        let levels = room.capture.shared.take_levels();
        assert!(!levels.clipped && (levels.peak[0] - 0.5).abs() < 0.01);
        assert!((levels.rms[1] - 0.3535).abs() < 0.02);
        room.capture.write(&[1.0; 32], 2);
        assert!(room.capture.shared.take_levels().clipped);
    }
}
