//! Joins the circuit's sound parts to devices and files.

use crate::bench::{Recording, SAMPLE_RATE};
use bench_audio::{
    AudioSystem, ClipState, Demand, InputFrame, InputPort, MAX_SOURCES, OutputPort, Route, Side,
    SourceFrame,
};
use bench_engine::{Signal, SignalId, Simulation};
use serde::Deserialize;
use std::path::PathBuf;
use std::sync::Arc;

/// Below this speed nothing is audible, and the device's clock is too coarse for smooth motion.
const AUDIO_CLOCK_SPEED: f64 = 1.0 / 64.0;
/// Samples that the engine's inputs and outputs look ahead.
const LOOKAHEAD: f64 = 32.0;

/// What a sound part of the circuit is joined to.
#[derive(Clone, Debug, PartialEq, Deserialize)]
#[serde(tag = "kind", rename_all = "camelCase", rename_all_fields = "camelCase")]
pub enum Sound {
    /// The computer's microphone or line input.
    Input {
        #[serde(default)]
        side: Side,
    },
    File {
        path: PathBuf,
        #[serde(default)]
        side: Side,
        #[serde(default)]
        repeat: bool,
    },
    Output {
        #[serde(default)]
        side: Side,
        #[serde(default)]
        muted: bool,
    },
}

struct Input {
    device: String,
    side: Side,
    /// Without one, the part is joined to the computer's input.
    file: Option<File>,
}

struct File {
    path: PathBuf,
    repeat: bool,
    /// Simulated time at which the recording begins.
    began: f64,
    clip: ClipState,
}

struct Output {
    signal: SignalId,
}

pub(crate) struct SoundLink {
    audio: Arc<AudioSystem>,
    speaker: Option<OutputPort>,
    microphone: Option<InputPort>,
    inputs: Vec<Input>,
    outputs: Vec<Output>,
    silent_outputs: Vec<String>,
    /// How often a recording got a new beginning by itself.
    restarts: u32,
    /// The sample to play next. In reverse, the one before it.
    next: u64,
    frames: Vec<SourceFrame>,
    column: Vec<f32>,
    captured: Vec<InputFrame>,
}

impl SoundLink {
    pub fn new(audio: Arc<AudioSystem>) -> Self {
        let (speaker, microphone) = audio.take_ports().unzip();
        Self {
            audio,
            speaker,
            microphone,
            inputs: vec![],
            outputs: vec![],
            silent_outputs: vec![],
            restarts: 0,
            next: 0,
            frames: vec![],
            column: vec![],
            captured: vec![],
        }
    }

    pub fn silent_outputs(&self) -> &[String] {
        &self.silent_outputs
    }

    pub fn restarts(&self) -> u32 {
        self.restarts
    }

    pub fn recordings(&self) -> impl Iterator<Item = Recording> {
        self.inputs.iter().filter_map(|input| {
            let began = input.file.as_ref()?.began;
            Some(Recording { device: input.device.clone(), began })
        })
    }

    /// Joins the sound parts among `devices`, each an id, a model and what it is joined to.
    pub fn connect(&mut self, sim: &mut Simulation, devices: &[(String, String, Option<Sound>)]) {
        let now = sim.time();
        let mut before = std::mem::take(&mut self.inputs);
        self.outputs.clear();
        self.silent_outputs.clear();
        // Speakers that nothing plays on can stay closed.
        let mut is_audible = false;
        // A loudspeaker driver can be heard by itself, but it has no side, volume or mute. Speaker
        // outputs are where the user chose to listen, so with one of them only they are heard.
        let is_output = |sound: &Option<Sound>| matches!(sound, Some(Sound::Output { .. }));
        let has_outputs = devices.iter().any(|(_, _, sound)| is_output(sound));
        for (device, _, sound) in devices {
            if has_outputs && !is_output(sound) && sim.input_buffered(device).is_err() {
                continue;
            }
            if let Ok(signal) = sim.record_signal(Signal::Output { device: device.clone() }) {
                if self.outputs.len() == MAX_SOURCES {
                    sim.stop_recording(signal);
                    self.silent_outputs.push(device.clone());
                    continue;
                }
                let (side, muted) = match sound {
                    Some(Sound::Output { side, muted }) => (*side, *muted),
                    _ => (Side::Both, false),
                };
                is_audible |= !muted;
                let route = Route { side, muted, ..Route::default() };
                self.audio.set_route(self.outputs.len(), route);
                self.outputs.push(Output { signal });
            } else if sim.input_buffered(device).is_ok() {
                let old = before.iter().position(|i| i.device == *device);
                let old = old.and_then(|i| before.swap_remove(i).file);
                let (side, file) = match sound {
                    Some(Sound::File { path, side, repeat }) => {
                        // The same recording goes on where it was.
                        let began = old.filter(|f| f.path == *path).map_or(now, |f| f.began);
                        let clip = self.audio.clips().get(path);
                        let (path, repeat) = (path.clone(), *repeat);
                        (*side, Some(File { path, repeat, began, clip }))
                    }
                    Some(Sound::Input { side }) => (*side, None),
                    _ => (Side::Both, None),
                };
                self.inputs.push(Input { device: device.clone(), side, file });
            }
        }
        let files: Vec<PathBuf> =
            self.inputs.iter().filter_map(|i| Some(i.file.as_ref()?.path.clone())).collect();
        self.audio.clips().retain(&files);
        self.audio.set_needs(is_audible, self.uses_microphone());
    }

    pub fn disconnect(&mut self) {
        self.inputs.clear();
        self.outputs.clear();
        self.silent_outputs.clear();
        self.audio.clips().retain(&[]);
        self.audio.set_needs(false, false);
    }

    fn uses_microphone(&self) -> bool {
        self.inputs.iter().any(|i| i.file.is_none())
    }

    pub fn set_transport(&mut self, playing: bool, speed: f64) {
        if let Some(speaker) = &mut self.speaker {
            speaker.set_transport(playing, speed as f32);
        }
    }

    /// Continues from another moment, or in the other direction.
    pub fn jump_to(&mut self, time: f64) {
        self.next = (time * SAMPLE_RATE).max(0.0) as u64;
        if let Some(speaker) = &mut self.speaker {
            speaker.flush();
        }
    }

    /// Where time should be now if the speaker's clock sets the pace.
    pub fn goal(&mut self, speed: f64, backward: bool, now: f64) -> Option<f64> {
        if self.outputs.is_empty() || speed < AUDIO_CLOCK_SPEED {
            self.next = (now * SAMPLE_RATE).max(0.0) as u64;
            return None;
        }
        match self.speaker.as_mut()?.demand() {
            Demand::ClockStopped => {
                self.next = (now * SAMPLE_RATE).max(0.0) as u64;
                None
            }
            Demand::Frames(0) => Some(now),
            Demand::Frames(n) => Some(if backward {
                self.next.saturating_sub(n as u64) as f64 / SAMPLE_RATE
            } else {
                now.max(((self.next + n as u64) as f64 + LOOKAHEAD) / SAMPLE_RATE)
            }),
        }
    }

    /// Hands sound to the speaker, up to the moment that the simulation shows.
    pub fn play(&mut self, sim: &Simulation, backward: bool) {
        let Some(speaker) = &mut self.speaker else { return };
        let Demand::Frames(room) = speaker.demand() else { return };
        let reached = (sim.time() * SAMPLE_RATE).max(0.0) as u64;
        let wanted = if backward {
            self.next.saturating_sub(reached)
        } else {
            (reached + 1).saturating_sub(self.next)
        };
        let mut count = room.min(wanted as usize);
        if count == 0 {
            return;
        }
        let first = if backward { self.next - count as u64 } else { self.next };
        self.frames.clear();
        self.frames.resize(count, SourceFrame::default());
        self.column.resize(count, 0.0);
        for (slot, output) in self.outputs.iter().enumerate() {
            self.column.fill(0.0);
            let read = sim.read_samples(output.signal, SAMPLE_RATE, first, &mut self.column);
            // Near the head of history, the newest samples are still being made.
            if !backward {
                count = count.min(read.unwrap_or(count));
            }
            for (frame, &value) in self.frames.iter_mut().zip(&self.column) {
                frame[slot] = value;
            }
        }
        self.frames.truncate(count);
        if backward {
            self.frames.reverse();
        }
        let played = speaker.push(&self.frames) as u64;
        self.next = if backward { self.next - played } else { self.next + played };
    }

    /// Gives the circuit's inputs their samples up to `time`. Inside history they have them.
    pub fn feed(&mut self, sim: &mut Simulation, time: f64, speed: f64) {
        if self.inputs.is_empty() {
            return;
        }
        let head = sim.history().1;
        let until = time - head + 4.0 / SAMPLE_RATE;
        let missing = |sim: &Simulation, device: &str| {
            let buffered = sim.input_buffered(device).unwrap_or(f64::INFINITY);
            (((until - buffered) * SAMPLE_RATE).ceil().max(0.0) as usize, head + buffered)
        };
        let captured = self
            .inputs
            .iter()
            .filter(|i| i.file.is_none())
            .map(|i| missing(sim, &i.device).0)
            .max()
            .unwrap_or(0);
        self.captured.clear();
        self.captured.resize(captured, InputFrame::default());
        if captured > 0
            && let Some(microphone) = &mut self.microphone
        {
            microphone.set_live(speed == 1.0);
            microphone.pull(&mut self.captured);
        }
        for input in &mut self.inputs {
            let samples: Vec<f32> = match &mut input.file {
                None => self.captured.iter().map(|f| mix(f, input.side)).collect(),
                Some(file) => {
                    let (count, start) = missing(sim, &input.device);
                    if start < file.began {
                        // Chosen later than the moment that time went back to.
                        file.began = start;
                        self.restarts += 1;
                    }
                    file.read(&self.audio, start, count, input.side)
                }
            };
            // Every input was found to be one when it was connected.
            let _ = sim.push_input(&input.device, &samples);
        }
    }

    /// The microphone hears nothing while time stands still or runs through history.
    pub fn stop_listening(&mut self) {
        if let Some(microphone) = &mut self.microphone {
            microphone.set_live(false);
        }
    }
}

impl File {
    /// Samples from simulated time `start` on. Silent while the file is being decoded.
    fn read(&mut self, audio: &AudioSystem, start: f64, count: usize, side: Side) -> Vec<f32> {
        if matches!(self.clip, ClipState::Loading) {
            self.clip = audio.clips().get(&self.path);
        }
        let ClipState::Ready(clip) = &self.clip else { return vec![0.0; count] };
        let first = ((start - self.began) * SAMPLE_RATE).round() as i64;
        (first..).take(count).map(|i| mix(&clip.frame(i, self.repeat), side)).collect()
    }
}

fn mix(frame: &InputFrame, side: Side) -> f32 {
    match side {
        Side::Left => frame[0],
        Side::Right => frame[1],
        Side::Both => 0.5 * (frame[0] + frame[1]),
    }
}
