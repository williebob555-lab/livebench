//! The whole system against sound cards that exist only in memory, but run on
//! their own threads and clocks like real ones.

use bench_audio::backend::*;
use bench_audio::*;
use std::f32::consts::TAU;
use std::sync::atomic::{AtomicBool, AtomicUsize, Ordering::*};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};

/// The computer's audio, as the tests see and change it.
#[derive(Default)]
struct Computer {
    devices: Mutex<Devices>,
    /// What each output played, by device id.
    played: Mutex<Vec<(String, f32)>>,
    /// Streams whose device was pulled out.
    unplugged: Mutex<Vec<String>>,
    refuse_inputs: AtomicBool,
    open: AtomicUsize,
}

fn device(id: &str, kind: DeviceKind, is_default: bool, sample_rate: u32) -> DeviceInfo {
    DeviceInfo { id: id.into(), name: id.into(), kind, is_default, channels: 2, sample_rate }
}

impl Computer {
    fn typical() -> Arc<Self> {
        let computer = Self::default();
        *computer.devices.lock().unwrap() = Devices {
            outputs: vec![
                device("speakers", DeviceKind::Speakers, true, 48_000),
                device("headphones", DeviceKind::Headphones, false, 44_100),
            ],
            inputs: vec![device("mic", DeviceKind::Microphone, true, 44_100)],
        };
        Arc::new(computer)
    }

    fn unplug(&self, id: &str) {
        let mut devices = self.devices.lock().unwrap();
        devices.outputs.retain(|d| d.id != id);
        devices.inputs.retain(|d| d.id != id);
        self.unplugged.lock().unwrap().push(id.into());
    }

    fn plug_in(&self, device: DeviceInfo) {
        self.unplugged.lock().unwrap().retain(|id| *id != device.id);
        self.devices.lock().unwrap().outputs.push(device);
    }

    /// Peak that a device played since the last call.
    fn peak(&self, id: &str) -> f32 {
        let mut played = self.played.lock().unwrap();
        let peak = played.iter().filter(|(d, _)| d == id).fold(0f32, |m, (_, x)| m.max(*x));
        played.clear();
        peak
    }
}

struct Virtual(Arc<Computer>);

struct Running {
    stop: Arc<AtomicBool>,
    thread: Option<std::thread::JoinHandle<()>>,
    computer: Arc<Computer>,
}

impl Drop for Running {
    fn drop(&mut self) {
        self.stop.store(true, SeqCst);
        self.thread.take().unwrap().join().unwrap();
        self.computer.open.fetch_sub(1, SeqCst);
    }
}

impl Virtual {
    fn start(
        &self,
        id: &str,
        mut failed: OnFailure,
        mut tick: impl FnMut() + Send + 'static,
    ) -> Box<Running> {
        let stop = Arc::new(AtomicBool::new(false));
        let (computer, id, stopped) = (self.0.clone(), id.to_owned(), stop.clone());
        computer.open.fetch_add(1, SeqCst);
        let thread = std::thread::spawn(move || {
            let mut next = Instant::now();
            while !stopped.load(SeqCst) {
                if computer.unplugged.lock().unwrap().contains(&id) {
                    failed(AudioProblem::new(ProblemCode::DeviceLost, "gone"));
                    return;
                }
                tick();
                next += Duration::from_millis(10);
                std::thread::sleep(next.saturating_duration_since(Instant::now()));
            }
        });
        Box::new(Running { stop, thread: Some(thread), computer: self.0.clone() })
    }

    fn rate(&self, id: &str) -> Result<u32, AudioProblem> {
        let devices = self.0.devices.lock().unwrap();
        devices
            .outputs
            .iter()
            .chain(&devices.inputs)
            .find(|d| d.id == id)
            .map(|d| d.sample_rate)
            .ok_or_else(|| AudioProblem::new(ProblemCode::DeviceLost, "gone"))
    }
}

impl Backend for Virtual {
    fn devices(&mut self) -> Result<Devices, AudioProblem> {
        Ok(self.0.devices.lock().unwrap().clone())
    }

    fn open_output(
        &mut self,
        id: &str,
        _: f32,
        callback: &mut dyn FnMut(StreamFormat) -> Option<OutputCallback>,
        failed: &dyn Fn() -> OnFailure,
    ) -> Result<OpenStream, AudioProblem> {
        let format = StreamFormat { sample_rate: self.rate(id)?, channels: 2 };
        // As with a real driver, a first attempt may fail and return its loan.
        drop(callback(format).expect("nothing to play"));
        let mut render = callback(format).expect("the first attempt kept the renderer");
        let (computer, name) = (self.0.clone(), id.to_owned());
        let mut buffer = vec![0f32; format.sample_rate as usize / 100 * 2];
        let guard = self.start(id, failed(), move || {
            render(&mut buffer);
            let peak = buffer.iter().fold(0f32, |m, x| m.max(x.abs()));
            computer.played.lock().unwrap().push((name.clone(), peak));
        });
        Ok(OpenStream { format, guard })
    }

    fn open_input(
        &mut self,
        id: &str,
        _: f32,
        callback: &mut dyn FnMut(StreamFormat) -> Option<InputCallback>,
        failed: &dyn Fn() -> OnFailure,
    ) -> Result<OpenStream, AudioProblem> {
        if self.0.refuse_inputs.load(SeqCst) {
            return Err(AudioProblem::new(ProblemCode::PermissionDenied, "blocked"));
        }
        let format = StreamFormat { sample_rate: self.rate(id)?, channels: 2 };
        let mut capture = callback(format).expect("nothing to record into");
        let mut time = 0u32;
        let guard = self.start(id, failed(), move || {
            let chunk: Vec<f32> = (0..441)
                .flat_map(|_| {
                    time += 1;
                    [0.25 * (TAU * 300.0 * time as f32 / 44_100.0).sin(); 2]
                })
                .collect();
            capture(&chunk);
        });
        Ok(OpenStream { format, guard })
    }
}

/// A running system with a stand-in for the simulation thread, which plays a
/// tone plus whatever the microphone hears.
struct Bench {
    system: AudioSystem,
    computer: Arc<Computer>,
    stop: Arc<AtomicBool>,
    clock_stopped: Arc<AtomicBool>,
    thread: Option<std::thread::JoinHandle<()>>,
}

impl Bench {
    fn start(settings: AudioSettings) -> Self {
        let computer = Computer::typical();
        let backend = computer.clone();
        let system = AudioSystem::start(48_000, settings, move || Virtual(backend)).unwrap();
        let (mut output, mut input) = system.take_ports().unwrap();
        let stop = Arc::new(AtomicBool::new(false));
        let clock_stopped = Arc::new(AtomicBool::new(false));
        let (stopped, no_clock) = (stop.clone(), clock_stopped.clone());
        let thread = std::thread::spawn(move || {
            output.set_transport(true, 1.0);
            let mut time = 0u64;
            while !stopped.load(SeqCst) {
                let demand = output.demand();
                no_clock.store(demand == Demand::ClockStopped, SeqCst);
                if let Demand::Frames(count) = demand {
                    let mut heard = vec![[0.0; 2]; count];
                    input.pull(&mut heard);
                    let frames: Vec<SourceFrame> = heard
                        .iter()
                        .map(|h| {
                            time += 1;
                            let mut frame = [0.0; MAX_SOURCES];
                            frame[0] =
                                0.5 * (TAU * 500.0 * (time % 48_000) as f32 / 48_000.0).sin();
                            frame[1] = h[0];
                            frame
                        })
                        .collect();
                    output.push(&frames);
                }
                std::thread::sleep(Duration::from_millis(2));
            }
        });
        Self { system, computer, stop, clock_stopped, thread: Some(thread) }
    }

    fn wait(&self, what: &str, condition: impl Fn(&AudioStatus) -> bool) -> AudioStatus {
        let start = Instant::now();
        loop {
            let status = self.system.status();
            if condition(&status) {
                return status;
            }
            assert!(start.elapsed() < Duration::from_secs(8), "never {what}: {status:#?}");
            std::thread::sleep(Duration::from_millis(10));
        }
    }

    fn wait_for_sound(&self, id: &str) {
        self.computer.peak(id);
        let start = Instant::now();
        while self.computer.peak(id) < 0.005 {
            assert!(start.elapsed() < Duration::from_secs(8), "{id} stays silent");
            std::thread::sleep(Duration::from_millis(50));
        }
    }
}

impl Drop for Bench {
    fn drop(&mut self) {
        self.stop.store(true, SeqCst);
        self.thread.take().unwrap().join().unwrap();
    }
}

fn with_microphone() -> AudioSettings {
    AudioSettings { input_allowed: true, ..AudioSettings::default() }
}

fn plays_on(status: &AudioStatus, id: &str) -> bool {
    status.output.state == StreamState::Running
        && status.output.device.as_ref().is_some_and(|d| d.id == id)
}

#[test]
fn opens_only_what_is_needed_and_allowed() {
    let bench = Bench::start(AudioSettings::default());
    bench.wait("listed", |s| s.devices.outputs.len() == 2);
    assert_eq!(bench.computer.open.load(SeqCst), 0);
    bench.system.set_needs(true, true);
    bench.wait("playing", |s| plays_on(s, "speakers"));
    std::thread::sleep(Duration::from_millis(400));
    assert_eq!(bench.system.status().input.state, StreamState::Off, "not allowed yet");
    bench.system.set_settings(with_microphone());
    let status = bench.wait("listening", |s| s.input.state == StreamState::Running);
    assert!(status.feedback_risk);
    bench.wait_for_sound("speakers");
    bench.system.set_needs(false, false);
    bench.wait("closed", |s| s.output.state == StreamState::Off);
    assert_eq!(bench.computer.open.load(SeqCst), 0);
    assert!(bench.clock_stopped.load(SeqCst));
}

#[test]
fn survives_unplugging_and_returns_to_the_chosen_device() {
    let choice = DeviceChoice { id: Some("headphones".into()), name: Some("headphones".into()) };
    let bench = Bench::start(AudioSettings { output: choice, ..AudioSettings::default() });
    bench.system.set_needs(true, false);
    bench.wait("on headphones", |s| plays_on(s, "headphones"));
    bench.wait_for_sound("headphones");
    bench.computer.unplug("headphones");
    let status = bench.wait("moved", |s| plays_on(s, "speakers"));
    assert!(status.output.substitute && status.hold.is_none());
    bench.wait_for_sound("speakers");
    bench.computer.plug_in(device("headphones", DeviceKind::Headphones, false, 44_100));
    let status = bench.wait("back", |s| plays_on(s, "headphones"));
    assert!(!status.output.substitute);
    bench.wait_for_sound("headphones");
}

#[test]
fn stays_silent_when_headphones_vanish_with_a_live_microphone() {
    let choice = DeviceChoice { id: Some("headphones".into()), name: None };
    let bench = Bench::start(AudioSettings { output: choice, ..with_microphone() });
    bench.system.set_needs(true, true);
    bench.wait("on headphones", |s| {
        plays_on(s, "headphones") && s.input.state == StreamState::Running
    });
    bench.wait_for_sound("headphones");
    bench.computer.unplug("headphones");
    bench.wait("held", |s| plays_on(s, "speakers") && s.hold == Some(Hold::DeviceChanged));
    bench.computer.peak("speakers");
    std::thread::sleep(Duration::from_millis(1300));
    assert!(bench.computer.peak("speakers") < 1e-3);
    bench.system.resume();
    bench.wait_for_sound("speakers");
}

#[test]
fn explains_a_blocked_microphone_and_retries() {
    let bench = Bench::start(with_microphone());
    bench.computer.refuse_inputs.store(true, SeqCst);
    bench.system.monitor_input(true);
    let status = bench.wait("refused", |s| s.input.state == StreamState::Failed);
    assert_eq!(status.input.problem.unwrap().code, ProblemCode::PermissionDenied);
    bench.computer.refuse_inputs.store(false, SeqCst);
    bench.wait("allowed", |s| s.input.state == StreamState::Running && s.input.problem.is_none());
    std::thread::sleep(Duration::from_millis(300));
    let levels = bench.system.take_levels();
    assert!((levels.input.peak[0] - 0.25).abs() < 0.01);
}

#[test]
fn no_device_at_all_is_a_state_not_a_failure_of_the_app() {
    let bench = Bench::start(AudioSettings::default());
    bench.computer.unplug("speakers");
    bench.computer.unplug("headphones");
    bench.system.refresh();
    bench.system.set_needs(true, false);
    let status = bench.wait("without device", |s| {
        s.output.problem.as_ref().is_some_and(|p| p.code == ProblemCode::NoDevice)
    });
    assert_eq!(status.output.state, StreamState::Failed);
    assert!(bench.clock_stopped.load(SeqCst));
    bench.computer.plug_in(device("speakers", DeviceKind::Speakers, true, 96_000));
    bench.wait_for_sound("speakers");
}

#[test]
fn the_test_sound_opens_the_device_and_closes_it_again() {
    let bench = Bench::start(AudioSettings::default());
    bench.wait("listed", |s| !s.devices.outputs.is_empty());
    bench.system.play_test_sound();
    bench.wait("playing", |s| s.output.state == StreamState::Running);
    bench.wait_for_sound("speakers");
    bench.wait("closed", |s| s.output.state == StreamState::Off);
}

#[test]
fn settings_survive_a_round_trip_and_older_files() {
    let settings = with_microphone();
    let json = serde_json::to_string(&settings).unwrap();
    assert_eq!(serde_json::from_str::<AudioSettings>(&json).unwrap(), settings);
    let old: AudioSettings = serde_json::from_str(r#"{"volumeDb":-30}"#).unwrap();
    assert_eq!(old, AudioSettings { volume_db: -30.0, ..AudioSettings::default() });
}
