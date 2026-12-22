//! Keeps the right devices running. One control thread owns the backend and
//! its streams; everything else talks to it through [`AudioSystem`].

use crate::backend::*;
use crate::input::{InputCapture, InputLevels, InputPort, InputShared, input};
use crate::library::ClipLibrary;
use crate::output::{Hold, OutputLevels, OutputPort, OutputRenderer, OutputShared, Route, output};
use crate::protect::SafetyLevel;
use crate::tone::SharedTone;
use serde::{Deserialize, Serialize};
use std::sync::mpsc::{Receiver, RecvTimeoutError, Sender, channel};
use std::sync::{Arc, Mutex, MutexGuard, PoisonError};
use std::thread::JoinHandle;
use std::time::{Duration, Instant};

const DEVICE_POLL: Duration = Duration::from_secs(2);
const RETRY: Duration = Duration::from_secs(2);
/// A running stream that has not called back for this long is dead.
const STALLED: Duration = Duration::from_secs(3);
const TEST_SOUND: Duration = Duration::from_millis(2500);

/// The user's pick, or the system's default when `id` is absent.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct DeviceChoice {
    pub id: Option<String>,
    /// Kept to name the device while it is unplugged.
    pub name: Option<String>,
}

#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum Latency {
    /// For playing an instrument through a circuit.
    Low,
    #[default]
    Balanced,
    /// For large circuits and slow computers.
    Safe,
}

impl Latency {
    fn ring_seconds(self) -> f32 {
        match self {
            Self::Low => 0.012,
            Self::Balanced => 0.03,
            Self::Safe => 0.1,
        }
    }
    fn buffer_seconds(self) -> f32 {
        match self {
            Self::Low => 0.005,
            Self::Balanced => 0.01,
            Self::Safe => 0.025,
        }
    }
}

/// Preferences, saved by the app. They hold for every circuit.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct AudioSettings {
    pub output: DeviceChoice,
    pub input: DeviceChoice,
    /// From -60 (silent) to 0.
    pub volume_db: f32,
    pub muted: bool,
    pub safety: SafetyLevel,
    pub latency: Latency,
    /// The microphone opens only when this is on and something needs it.
    pub input_allowed: bool,
    pub input_gain_db: f32,
}

impl Default for AudioSettings {
    fn default() -> Self {
        Self {
            output: DeviceChoice::default(),
            input: DeviceChoice::default(),
            volume_db: -20.0,
            muted: false,
            safety: SafetyLevel::default(),
            latency: Latency::default(),
            input_allowed: false,
            input_gain_db: 0.0,
        }
    }
}

#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub enum StreamState {
    /// Not needed now.
    #[default]
    Off,
    Running,
    Failed,
}

#[derive(Debug, Clone, Default, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct StreamStatus {
    pub state: StreamState,
    pub device: Option<DeviceInfo>,
    pub sample_rate: u32,
    /// The chosen device is missing and `device` stands in for it.
    pub substitute: bool,
    pub problem: Option<AudioProblem>,
}

#[derive(Debug, Clone, Default, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AudioStatus {
    /// Changes whenever anything else here does.
    pub revision: u32,
    pub devices: Devices,
    pub output: StreamStatus,
    pub input: StreamStatus,
    /// Why the output is silent although it is not muted.
    pub hold: Option<Hold>,
    /// A live microphone can probably hear the output.
    pub feedback_risk: bool,
}

/// Everything that moves all the time. Read it as often as the display needs.
#[derive(Debug, Clone, Copy, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AudioLevels {
    pub output: OutputLevels,
    pub input: InputLevels,
    /// The input repeats its last seconds, because time is not at normal speed.
    pub input_holding: bool,
    /// Times that the simulation was too slow for the speaker.
    pub underruns: u32,
    /// Times that input was missing or skipped.
    pub interruptions: u32,
    /// Invalid numbers that reached the output.
    pub faults: u32,
    pub drift_ppm: f32,
    /// Hold as of now; `AudioStatus` follows shortly after.
    pub hold: Option<Hold>,
}

enum Command {
    Settings(AudioSettings),
    Need { output: bool, input: bool },
    Monitor(bool),
    TestSound,
    Resume,
    Refresh,
    Lost(Which, u32, AudioProblem),
    Stop,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum Which {
    Output,
    Input,
}

/// Handle for the rest of the core. All methods return at once.
pub struct AudioSystem {
    ports: Mutex<Option<(OutputPort, InputPort)>>,
    clips: ClipLibrary,
    commands: Sender<Command>,
    status: Arc<Mutex<AudioStatus>>,
    output: Arc<OutputShared>,
    input: Arc<InputShared>,
    thread: Option<JoinHandle<()>>,
}

impl AudioSystem {
    /// Starts the control thread. `rate` is the simulation's sample rate, the
    /// same for every device. `backend` runs on the control thread.
    pub fn start<B: Backend>(
        rate: u32,
        settings: AudioSettings,
        backend: impl FnOnce() -> B + Send + 'static,
    ) -> std::io::Result<Self> {
        let heard = Arc::new(SharedTone::default());
        let (output_port, renderer) = output(rate, heard.clone());
        let (input_port, capture) = input(rate, heard);
        let status = Arc::new(Mutex::new(AudioStatus::default()));
        let (commands, inbox) = channel();
        let output = renderer.shared().clone();
        let input = capture.shared().clone();
        apply_levels(&settings, &output, &input);
        let control = Channel { commands: commands.clone(), status: status.clone() };
        let thread = std::thread::Builder::new().name("audio-control".into()).spawn(move || {
            Control::new(backend(), settings, renderer, capture, control).run(&inbox)
        })?;
        Ok(Self {
            ports: Mutex::new(Some((output_port, input_port))),
            clips: ClipLibrary::new(rate),
            commands,
            status,
            output,
            input,
            thread: Some(thread),
        })
    }

    /// The simulation thread's ends, for whoever runs it. They exist once.
    pub fn take_ports(&self) -> Option<(OutputPort, InputPort)> {
        self.ports.lock().unwrap_or_else(PoisonError::into_inner).take()
    }

    pub fn clips(&self) -> &ClipLibrary {
        &self.clips
    }

    fn send(&self, command: Command) {
        // Fails only when the control thread has ended, and then nothing is
        // left to control.
        let _ = self.commands.send(command);
    }

    /// Volume, mute, gain and safety act at once; devices follow shortly.
    pub fn set_settings(&self, settings: AudioSettings) {
        apply_levels(&settings, &self.output, &self.input);
        self.send(Command::Settings(settings));
    }

    /// Says which devices the circuit uses. Unused devices stay closed, so the
    /// system never shows the microphone as in use without a reason.
    pub fn set_needs(&self, output: bool, input: bool) {
        self.send(Command::Need { output, input });
    }

    /// Keeps the microphone open to show its level, without any circuit.
    pub fn monitor_input(&self, on: bool) {
        self.send(Command::Monitor(on));
    }

    /// Plays two short notes, left then right, at the current volume.
    pub fn play_test_sound(&self) {
        self.send(Command::TestSound);
    }

    /// Lets sound through again after a hold.
    pub fn resume(&self) {
        self.send(Command::Resume);
    }

    /// Looks for devices now instead of at the next regular check.
    pub fn refresh(&self) {
        self.send(Command::Refresh);
    }

    pub fn set_route(&self, source: usize, route: Route) {
        self.output.set_route(source, route);
    }

    pub fn status(&self) -> AudioStatus {
        lock(&self.status).clone()
    }

    /// Reads the meters and starts the next measurement, so use one reader.
    pub fn take_levels(&self) -> AudioLevels {
        AudioLevels {
            output: self.output.take_levels(),
            input: self.input.take_levels(),
            input_holding: self.input.is_holding(),
            underruns: self.output.underruns(),
            interruptions: self.input.interruptions(),
            faults: self.output.faults(),
            drift_ppm: self.input.drift_ppm(),
            hold: self.output.hold(),
        }
    }
}

impl Drop for AudioSystem {
    fn drop(&mut self) {
        self.send(Command::Stop);
        // A sound server that hangs must not keep the app from closing.
        let deadline = Instant::now() + Duration::from_secs(1);
        while let Some(thread) = self.thread.take_if(|_| Instant::now() < deadline) {
            if thread.is_finished() {
                let _ = thread.join();
            } else {
                self.thread = Some(thread);
                std::thread::sleep(Duration::from_millis(5));
            }
        }
    }
}

fn lock(status: &Mutex<AudioStatus>) -> MutexGuard<'_, AudioStatus> {
    status.lock().unwrap_or_else(PoisonError::into_inner)
}

fn apply_levels(settings: &AudioSettings, output: &OutputShared, input: &InputShared) {
    output.set_volume_db(settings.volume_db);
    output.set_muted(settings.muted);
    output.set_safety(settings.safety);
    output.set_latency(settings.latency.ring_seconds());
    input.set_gain_db(settings.input_gain_db);
    input.set_latency(settings.latency.ring_seconds() / 2.0);
}

/// Something lent to a stream's callback. When the stream is closed and its
/// callback dropped, it comes home, ready for the next device.
struct Lease<T> {
    item: Option<T>,
    home: Sender<T>,
}

impl<T> Drop for Lease<T> {
    fn drop(&mut self) {
        if let Some(item) = self.item.take() {
            let _ = self.home.send(item);
        }
    }
}

struct Home<T> {
    sender: Sender<T>,
    receiver: Receiver<T>,
}

impl<T> Home<T> {
    fn new(item: T) -> Self {
        let (sender, receiver) = channel();
        let _ = sender.send(item);
        Self { sender, receiver }
    }

    /// Waits a moment, since a closing stream may still be finishing its last
    /// callback on another thread.
    fn lend(&self, prepare: impl FnOnce(T) -> T) -> Option<Lease<T>> {
        let item = self.receiver.recv_timeout(Duration::from_secs(1)).ok()?;
        Some(Lease { item: Some(prepare(item)), home: self.sender.clone() })
    }
}

struct Channel {
    commands: Sender<Command>,
    status: Arc<Mutex<AudioStatus>>,
}

struct Running {
    /// Dropped to stop the stream.
    stream: OpenStream,
    device: DeviceInfo,
    serial: u32,
    latency: Latency,
    callbacks: u32,
    alive_at: Instant,
}

#[derive(Default)]
struct Line {
    running: Option<Running>,
    serial: u32,
    problem: Option<AudioProblem>,
    retry_at: Option<Instant>,
}

struct Control<B> {
    backend: B,
    settings: AudioSettings,
    channel: Channel,
    renderer: Home<OutputRenderer>,
    capture: Home<InputCapture>,
    output_shared: Arc<OutputShared>,
    input_shared: Arc<InputShared>,
    devices: Devices,
    polled_at: Option<Instant>,
    need_output: bool,
    need_input: bool,
    monitor: bool,
    test_until: Option<Instant>,
    output: Line,
    input: Line,
    /// Where sound went last, to notice that it moves to another device.
    heard_on: Option<String>,
}

impl<B: Backend> Control<B> {
    fn new(
        backend: B,
        settings: AudioSettings,
        renderer: OutputRenderer,
        capture: InputCapture,
        channel: Channel,
    ) -> Self {
        Self {
            backend,
            settings,
            channel,
            output_shared: renderer.shared().clone(),
            input_shared: capture.shared().clone(),
            renderer: Home::new(renderer),
            capture: Home::new(capture),
            devices: Devices::default(),
            polled_at: None,
            need_output: false,
            need_input: false,
            monitor: false,
            test_until: None,
            output: Line::default(),
            input: Line::default(),
            heard_on: None,
        }
    }

    fn run(mut self, inbox: &Receiver<Command>) {
        loop {
            self.update();
            match inbox.recv_timeout(Duration::from_millis(250)) {
                Ok(Command::Stop) | Err(RecvTimeoutError::Disconnected) => break,
                Ok(command) => self.handle(command),
                Err(RecvTimeoutError::Timeout) => {}
            }
        }
        self.close(Which::Output);
        self.close(Which::Input);
    }

    fn handle(&mut self, command: Command) {
        match command {
            Command::Settings(settings) => {
                if settings.output != self.settings.output {
                    // The user chose it, so there is nothing to warn about.
                    self.heard_on = None;
                    self.output.retry_at = None;
                }
                if settings.input != self.settings.input || settings.input_allowed {
                    self.input.retry_at = None;
                }
                self.settings = settings;
            }
            Command::Need { output, input } => {
                self.need_output = output;
                self.need_input = input;
            }
            Command::Monitor(on) => self.monitor = on,
            Command::TestSound => {
                self.test_until = Some(Instant::now() + TEST_SOUND);
                self.output_shared.request_test_sound();
            }
            Command::Resume => self.output_shared.set_hold(None),
            Command::Refresh => {
                self.polled_at = None;
                self.output.retry_at = None;
                self.input.retry_at = None;
            }
            Command::Lost(which, serial, problem) => {
                let line = self.line(which);
                if line.running.as_ref().is_some_and(|r| r.serial == serial) {
                    line.problem = Some(problem);
                    self.close(which);
                    self.polled_at = None;
                }
            }
            Command::Stop => {}
        }
    }

    fn line(&mut self, which: Which) -> &mut Line {
        match which {
            Which::Output => &mut self.output,
            Which::Input => &mut self.input,
        }
    }

    fn update(&mut self) {
        if self.polled_at.is_none_or(|at| at.elapsed() >= DEVICE_POLL) {
            self.polled_at = Some(Instant::now());
            match self.backend.devices() {
                Ok(devices) => self.devices = devices,
                Err(problem) => {
                    self.devices = Devices::default();
                    self.output.problem = Some(problem.clone());
                    self.input.problem = Some(problem);
                }
            }
        }
        if self.test_until.is_some_and(|until| Instant::now() >= until) {
            self.test_until = None;
        }
        // The input first: whether a microphone is live decides what happens
        // when the output moves.
        let wants_input = (self.need_input || self.monitor) && self.settings.input_allowed;
        self.follow(Which::Input, wants_input);
        self.output_shared.set_microphone_live(self.input.running.is_some());
        self.follow(Which::Output, self.need_output || self.test_until.is_some());
        self.publish();
    }

    fn target(&self, which: Which) -> Option<(DeviceInfo, bool)> {
        let (list, choice) = match which {
            Which::Output => (&self.devices.outputs, &self.settings.output),
            Which::Input => (&self.devices.inputs, &self.settings.input),
        };
        if let Some(id) = &choice.id
            && let Some(device) = list.iter().find(|d| &d.id == id)
        {
            return Some((device.clone(), false));
        }
        let default = list.iter().find(|d| d.is_default).or(list.first())?;
        Some((default.clone(), choice.id.is_some()))
    }

    /// Opens, closes or moves one stream so that it matches what is wanted.
    fn follow(&mut self, which: Which, wanted: bool) {
        if !wanted {
            self.close(which);
            let line = self.line(which);
            line.problem = None;
            line.retry_at = None;
            return;
        }
        let target = self.target(which);
        let latency = self.settings.latency;
        let callbacks = match which {
            Which::Output => self.output_shared.callbacks(),
            Which::Input => self.input_shared.callbacks(),
        };
        let line = self.line(which);
        if let Some(running) = &mut line.running {
            if running.callbacks != callbacks {
                running.callbacks = callbacks;
                running.alive_at = Instant::now();
            }
            let same = target.as_ref().is_some_and(|(d, _)| d.id == running.device.id);
            let stalled = running.alive_at.elapsed() > STALLED;
            if same && !stalled && running.latency == latency {
                return;
            }
            self.close(which);
        }
        let Some((device, _)) = target else {
            let line = self.line(which);
            // A missing audio service explains more than a missing device.
            if !line.problem.as_ref().is_some_and(|p| p.code == ProblemCode::AudioServiceMissing) {
                line.problem = Some(AudioProblem::new(
                    ProblemCode::NoDevice,
                    match which {
                        Which::Output => "No speakers or headphones are connected.",
                        Which::Input => "No microphone or line input is connected.",
                    },
                ));
            }
            return;
        };
        if self.line(which).retry_at.is_some_and(|at| Instant::now() < at) {
            return;
        }
        match self.open(which, &device) {
            Ok(()) => {
                let line = self.line(which);
                line.problem = None;
                line.retry_at = None;
            }
            Err(problem) => {
                let line = self.line(which);
                line.problem = Some(problem);
                line.retry_at = Some(Instant::now() + RETRY);
            }
        }
    }

    fn open(&mut self, which: Which, device: &DeviceInfo) -> Result<(), AudioProblem> {
        let line = self.line(which);
        line.serial += 1;
        let serial = line.serial;
        let commands = self.channel.commands.clone();
        let failed = || -> OnFailure {
            let commands = commands.clone();
            Box::new(move |problem| {
                let _ = commands.send(Command::Lost(which, serial, problem));
            })
        };
        let latency = self.settings.latency;
        let buffer = latency.buffer_seconds();
        let stream = match which {
            Which::Output => {
                let moved = self.heard_on.as_ref().is_some_and(|id| *id != device.id);
                if moved && self.input.running.is_some() && !device.kind.is_worn() {
                    self.output_shared.set_hold(Some(Hold::DeviceChanged));
                }
                let home = &self.renderer;
                let stream = self.backend.open_output(
                    &device.id,
                    buffer,
                    &mut |format| {
                        let mut lease = home.lend(|r| r.for_device(format.sample_rate))?;
                        Some(Box::new(move |data: &mut [f32]| {
                            if let Some(renderer) = &mut lease.item {
                                renderer.render(data, format.channels);
                            }
                        }))
                    },
                    &failed,
                )?;
                self.output_shared.set_connected(true);
                self.heard_on = Some(device.id.clone());
                stream
            }
            Which::Input => {
                let home = &self.capture;
                let stream = self.backend.open_input(
                    &device.id,
                    buffer,
                    &mut |format| {
                        let mut lease = home.lend(|c| c.for_device(format.sample_rate))?;
                        Some(Box::new(move |data: &[f32]| {
                            if let Some(capture) = &mut lease.item {
                                capture.write(data, format.channels);
                            }
                        }))
                    },
                    &failed,
                )?;
                self.input_shared.set_connected(true);
                stream
            }
        };
        let callbacks = match which {
            Which::Output => self.output_shared.callbacks(),
            Which::Input => self.input_shared.callbacks(),
        };
        self.line(which).running = Some(Running {
            stream,
            device: device.clone(),
            serial,
            latency,
            callbacks,
            alive_at: Instant::now(),
        });
        Ok(())
    }

    fn close(&mut self, which: Which) {
        if self.line(which).running.take().is_some() {
            match which {
                Which::Output => self.output_shared.set_connected(false),
                Which::Input => self.input_shared.set_connected(false),
            }
        }
    }

    fn describe(&self, which: Which) -> StreamStatus {
        let line = match which {
            Which::Output => &self.output,
            Which::Input => &self.input,
        };
        let state = match (&line.running, &line.problem) {
            (Some(_), _) => StreamState::Running,
            (None, Some(_)) => StreamState::Failed,
            (None, None) => StreamState::Off,
        };
        let target = self.target(which);
        StreamStatus {
            state,
            sample_rate: line.running.as_ref().map_or(0, |r| r.stream.format.sample_rate),
            substitute: target.as_ref().is_some_and(|(_, substitute)| *substitute),
            device: line.running.as_ref().map(|r| r.device.clone()).or(target.map(|(d, _)| d)),
            problem: line.problem.clone(),
        }
    }

    fn publish(&self) {
        let output = self.describe(Which::Output);
        let input = self.describe(Which::Input);
        let worn = output.device.as_ref().is_some_and(|d| d.kind.is_worn());
        let mut status = lock(&self.channel.status);
        let next = AudioStatus {
            revision: status.revision,
            feedback_risk: input.state == StreamState::Running
                && output.state == StreamState::Running
                && !worn,
            devices: self.devices.clone(),
            output,
            input,
            hold: self.output_shared.hold(),
        };
        if *status != next {
            *status = next;
            status.revision = status.revision.wrapping_add(1);
        }
    }
}
