//! From the simulation to the speaker.
//!
//! [`OutputPort`] belongs to the simulation thread, [`OutputRenderer`] to the
//! audio callback. A lock-free ring lies between them, and the device's
//! consumption is the clock that the simulation follows at normal speed.

use crate::dsp::{AtomicF32, Gate, Glide, db_to_gain};
use crate::protect::{Limits, Protection, SafetyLevel};
use crate::resample::Resampler;
use crate::tone::{FeedbackGuard, SharedTone, ToneTracker, Verdict};
use rtrb::{Consumer, Producer, RingBuffer};
use serde::{Deserialize, Serialize};
use std::sync::Arc;
use std::sync::atomic::{AtomicBool, AtomicU32, AtomicU64, Ordering::*};
use std::time::{Duration, Instant};

/// Speakers, headphones and line outputs that a circuit can have at once.
pub const MAX_SOURCES: usize = 8;

/// One value per source, in the order that the session assigned them.
pub type SourceFrame = [f32; MAX_SOURCES];

/// Longest time of sound that can wait in the ring.
const RING_SECONDS: f32 = 0.75;
const FADE_SECONDS: f32 = 0.012;
/// Between these speeds the sound fades away: below, everything audible has
/// become too low to hear and only thumps remain.
const SILENT_SPEED: f32 = 1.0 / 64.0;
const AUDIBLE_SPEED: f32 = 1.0 / 24.0;
/// With no callback for this long, the device's clock counts as stopped.
const CLOCK_TIMEOUT: Duration = Duration::from_millis(250);

#[derive(Debug, Clone, Copy, PartialEq, Eq, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum Side {
    Left,
    Right,
    #[default]
    Both,
}

/// How one source in the circuit reaches the device.
#[derive(Debug, Clone, Copy, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct Route {
    pub side: Side,
    pub gain_db: f32,
    pub muted: bool,
    /// Signal voltage that is full scale. A line output uses about 1 V, a
    /// loudspeaker behind an amplifier much more.
    pub full_scale_volts: f32,
}

impl Default for Route {
    fn default() -> Self {
        Self { side: Side::Both, gain_db: 0.0, muted: false, full_scale_volts: 1.0 }
    }
}

impl Route {
    fn gains(self) -> [f32; 2] {
        if self.muted || !self.gain_db.is_finite() || !self.full_scale_volts.is_normal() {
            return [0.0; 2];
        }
        let gain = db_to_gain(self.gain_db.clamp(-120.0, 40.0)) / self.full_scale_volts.abs();
        match self.side {
            Side::Left => [gain, 0.0],
            Side::Right => [0.0, gain],
            Side::Both => [gain, gain],
        }
    }
}

/// Why the output is silent although the user did not mute it.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum Hold {
    /// Microphone and speaker were howling.
    Feedback,
    /// The sound moved to another device while a microphone was live.
    DeviceChanged,
}

/// Levels since the last reading. Linear, relative to full scale.
#[derive(Debug, Clone, Copy, Default, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct OutputLevels {
    pub peak: [f32; 2],
    pub rms: [f32; 2],
    /// Smallest gain of the protection: 1 when it did nothing.
    pub reduction: f32,
    /// DC that was removed, after routing and before volume.
    pub dc: [f32; 2],
    /// Peak voltage of every source.
    pub source_peak: [f32; MAX_SOURCES],
}

#[derive(Debug)]
struct Source {
    gains: [AtomicF32; 2],
    peak: AtomicF32,
}

/// Everything the control side, the simulation and the callback share.
#[derive(Debug)]
pub struct OutputShared {
    rate: u32,
    // Transport, written by the session.
    playing: AtomicBool,
    speed: AtomicF32,
    written: AtomicU64,
    flush_to: AtomicU64,
    // Progress, written by the callback.
    read: AtomicU64,
    callbacks: AtomicU32,
    largest_callback: AtomicU32,
    device_rate: AtomicU32,
    // Control.
    connected: AtomicBool,
    generation: AtomicU32,
    latency: AtomicF32,
    volume: AtomicF32,
    muted: AtomicBool,
    hold: AtomicU32,
    safety: AtomicU32,
    microphone_live: AtomicBool,
    test_sounds: AtomicU32,
    test_sounds_done: AtomicU32,
    sources: [Source; MAX_SOURCES],
    // Measurements, written by the callback.
    peak: [AtomicF32; 2],
    power: [AtomicF32; 2],
    reduction: AtomicF32,
    dc: [AtomicF32; 2],
    underruns: AtomicU32,
    faults: AtomicU32,
    feedbacks: AtomicU32,
}

impl OutputShared {
    fn new(rate: u32) -> Self {
        Self {
            rate,
            playing: AtomicBool::new(false),
            speed: AtomicF32::new(1.0),
            written: AtomicU64::new(0),
            flush_to: AtomicU64::new(0),
            read: AtomicU64::new(0),
            callbacks: AtomicU32::new(0),
            largest_callback: AtomicU32::new(0),
            device_rate: AtomicU32::new(rate),
            connected: AtomicBool::new(false),
            generation: AtomicU32::new(0),
            latency: AtomicF32::new(0.04),
            volume: AtomicF32::new(0.0),
            muted: AtomicBool::new(false),
            hold: AtomicU32::new(0),
            safety: AtomicU32::new(SafetyLevel::default() as u32),
            microphone_live: AtomicBool::new(false),
            test_sounds: AtomicU32::new(0),
            test_sounds_done: AtomicU32::new(0),
            sources: std::array::from_fn(|_| Source {
                gains: Route::default().gains().map(AtomicF32::new),
                peak: AtomicF32::default(),
            }),
            peak: Default::default(),
            power: Default::default(),
            reduction: AtomicF32::new(1.0),
            dc: Default::default(),
            underruns: AtomicU32::new(0),
            faults: AtomicU32::new(0),
            feedbacks: AtomicU32::new(0),
        }
    }

    pub fn set_volume_db(&self, db: f32) {
        // The slider's lowest position is silence, not merely quiet.
        let gain = if db <= -60.0 { 0.0 } else { db_to_gain(db.min(0.0)) };
        self.volume.store(gain);
    }
    pub fn set_muted(&self, muted: bool) {
        self.muted.store(muted, Relaxed);
    }
    pub fn set_safety(&self, level: SafetyLevel) {
        self.safety.store(level as u32, Relaxed);
    }
    pub fn set_latency(&self, seconds: f32) {
        self.latency.store(seconds);
    }
    pub fn set_route(&self, source: usize, route: Route) {
        if let Some(source) = self.sources.get(source) {
            for (slot, gain) in source.gains.iter().zip(route.gains()) {
                slot.store(gain);
            }
        }
    }
    pub fn set_microphone_live(&self, live: bool) {
        self.microphone_live.store(live, Relaxed);
    }
    pub fn request_test_sound(&self) {
        self.test_sounds.fetch_add(1, Relaxed);
    }
    pub fn set_hold(&self, hold: Option<Hold>) {
        let code = match hold {
            None => 0,
            Some(Hold::Feedback) => 1,
            Some(Hold::DeviceChanged) => 2,
        };
        self.hold.store(code, Relaxed);
    }
    pub fn hold(&self) -> Option<Hold> {
        match self.hold.load(Relaxed) {
            1 => Some(Hold::Feedback),
            2 => Some(Hold::DeviceChanged),
            _ => None,
        }
    }
    /// Tells whether a stream is running, and restarts the clock watch.
    pub fn set_connected(&self, connected: bool) {
        self.connected.store(connected, Release);
        self.generation.fetch_add(1, Release);
    }
    pub fn callbacks(&self) -> u32 {
        self.callbacks.load(Relaxed)
    }
    pub fn underruns(&self) -> u32 {
        self.underruns.load(Relaxed)
    }
    pub fn faults(&self) -> u32 {
        self.faults.load(Relaxed)
    }
    pub fn feedbacks(&self) -> u32 {
        self.feedbacks.load(Relaxed)
    }

    /// Reads the meters and starts the next measurement.
    pub fn take_levels(&self) -> OutputLevels {
        OutputLevels {
            peak: std::array::from_fn(|i| self.peak[i].take()),
            rms: std::array::from_fn(|i| self.power[i].load().max(0.0).sqrt()),
            reduction: {
                let value = self.reduction.load();
                self.reduction.store(1.0);
                value
            },
            dc: std::array::from_fn(|i| self.dc[i].load()),
            source_peak: std::array::from_fn(|i| self.sources[i].peak.take()),
        }
    }

    fn waiting(&self) -> u64 {
        self.written
            .load(Acquire)
            .saturating_sub(self.read.load(Acquire).max(self.flush_to.load(Relaxed)))
    }

    /// Simulated frames that should wait in the ring at the current speed.
    fn target(&self) -> u64 {
        let device_rate = self.device_rate.load(Relaxed).max(1) as f32;
        // Two callbacks at least, whatever latency was asked for: the device
        // takes one in a single gulp while the next is being simulated.
        let gulps = 2.0 * self.largest_callback.load(Relaxed) as f32 / device_rate;
        let seconds = self.latency.load().max(gulps).min(RING_SECONDS * 0.8);
        (seconds * self.rate as f32 * self.speed.load()).ceil() as u64 + 2
    }
}

/// What the simulation should do next.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Demand {
    /// Simulate this many frames now. Zero means the ring is full enough.
    Frames(usize),
    /// No device is running. Pace the simulation with another clock.
    ClockStopped,
}

/// The simulation's end.
#[derive(Debug)]
pub struct OutputPort {
    shared: Arc<OutputShared>,
    ring: Producer<SourceFrame>,
    seen: (u32, u32),
    seen_at: Instant,
}

impl OutputPort {
    pub fn sample_rate(&self) -> u32 {
        self.shared.rate
    }

    /// How many frames to simulate now. Never locks or waits.
    pub fn demand(&mut self) -> Demand {
        if !self.shared.connected.load(Acquire) {
            return Demand::ClockStopped;
        }
        let now = (self.shared.callbacks(), self.shared.generation.load(Acquire));
        if now != self.seen {
            self.seen = now;
            self.seen_at = Instant::now();
        } else if self.seen_at.elapsed() > CLOCK_TIMEOUT {
            return Demand::ClockStopped;
        }
        if !self.shared.playing.load(Relaxed) {
            return Demand::Frames(0);
        }
        let missing = self.shared.target().saturating_sub(self.shared.waiting());
        Demand::Frames((missing as usize).min(self.ring.slots()))
    }

    /// Adds frames in the order they should be heard, so in reverse the
    /// session sends later moments first. Returns how many fitted.
    pub fn push(&mut self, frames: &[SourceFrame]) -> usize {
        let count = frames.len().min(self.ring.slots());
        if self.ring.push_entire_slice(&frames[..count]).is_err() {
            return 0;
        }
        self.shared.written.fetch_add(count as u64, Release);
        count
    }

    /// Follows the transport like tape: `speed` is simulated seconds per real
    /// second, so 0.5 sounds an octave lower.
    pub fn set_transport(&mut self, playing: bool, speed: f32) {
        let speed = if speed.is_finite() { speed } else { 1.0 };
        self.shared.speed.store(speed.clamp(1e-9, 1.0));
        self.shared.playing.store(playing, Relaxed);
    }

    /// Drops what waits in the ring, for a jump in time or a change of
    /// direction. The sound fades out before and in after, without a click.
    pub fn flush(&mut self) {
        let written = self.shared.written.load(Relaxed);
        self.shared.flush_to.store(written, Release);
    }

    /// Simulated seconds between the newest frame and what is heard now, not
    /// counting the device's own buffer.
    pub fn latency(&self) -> f64 {
        self.shared.waiting() as f64 / f64::from(self.shared.rate)
    }
}

/// Two soft notes, left then right, to find out which device is playing.
#[derive(Debug)]
struct TestSound {
    requests: u32,
    /// Frames since the start, if it is playing.
    frame: Option<u32>,
}

impl TestSound {
    const NOTE_SECONDS: f32 = 0.7;
    const LEVEL: f32 = 0.4;

    fn next(&mut self, rate: u32) -> [f32; 2] {
        let Some(frame) = self.frame else {
            return [0.0; 2];
        };
        let time = frame as f32 / rate as f32;
        let note = (time / Self::NOTE_SECONDS) as usize;
        if note > 1 {
            self.frame = None;
            return [0.0; 2];
        }
        self.frame = Some(frame + 1);
        let within = time - note as f32 * Self::NOTE_SECONDS;
        let hz = [523.25, 659.26][note];
        let shape = (within / 0.01).min(1.0)
            * (-within * 5.0).exp()
            * ((Self::NOTE_SECONDS - within) / 0.05).min(1.0);
        let mut out = [0.0; 2];
        out[note] = Self::LEVEL * shape * (std::f32::consts::TAU * hz * within).sin();
        out
    }
}

/// The audio callback's end. `render` never locks, allocates or waits.
#[derive(Debug)]
pub struct OutputRenderer {
    shared: Arc<OutputShared>,
    heard: Arc<SharedTone>,
    ring: Consumer<SourceFrame>,
    rate: u32,
    resampler: Resampler<2>,
    gate: Gate,
    volume: Glide,
    audible: Glide,
    routes: [[Glide; 2]; MAX_SOURCES],
    last: [f32; 2],
    starved: bool,
    protection: Protection,
    source_tone: ToneTracker,
    guard: FeedbackGuard,
    dip: bool,
    dip_gain: Glide,
    /// Whether time stopped or the simulation fell behind during this block.
    interrupted: bool,
    gap: bool,
    test: TestSound,
    power: [f32; 2],
    power_rate: f32,
}

pub fn output(rate: u32, heard: Arc<SharedTone>) -> (OutputPort, OutputRenderer) {
    let shared = Arc::new(OutputShared::new(rate));
    let (producer, consumer) = RingBuffer::new((RING_SECONDS * rate as f32) as usize);
    let port = OutputPort {
        shared: shared.clone(),
        ring: producer,
        seen: (0, 0),
        seen_at: Instant::now(),
    };
    let renderer = OutputRenderer::assemble(shared, heard, consumer, rate);
    (port, renderer)
}

impl OutputRenderer {
    fn assemble(
        shared: Arc<OutputShared>,
        heard: Arc<SharedTone>,
        ring: Consumer<SourceFrame>,
        rate: u32,
    ) -> Self {
        let session = shared.rate;
        Self {
            rate,
            resampler: Resampler::new(f64::from(session) / f64::from(rate)),
            gate: Gate::closed(FADE_SECONDS, rate),
            volume: Glide::new(0.0, 0.03, rate),
            audible: Glide::new(1.0, 0.03, rate),
            routes: [[Glide::new(0.0, 0.01, session); 2]; MAX_SOURCES],
            last: [0.0; 2],
            starved: true,
            protection: Protection::new(rate),
            source_tone: ToneTracker::new(rate),
            guard: FeedbackGuard::default(),
            dip: false,
            dip_gain: Glide::new(1.0, 0.01, rate),
            interrupted: false,
            gap: false,
            // A request made while the device was closed still counts.
            test: TestSound { requests: shared.test_sounds_done.load(Relaxed), frame: None },
            power: [0.0; 2],
            power_rate: crate::dsp::time_constant(0.3, rate),
            shared,
            heard,
            ring,
        }
    }

    pub fn shared(&self) -> &Arc<OutputShared> {
        &self.shared
    }

    /// Prepares for a device, before its stream starts. Starts softly.
    pub fn for_device(self, rate: u32) -> Self {
        self.shared.device_rate.store(rate, Relaxed);
        self.shared.largest_callback.store(0, Relaxed);
        Self::assemble(self.shared, self.heard, self.ring, rate)
    }

    fn next_source_frame(&mut self) -> Option<[f32; 2]> {
        let frame = self.ring.pop().ok()?;
        self.shared.read.fetch_add(1, Release);
        let mut mix = [0.0; 2];
        for ((x, glides), source) in frame.iter().zip(&mut self.routes).zip(&self.shared.sources) {
            for ((sum, glide), gain) in mix.iter_mut().zip(glides).zip(&source.gains) {
                *sum += x * glide.next(gain.load());
            }
        }
        for (x, source) in frame.iter().zip(&self.shared.sources) {
            source.peak.raise(x.abs());
        }
        // An infinite value inside the resampler would last for many samples.
        // Pass it on once, to be counted as a fault and silenced.
        if mix.iter().all(|x| x.is_finite()) {
            self.last = mix;
            Some(mix)
        } else {
            self.shared.faults.fetch_add(1, Relaxed);
            Some([0.0; 2])
        }
    }

    /// Fills the device's buffer. The first two channels carry the sound; on a
    /// mono device both are combined, and further channels stay silent.
    pub fn render(&mut self, out: &mut [f32], channels: usize) {
        let channels = channels.max(1);
        let frames = out.len() / channels;
        let shared = self.shared.clone();
        shared.largest_callback.fetch_max(frames as u32, Relaxed);

        let playing = shared.playing.load(Relaxed);
        let speed = shared.speed.load();
        let step = f64::from(speed) * f64::from(shared.rate) / f64::from(self.rate);
        let audible = ((speed - SILENT_SPEED) / (AUDIBLE_SPEED - SILENT_SPEED)).clamp(0.0, 1.0);
        let limits = Limits::from(SafetyLevel::from_index(shared.safety.load(Relaxed)));
        let microphone = shared.microphone_live.load(Relaxed);
        let mut volume = shared.volume.load();
        if shared.muted.load(Relaxed) || shared.hold().is_some() {
            volume = 0.0;
        }
        if self.starved && shared.waiting() >= (shared.target() / 2).max(1) {
            self.starved = false;
        }
        let requests = shared.test_sounds.load(Relaxed);
        if requests != self.test.requests {
            shared.test_sounds_done.store(requests, Relaxed);
            self.test = TestSound { requests, frame: Some(0) };
            self.protection.skip_soft_start();
        }
        let mut lowest_gain = 1f32;
        let mut peaks = [0f32; 2];

        for frame in out.chunks_exact_mut(channels) {
            let flush_to = shared.flush_to.load(Acquire);
            let flushing = flush_to > shared.read.load(Relaxed);
            if self.gate.is_closed() && flushing {
                while shared.read.load(Relaxed) < flush_to && self.ring.pop().is_ok() {
                    shared.read.fetch_add(1, Release);
                }
                self.resampler.reset();
                self.last = [0.0; 2];
            }

            let gate = self.gate.next(playing && !flushing && !self.starved);
            self.interrupted |= !playing || flushing;
            self.gap |= gate < 1.0;
            let mut x = [0.0; 2];
            if !self.gate.is_closed() {
                while self.resampler.needs_input() {
                    let next = if self.starved { None } else { self.next_source_frame() };
                    let next = next.unwrap_or_else(|| {
                        if !self.starved && playing && !flushing {
                            shared.underruns.fetch_add(1, Relaxed);
                        }
                        self.starved = true;
                        self.last
                    });
                    self.resampler.push(next);
                }
                x = self.resampler.pull(step).map(|x| x * gate);
            }

            let audible = self.audible.next(audible);
            if let Some(tone) =
                self.source_tone.next(x[0] + x[1] - self.protection.removed().iter().sum::<f32>())
            {
                let played = self.power[0].max(self.power[1]).sqrt();
                let interrupted = std::mem::take(&mut self.interrupted);
                let gap = std::mem::take(&mut self.gap);
                let verdict = if !microphone || interrupted {
                    self.guard.interrupted()
                } else if gap {
                    self.guard.gap(tone, self.heard.load())
                } else {
                    self.guard.next(tone, played, self.heard.load())
                };
                self.dip = verdict == Verdict::Dip;
                if verdict == Verdict::Feedback {
                    shared.feedbacks.fetch_add(1, Relaxed);
                    shared.set_hold(Some(Hold::Feedback));
                    volume = 0.0;
                }
            }
            let level = self.volume.next(volume);
            let test = self.test.next(self.rate);
            let sum = [x[0] * audible + test[0], x[1] * audible + test[1]];
            let mut done = self.protection.next(sum, level, limits);
            // After the limiter, which would otherwise make up for the dip.
            let dip = self.dip_gain.next(if self.dip { 0.0 } else { 1.0 });
            done.frame = done.frame.map(|x| x * dip);
            if done.fault {
                shared.faults.fetch_add(1, Relaxed);
            }
            lowest_gain = lowest_gain.min(done.reduction);
            for ((x, peak), power) in done.frame.iter().zip(&mut peaks).zip(&mut self.power) {
                *peak = peak.max(x.abs());
                *power += (x * x - *power) * self.power_rate;
            }

            frame.fill(0.0);
            if channels == 1 {
                frame[0] = (done.frame[0] + done.frame[1]) * 0.5;
            } else {
                frame[..2].copy_from_slice(&done.frame);
            }
        }

        let dc = self.protection.dc();
        for side in 0..2 {
            shared.peak[side].raise(peaks[side]);
            shared.power[side].store(self.power[side]);
            shared.dc[side].store(dc[side]);
        }
        if lowest_gain < shared.reduction.load() {
            shared.reduction.store(lowest_gain);
        }
        shared.callbacks.fetch_add(1, Release);
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::f32::consts::TAU;

    const RATE: u32 = 48_000;

    struct Bench {
        port: OutputPort,
        renderer: OutputRenderer,
        time: u64,
        backwards: bool,
        signal: fn(f64) -> f32,
        heard: Vec<f32>,
    }

    impl Bench {
        fn new(device_rate: u32, signal: fn(f64) -> f32) -> Self {
            let (mut port, renderer) = output(RATE, Arc::default());
            let renderer = renderer.for_device(device_rate);
            renderer.shared.set_volume_db(0.0);
            renderer.shared.set_safety(SafetyLevel::FullRange);
            renderer.shared.set_connected(true);
            port.set_transport(true, 1.0);
            Self { port, renderer, time: 1 << 30, backwards: false, signal, heard: Vec::new() }
        }

        /// One device callback, with the simulation keeping up before it.
        fn tick(&mut self) {
            if let Demand::Frames(count) = self.port.demand() {
                let frames: Vec<SourceFrame> = (0..count)
                    .map(|_| {
                        self.time = if self.backwards { self.time - 1 } else { self.time + 1 };
                        let mut frame = [0.0; MAX_SOURCES];
                        frame[0] = (self.signal)(
                            (self.time - (1 << 30) + (1 << 20)) as f64 / f64::from(RATE),
                        );
                        frame
                    })
                    .collect();
                assert_eq!(self.port.push(&frames), count);
            }
            self.render_only();
        }

        fn render_only(&mut self) {
            let mut out = [0.0; 960];
            self.renderer.render(&mut out, 2);
            self.heard.extend(out.chunks(2).map(|f| f[0]));
        }

        fn run(&mut self, seconds: f32) {
            let ticks = (seconds * self.renderer.rate as f32 / 480.0) as usize;
            (0..ticks).for_each(|_| self.tick());
        }

        fn largest_step(&self) -> f32 {
            self.heard.windows(2).fold(0.0, |m, w| m.max((w[1] - w[0]).abs()))
        }
    }

    fn a440(t: f64) -> f32 {
        0.2 * (std::f64::consts::TAU * 440.0 * t).sin() as f32
    }

    fn hz(signal: &[f32], rate: u32) -> f32 {
        let rising = signal.windows(2).filter(|w| w[0] < 0.0 && w[1] >= 0.0).count();
        rising as f32 * rate as f32 / signal.len() as f32
    }

    #[test]
    fn plays_a_tone_at_any_device_rate_without_gaps() {
        for rate in [44_100, 48_000, 96_000] {
            let mut bench = Bench::new(rate, a440);
            bench.run(2.0);
            let settled = &bench.heard[rate as usize * 3 / 2..];
            assert!((hz(settled, rate) - 440.0).abs() < 5.0);
            assert!((settled.iter().fold(0f32, |m, x| m.max(x.abs())) - 0.2).abs() < 0.005);
            assert_eq!(bench.renderer.shared.underruns(), 0);
        }
    }

    #[test]
    fn the_device_is_the_clock() {
        let mut bench = Bench::new(44_100, a440);
        bench.run(1.0);
        let start = bench.time;
        bench.run(5.0);
        let simulated = (bench.time - start) as f64 / f64::from(RATE);
        let real = (5.0f64 * 44_100.0 / 480.0).floor() * 480.0 / 44_100.0;
        assert!((simulated - real).abs() < 0.001, "{simulated} s in {real} s");
    }

    #[test]
    fn half_speed_lowers_the_pitch_by_an_octave() {
        let mut bench = Bench::new(RATE, a440);
        bench.run(1.0);
        bench.port.set_transport(true, 0.5);
        bench.run(2.0);
        assert!((hz(&bench.heard[RATE as usize * 2..], RATE) - 220.0).abs() < 5.0);
    }

    #[test]
    fn transport_changes_never_click() {
        // The steepest slope of the tone itself, plus a little.
        let limit = 0.2 * TAU * 440.0 / RATE as f32 * 1.6;
        let mut bench = Bench::new(RATE, a440);
        bench.run(1.5);
        bench.port.set_transport(false, 1.0);
        bench.run(0.3);
        assert!(bench.heard[bench.heard.len() - 480..].iter().all(|x| x.abs() < 1e-4));
        bench.port.set_transport(true, 1.0);
        bench.run(0.3);
        bench.port.flush();
        bench.backwards = true;
        bench.run(0.5);
        bench.port.flush();
        bench.time += 12_345;
        bench.run(0.5);
        bench.port.set_transport(true, 0.3);
        bench.run(0.5);
        assert!(bench.largest_step() < limit, "{} > {limit}", bench.largest_step());
        assert_eq!(bench.renderer.shared.underruns(), 0);
    }

    #[test]
    fn a_simulation_that_falls_behind_fades_and_recovers() {
        let mut bench = Bench::new(RATE, a440);
        bench.run(1.5);
        (0..30).for_each(|_| bench.render_only());
        assert!(bench.heard[bench.heard.len() - 480..].iter().all(|x| x.abs() < 1e-3));
        assert_eq!(bench.renderer.shared.underruns(), 1);
        bench.run(0.5);
        let settled = &bench.heard[bench.heard.len() - 4800..];
        assert!(settled.iter().any(|x| x.abs() > 0.19));
        let limit = 0.2 * TAU * 440.0 / RATE as f32 * 1.6;
        assert!(bench.largest_step() < limit);
    }

    #[test]
    fn very_slow_time_is_silent_but_keeps_moving() {
        let mut bench = Bench::new(RATE, a440);
        bench.port.set_transport(true, 0.001);
        bench.run(1.0);
        let start = bench.time;
        bench.run(2.0);
        assert!(((bench.time - start) as i64 - 96).abs() <= 2);
        assert!(bench.heard[RATE as usize..].iter().all(|x| x.abs() < 1e-3));
    }

    #[test]
    fn reports_a_stopped_clock() {
        let mut bench = Bench::new(RATE, a440);
        bench.run(0.1);
        assert!(matches!(bench.port.demand(), Demand::Frames(_)));
        std::thread::sleep(CLOCK_TIMEOUT + Duration::from_millis(60));
        assert_eq!(bench.port.demand(), Demand::ClockStopped);
        bench.render_only();
        assert!(matches!(bench.port.demand(), Demand::Frames(_)));
        bench.renderer.shared.set_connected(false);
        assert_eq!(bench.port.demand(), Demand::ClockStopped);
    }

    #[test]
    fn routes_to_one_side_and_scales_by_voltage() {
        let mut bench = Bench::new(RATE, |t| a440(t) * 100.0);
        let route = Route { side: Side::Right, full_scale_volts: 100.0, ..Route::default() };
        bench.renderer.shared.set_route(0, route);
        bench.run(1.5);
        bench.renderer.shared.take_levels();
        bench.run(0.3);
        let levels = bench.renderer.shared.take_levels();
        assert!(levels.peak[0] < 1e-4 && (levels.peak[1] - 0.2).abs() < 0.005, "{levels:?}");
        assert!((levels.source_peak[0] - 20.0).abs() < 0.1);
    }

    /// Seconds until the loop is stopped. What is played returns through the
    /// microphone after `delay`, and the circuit amplifies it by `gain` and
    /// clips at `rail`. Zero if it died by itself. `stall` leaves out the simulation's work now and then.
    fn stop_loop(delay: f32, gain: f32, rail: f32, noise: f32, stall: bool) -> Option<f32> {
        let mut bench = Bench::new(RATE, a440);
        bench.renderer.shared.set_microphone_live(true);
        bench.renderer.shared.set_volume_db(-20.0);
        let mut room = std::collections::VecDeque::from(vec![0f32; (delay * 48_000.0) as usize]);
        let mut ear = ToneTracker::new(RATE);
        let mut random = 1u32;
        for tick in 0..1000 {
            let count = match bench.port.demand() {
                Demand::Frames(count) if !(stall && tick % 90 < 6) => count,
                _ => 0,
            };
            let frames: Vec<SourceFrame> = (0..count)
                .map(|n| {
                    random = random.wrapping_mul(1_664_525).wrapping_add(1_013_904_223);
                    let hiss = (random as f32 / u32::MAX as f32 - 0.5) * noise;
                    let start =
                        if tick < 100 { a440(n as f64 / f64::from(RATE)) * 0.01 } else { 0.0 };
                    let heard = room.pop_front().unwrap_or(0.0) + hiss + start;
                    if let Some(tone) = ear.next(heard) {
                        bench.renderer.heard.store(tone);
                    }
                    let mut frame = [0.0; MAX_SOURCES];
                    frame[0] = (heard * gain).clamp(-rail, rail);
                    frame
                })
                .collect();
            bench.port.push(&frames);
            let mut out = [0.0; 960];
            bench.renderer.render(&mut out, 2);
            room.extend(out.chunks(2).map(|f| f[0]));
            if bench.renderer.shared.hold() == Some(Hold::Feedback) {
                return Some(tick as f32 * 0.01);
            }
        }
        (bench.renderer.power[0].sqrt() < 0.01).then_some(0.0)
    }

    #[test]
    fn a_microphone_loop_is_stopped() {
        for delay in [0.03, 0.06, 0.12, 0.2] {
            for (gain, rail) in [(15.0, 1.0), (30.0, 100.0), (100.0, 1000.0), (100.0, 5.0)] {
                for noise in [0.0001, 0.01] {
                    for stall in [false, true] {
                        let time = stop_loop(delay, gain, rail, noise, stall);
                        let limit = if stall { 9.0 } else { 5.0 };
                        let case = format!("{delay} s, x{gain}, {rail} V, {noise}, {stall}");
                        assert!(time.is_some_and(|t| t < limit), "kept howling: {case}, {time:?}");
                    }
                }
            }
        }
    }
}
