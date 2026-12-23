//! Drives a bench with a clock of its own.

use bench_audio::backend::*;
use bench_audio::{AudioProblem, AudioSettings, AudioSystem, DeviceInfo, DeviceKind, Devices};
use bench_engine::Value;
use bench_session::{Bench, Circuit, Direction, ScopeRequest, StepUnit, Tap};
use serde_json::{Value as Json, json};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};

type Speaker = Arc<Mutex<Option<OutputCallback>>>;

/// A computer with at most one speaker, which plays when the test says so.
struct FakeHardware {
    speaker: Option<Speaker>,
}

impl Backend for FakeHardware {
    fn devices(&mut self) -> Result<Devices, AudioProblem> {
        let speaker = DeviceInfo {
            id: "speaker".into(),
            name: "Speaker".into(),
            kind: DeviceKind::Speakers,
            is_default: true,
            channels: 2,
            sample_rate: 48_000,
        };
        let outputs = self.speaker.iter().map(|_| speaker.clone()).collect();
        Ok(Devices { outputs, inputs: vec![] })
    }

    fn open_output(
        &mut self,
        _: &str,
        _: f32,
        callback: &mut dyn FnMut(StreamFormat) -> Option<OutputCallback>,
        _: &dyn Fn() -> OnFailure,
    ) -> Result<OpenStream, AudioProblem> {
        let format = StreamFormat { sample_rate: 48_000, channels: 2 };
        *self.speaker.as_ref().unwrap().lock().unwrap() = callback(format);
        Ok(OpenStream { format, guard: Box::new(()) })
    }

    fn open_input(
        &mut self,
        _: &str,
        _: f32,
        _: &mut dyn FnMut(StreamFormat) -> Option<InputCallback>,
        _: &dyn Fn() -> OnFailure,
    ) -> Result<OpenStream, AudioProblem> {
        Err(AudioProblem::new(ProblemCode::NoDevice, "There is no input"))
    }
}

struct Rig {
    bench: Bench,
    now: Instant,
}

impl Rig {
    fn new(speaker: Option<Speaker>) -> Self {
        let hardware = move || FakeHardware { speaker };
        let audio = AudioSystem::start(48_000, AudioSettings::default(), hardware).unwrap();
        Self { bench: Bench::new(Arc::new(audio)), now: Instant::now() }
    }

    fn load(&mut self, devices: Json, keep: bool) -> Vec<Vec<String>> {
        let circuit: Circuit = serde_json::from_value(json!({ "devices": devices })).unwrap();
        self.bench.load(circuit, keep).unwrap()
    }

    /// Lets `seconds` of the test's own time pass, however long the computer takes.
    fn wait(&mut self, seconds: f64) {
        for _ in 0..(seconds * 1e3).round() as usize {
            self.now += Duration::from_millis(1);
            while self.bench.tick(self.now) == Some(Duration::ZERO) {}
        }
    }

    fn step(&mut self, direction: Direction, unit: StepUnit) {
        self.bench.step(direction, unit).unwrap();
    }

    fn pass(&mut self, seconds: f64) {
        self.step(Direction::Forward, StepUnit::Duration { seconds });
    }

    fn frame(&mut self) -> Frame {
        Frame(self.bench.frame().expect("a circuit is loaded"))
    }
}

/// Reads frames as the app does.
struct Frame(Vec<u8>);

impl Frame {
    fn f64(&self, at: usize) -> f64 {
        f64::from_le_bytes(self.0[at..at + 8].try_into().unwrap())
    }
    fn count(&self, at: usize) -> usize {
        u32::from_le_bytes(self.0[at..at + 4].try_into().unwrap()) as usize
    }
    fn float(&self, index: usize) -> f64 {
        let at = 64 + 4 * index;
        f64::from(f32::from_le_bytes(self.0[at..at + 4].try_into().unwrap()))
    }
    fn time(&self) -> f64 {
        self.f64(8)
    }
    fn history_end(&self) -> f64 {
        self.f64(24)
    }
    fn playing(&self) -> bool {
        self.0[48] & 1 != 0
    }
    fn status_revision(&self) -> u16 {
        u16::from_le_bytes(self.0[50..52].try_into().unwrap())
    }
    fn nets(&self) -> usize {
        self.count(52)
    }
    fn readings(&self) -> usize {
        self.count(56)
    }
    fn voltage(&self, net: usize) -> f64 {
        self.float(net)
    }
    fn mean(&self, net: usize) -> f64 {
        self.float(self.nets() + net)
    }
    fn rms(&self, net: usize) -> f64 {
        self.float(2 * self.nets() + net)
    }
    fn reading(&self, index: usize) -> f64 {
        self.float(3 * self.nets() + index)
    }
    fn columns(&self) -> Vec<(f64, f64)> {
        let first = 3 * self.nets() + 3 * self.readings();
        (0..self.count(60))
            .map(|c| (self.float(first + 2 * c), self.float(first + 2 * c + 1)))
            .collect()
    }
    fn screens(&self) -> &[u8] {
        let floats = 3 * self.nets() + 3 * self.readings() + 2 * self.count(60);
        &self.0[64 + 4 * floats..]
    }
}

fn device(id: &str, model: &str, nets: &[u32], params: Json) -> Json {
    json!({ "id": id, "model": model, "preset": null, "nets": nets, "params": params })
}

/// 5 V charging 1 µF through 1 kΩ: a time constant of 1 ms.
fn charging() -> Json {
    json!([
        device("V1", "voltage_source", &[1, 0], json!({ "voltage": 5 })),
        device("R1", "resistor", &[1, 2], json!({ "resistance": 1e3 })),
        device("C1", "capacitor", &[2, 0], json!({ "capacitance": 1e-6 })),
    ])
}

fn generator(shape: u32, frequency: f64, amplitude: f64) -> Json {
    let params = json!({ "shape": shape, "frequency": frequency, "amplitude": amplitude });
    json!([
        device("G1", "function_generator", &[1, 0], params),
        device("R1", "resistor", &[1, 0], json!({ "resistance": 100e3 })),
    ])
}

fn close(a: f64, b: f64, tolerance: f64) {
    assert!((a - b).abs() <= tolerance, "{a} is not {b} ± {tolerance}");
}

fn charged(time: f64) -> f64 {
    5.0 * (1.0 - (-time / 1e-3).exp())
}

#[test]
fn time_runs_both_ways_and_stops() {
    let mut rig = Rig::new(None);
    rig.load(charging(), false);
    assert_eq!(rig.frame().time(), 0.0);

    rig.bench.play(Direction::Forward, 0.01);
    rig.wait(0.2);
    let frame = rig.frame();
    assert!(frame.playing());
    close(frame.time(), 2e-3, 0.05e-3);
    close(frame.voltage(2), charged(frame.time()), 0.02);

    rig.bench.play(Direction::Backward, 0.01);
    rig.wait(0.1);
    let frame = rig.frame();
    close(frame.time(), 1e-3, 0.05e-3);
    close(frame.voltage(2), charged(frame.time()), 0.02);
    assert!(frame.history_end() > 1.9e-3);

    // The beginning of history ends the journey.
    rig.wait(0.3);
    let frame = rig.frame();
    assert_eq!(frame.time(), 0.0);
    assert!(!frame.playing());
}

#[test]
fn slow_time_is_smooth() {
    let mut rig = Rig::new(None);
    rig.load(generator(0, 1e6, 2.0), false);
    rig.bench.play(Direction::Forward, 1e-7);
    let mut last = -1.0;
    for _ in 0..30 {
        rig.wait(0.016);
        let time = rig.frame().time();
        assert!(time > last);
        last = time;
    }
    close(last, 48e-9, 3e-9);
}

#[test]
fn steps_by_solver_duration_and_event() {
    let mut rig = Rig::new(None);
    rig.load(generator(1, 1e3, 2.0), false);
    let (forward, backward) = (Direction::Forward, Direction::Backward);

    rig.step(forward, StepUnit::Solver);
    let first = rig.frame().time();
    assert!(first > 0.0 && first < 1e-5);
    rig.pass(1e-3);
    close(rig.frame().time(), first + 1e-3, 1e-9);
    rig.step(backward, StepUnit::Duration { seconds: 1e-3 });
    close(rig.frame().time(), first, 1e-9);

    // The square wave jumps every half period.
    rig.step(forward, StepUnit::Event);
    let one = rig.frame().time();
    rig.step(forward, StepUnit::Event);
    let two = rig.frame().time();
    assert!(one < two);
    rig.step(backward, StepUnit::Event);
    close(rig.frame().time(), one, 1e-9);
}

#[test]
fn steps_from_mark_to_mark() {
    let mut rig = Rig::new(None);
    rig.load(charging(), false);
    rig.pass(0.7e-3);
    let mark = StepUnit::Mark { spacing: 0.5e-3 };
    for (direction, expected) in [
        (Direction::Forward, 1.0e-3),
        (Direction::Forward, 1.5e-3),
        (Direction::Backward, 1.0e-3),
        (Direction::Backward, 0.5e-3),
        (Direction::Backward, 0.0),
        (Direction::Backward, 0.0),
        (Direction::Forward, 0.5e-3),
    ] {
        rig.step(direction, mark);
        close(rig.frame().time(), expected, 1e-12);
    }
    rig.step(Direction::Forward, StepUnit::Mark { spacing: 0.0 });
    close(rig.frame().time(), 0.5e-3, 1e-12);
}

#[test]
fn averages_cover_the_time_between_frames() {
    let mut rig = Rig::new(None);
    rig.load(generator(0, 1e3, 2.0), false);
    rig.bench.play(Direction::Forward, 1.0);
    rig.wait(0.1);
    rig.frame();
    rig.wait(0.1);
    let frame = rig.frame();
    close(frame.mean(1), 0.0, 0.1);
    close(frame.rms(1), 2f64.sqrt(), 0.05);
    // Standing still, the mean is the value itself.
    rig.bench.pause();
    rig.frame();
    let frame = rig.frame();
    assert_eq!(frame.mean(1), frame.voltage(1));
}

#[test]
fn readings_are_named_and_in_order() {
    let mut rig = Rig::new(None);
    let names = rig.load(charging(), false);
    assert_eq!(names[1][..5], ["current.0", "current.1", "power", "temperature", "heat"]);
    assert_eq!(rig.frame().readings(), names.iter().map(Vec::len).sum::<usize>());
    // At the start the capacitor is empty, so the resistor carries 5 mA.
    rig.step(Direction::Forward, StepUnit::Solver);
    let frame = rig.frame();
    let resistor = names[0].len();
    close(frame.reading(resistor), 5e-3, 0.1e-3);
    close(frame.reading(resistor + 2), 25e-3, 1e-3);
}

#[test]
fn an_edit_keeps_time_and_charge_and_the_past_stays_old() {
    let mut rig = Rig::new(None);
    rig.load(charging(), false);
    rig.pass(5e-3);

    // Numbered differently, and with a load that halves the voltage.
    rig.load(
        json!([
            device("R2", "resistor", &[1, 0], json!({ "resistance": 1e3 })),
            device("C1", "capacitor", &[1, 0], json!({ "capacitance": 1e-6 })),
            device("R1", "resistor", &[2, 1], json!({ "resistance": 1e3 })),
            device("V1", "voltage_source", &[2, 0], json!({ "voltage": 5 })),
        ]),
        true,
    );
    let frame = rig.frame();
    close(frame.time(), 5e-3, 1e-5);
    close(frame.voltage(1), charged(5e-3), 0.05);
    close(frame.voltage(2), 5.0, 1e-3);
    rig.pass(5e-3);
    close(rig.frame().voltage(1), 2.5, 0.01);

    // Before the edit the nets are still found, and the new part has no readings.
    rig.bench.seek(1e-3).unwrap();
    let frame = rig.frame();
    close(frame.voltage(1), charged(1e-3), 0.02);
    close(frame.voltage(2), 5.0, 1e-3);
    assert!(frame.reading(0).is_nan());

    // A change made there uses the circuit that is on the bench now, load included.
    rig.bench.set_param("V1", "voltage", Value::Number(10.0)).unwrap();
    // A knob glides to its new value.
    rig.pass(40e-3);
    let frame = rig.frame();
    close(frame.voltage(1), 5.0, 0.01);
    close(frame.history_end(), 41e-3, 1e-4);
}

#[test]
fn a_probe_on_a_paused_circuit_shows_the_past() {
    let mut rig = Rig::new(None);
    rig.load(charging(), false);
    rig.pass(2e-3);
    let tap: Tap = serde_json::from_value(json!({
        "id": "a",
        "source": { "kind": "voltage", "positive": 2, "negative": 0 },
        "window": 2e-3,
        "columns": 10,
    }))
    .unwrap();
    rig.bench.set_taps(vec![tap]);
    let columns = rig.frame().columns();
    assert_eq!(columns.len(), 10);
    for (i, (low, high)) in columns.into_iter().enumerate() {
        close(low, charged(0.2e-3 * i as f64), 0.05);
        close(high, charged(0.2e-3 * (i + 1) as f64), 0.05);
    }
}

#[test]
fn scopes_follow_the_bench() {
    let mut rig = Rig::new(None);
    rig.load(generator(0, 1e3, 2.0), false);
    let request = || -> ScopeRequest {
        serde_json::from_value(json!({
            "inputs": [{ "kind": "voltage", "positive": 1, "negative": 0 }, null],
            "channels": [{ "on": true, "gain": 1.0 }, { "on": true, "gain": 1.0 }],
            "math": null,
            "spectrum": null,
            "settings": {
                "timePerDiv": 1e-4, "divisions": 10, "triggerPosition": 0.5, "triggerChannel": 0,
                "trigger": { "type": "edge", "slope": "rising", "level": 0.0 },
                "hysteresis": 0.01, "holdoff": 0.0, "mode": { "mode": "auto" }, "stoppedAt": null,
                "sweeps": 2, "columns": 100,
            },
        }))
        .unwrap()
    };
    rig.bench.set_scopes(vec![request(), request()]);
    rig.bench.play(Direction::Forward, 1.0);
    rig.wait(0.1);
    let frame = rig.frame();
    let screens = frame.screens();
    let length = u32::from_le_bytes(screens[..4].try_into().unwrap()) as usize;
    assert_eq!(screens.len(), 2 * length);
}

#[test]
fn a_part_that_fails_is_reported_and_can_be_replaced() {
    let mut rig = Rig::new(None);
    rig.load(
        json!([
            device("V1", "voltage_source", &[1, 0], json!({ "voltage": 100 })),
            device("R1", "resistor", &[1, 0], json!({ "resistance": 10 })),
        ]),
        false,
    );
    let before = rig.frame().status_revision();
    for _ in 0..400 {
        rig.pass(5e-3);
        if !rig.bench.status().failures.is_empty() {
            break;
        }
    }
    let failures = rig.bench.status().failures;
    assert_eq!(failures[0].failure.device, "R1");
    assert_ne!(rig.frame().status_revision(), before);
    rig.bench.repair("R1").unwrap();
    assert!(rig.bench.status().failures.is_empty());
}

#[test]
fn the_speaker_sets_the_pace_and_plays_the_circuit() {
    let speaker = Speaker::default();
    let mut rig = Rig::new(Some(speaker.clone()));
    let mut circuit = generator(0, 1e3, 0.5);
    let mut output = device("OUT", "audio_output", &[1, 0], json!({}));
    output["sound"] = json!({ "kind": "output", "side": "left" });
    circuit.as_array_mut().unwrap().push(output);
    rig.load(circuit, false);
    let opened = Instant::now();
    while speaker.lock().unwrap().is_none() {
        assert!(opened.elapsed() < Duration::from_secs(5), "the speaker was never opened");
        std::thread::sleep(Duration::from_millis(5));
    }

    let mut heard = Vec::new();
    let mut run = |rig: &mut Rig, blocks: usize| {
        for _ in 0..blocks {
            let mut block = [0.0f32; 960];
            speaker.lock().unwrap().as_mut().unwrap()(&mut block);
            heard.extend_from_slice(&block);
            while rig.bench.tick(Instant::now()) == Some(Duration::ZERO) {}
        }
    };
    rig.bench.play(Direction::Forward, 1.0);
    run(&mut rig, 50);
    let time = rig.frame().time();
    close(time, 0.5, 0.1);
    rig.bench.play(Direction::Backward, 1.0);
    run(&mut rig, 20);
    close(rig.frame().time(), time - 0.2, 0.08);

    let peak = |blocks: std::ops::Range<usize>, side: usize| {
        let samples = heard[blocks.start * 960..blocks.end * 960].iter();
        samples.skip(side).step_by(2).fold(0.0f32, |a, b| a.max(b.abs()))
    };
    assert!(peak(30..50, 0) > 1e-3, "nothing was heard going forward");
    assert!(peak(60..70, 0) > 1e-3, "nothing was heard going backward");
    assert_eq!(peak(30..70, 1), 0.0);
}

/// Plays a circuit for `seconds`, and gives the peak of each source and of each side.
fn listen(circuit: Json, seconds: f64) -> ([f32; 2], [f32; 2]) {
    let speaker = Speaker::default();
    let hardware = {
        let speaker = Some(speaker.clone());
        move || FakeHardware { speaker }
    };
    let audio = Arc::new(AudioSystem::start(48_000, AudioSettings::default(), hardware).unwrap());
    let mut rig = Rig { bench: Bench::new(audio.clone()), now: Instant::now() };
    rig.load(circuit, false);
    let opened = Instant::now();
    while speaker.lock().unwrap().is_none() {
        assert!(opened.elapsed() < Duration::from_secs(5), "the speaker was never opened");
        std::thread::sleep(Duration::from_millis(5));
    }
    rig.bench.play(Direction::Forward, 1.0);
    let mut sides = [0.0f32; 2];
    for _ in 0..(seconds * 100.0) as usize {
        let mut block = [0.0f32; 960];
        speaker.lock().unwrap().as_mut().unwrap()(&mut block);
        for frame in block.chunks(2) {
            sides = [0, 1].map(|side| sides[side].max(frame[side].abs()));
        }
        while rig.bench.tick(Instant::now()) == Some(Duration::ZERO) {}
    }
    let sources = audio.take_levels().output.source_peak;
    ([sources[0], sources[1]], sides)
}

/// One that a loudspeaker driver does not weigh down.
fn strong_generator() -> Json {
    let mut circuit = generator(0, 1e3, 3.2);
    circuit[0]["params"]["output_resistance"] = json!(0.05);
    circuit
}

fn listening_point(id: &str, side: &str, muted: bool) -> Json {
    let mut output = device(id, "audio_output", &[1, 0], json!({ "full_scale": 4.0 }));
    output["sound"] = json!({ "kind": "output", "side": side, "muted": muted });
    output
}

#[test]
fn a_speaker_output_is_heard_and_measured_alone_beside_a_driver() {
    let mut circuit = strong_generator();
    let devices = circuit.as_array_mut().unwrap();
    // The driver comes first, so it would take the place of the output.
    devices.push(device("LS", "speaker", &[1, 0], json!({})));
    devices.push(listening_point("LEFT", "left", false));
    let (sources, sides) = listen(circuit, 0.5);
    close(f64::from(sources[0]) * 4.0, 3.2, 0.1);
    assert_eq!(sources[1], 0.0);
    assert!(sides[0] > 1e-3, "nothing was heard on the left");
    assert_eq!(sides[1], 0.0, "the driver was heard on the right");
}

#[test]
fn a_driver_is_heard_by_itself_but_not_past_a_muted_output() {
    let circuit = |more: Option<Json>| {
        let mut circuit = strong_generator();
        let devices = circuit.as_array_mut().unwrap();
        devices.push(device("LS", "speaker", &[1, 0], json!({})));
        devices.extend(more);
        circuit
    };
    let (_, sides) = listen(circuit(None), 0.5);
    assert!(sides[0] > 1e-3 && sides[1] > 1e-3, "the driver was not heard");
    // One that is not muted keeps the speakers open.
    let mut muted = circuit(Some(listening_point("OFF", "both", true)));
    let mut silent = listening_point("SILENT", "both", false);
    silent["nets"] = json!([0, 0]);
    muted.as_array_mut().unwrap().push(silent);
    assert_eq!(listen(muted, 0.5).1, [0.0, 0.0]);
}

#[test]
fn a_recording_begins_when_it_is_chosen() {
    let circuit = |path: &str, resistance: f64| {
        let mut player = device("FILE", "audio_input", &[1, 0], json!({}));
        player["sound"] = json!({ "kind": "file", "path": path, "side": "both", "repeat": true });
        let load = device("R1", "resistor", &[1, 0], json!({ "resistance": resistance }));
        json!([player, load])
    };
    let mut rig = Rig::new(None);
    let began = |rig: &Rig| rig.bench.status().recordings[0].began;
    rig.load(circuit("a.wav", 1e3), false);
    close(began(&rig), 0.0, 1e-9);
    rig.pass(0.02);
    rig.load(circuit("b.wav", 1e3), true);
    close(began(&rig), 0.02, 1e-3);

    // Changing something else leaves the recording alone.
    rig.pass(0.01);
    rig.load(circuit("b.wav", 2e3), true);
    close(began(&rig), 0.02, 1e-3);

    // A change before its beginning makes a new present, in which it begins at once.
    rig.bench.seek(0.01).unwrap();
    rig.load(circuit("b.wav", 3e3), true);
    let revision = rig.frame().status_revision();
    rig.pass(0.01);
    close(began(&rig), 0.01, 1e-3);
    assert_ne!(rig.frame().status_revision(), revision);
}

#[test]
fn real_parts_stray_and_stay_through_edits_and_rewinding() {
    let divider = |upper: f64| {
        json!([
            device("V1", "voltage_source", &[1, 0], json!({ "voltage": 10 })),
            device("R1", "resistor", &[1, 2], json!({ "resistance": upper })),
            device("R2", "resistor", &[2, 0], json!({ "resistance": 1e3 })),
        ])
    };
    let mut rig = Rig::new(None);
    rig.load(divider(1e3), false);
    let short = StepUnit::Duration { seconds: 1e-3 };
    let middle = |rig: &mut Rig| {
        rig.step(Direction::Forward, short);
        rig.frame().voltage(2)
    };
    close(middle(&mut rig), 5.0, 1e-3);
    assert!(rig.bench.real_params("R1").is_empty());
    rig.bench.set_spread(Some(1)).unwrap();
    let first = middle(&mut rig);
    assert!((first - 5.0).abs() > 1e-3 && (first - 5.0).abs() < 0.5, "{first}");
    let [upper, lower] = ["R1", "R2"].map(|r| rig.bench.real_params(r)["resistance"]);
    close(first, 10.0 * lower / (upper + lower), 1e-3);
    assert!(rig.bench.real_params("R9").is_empty());
    rig.bench.set_spread(Some(2)).unwrap();
    assert!((middle(&mut rig) - first).abs() > 1e-3);

    // An edit in the past, where the parts were exact, still uses the parts chosen last.
    rig.bench.set_spread(Some(1)).unwrap();
    rig.bench.seek(0.5e-3).unwrap();
    rig.load(divider(1.001e3), true);
    close(middle(&mut rig), first, 0.01);

    // So does a new circuit.
    rig.load(divider(1e3), false);
    close(middle(&mut rig), first, 1e-3);
}
/// A resistor and an LED at an alternating voltage, with another branch beside it.
fn blinking(frequency: f64, other: f64) -> Json {
    let params = json!({ "amplitude": 9, "frequency": frequency });
    json!([
        device("G", "function_generator", &[1, 0], params),
        device("R1", "resistor", &[1, 2], json!({ "resistance": 680 })),
        device("D", "led", &[2, 0], json!({})),
        device("R2", "resistor", &[1, 3], json!({ "resistance": other })),
        device("C", "capacitor", &[3, 0], json!({ "capacitance": 1e-7 })),
    ])
}

#[test]
fn steady_signals_read_steadily_while_other_parts_change() {
    #[derive(Clone, Copy, Debug, PartialEq)]
    enum Edit {
        Nothing,
        Value,
        Circuit,
    }
    for frequency in [50.0, 60.0, 1000.0] {
        for edit in [Edit::Nothing, Edit::Value, Edit::Circuit] {
            let mut rig = Rig::new(None);
            let names = rig.load(blinking(frequency, 1e4), false);
            let before: usize = names[..2].iter().map(Vec::len).sum();
            let brightness = before + names[2].iter().position(|n| n == "brightness").unwrap();
            rig.bench.play(Direction::Forward, 1.0);
            rig.wait(0.15);
            let (mut least, mut most) = (f64::INFINITY, 0.0f64);
            for k in 1..40 {
                rig.wait(0.007);
                let other = 1e4 + f64::from(k);
                match edit {
                    Edit::Nothing => {}
                    Edit::Value => {
                        rig.bench.set_param("R2", "resistance", Value::Number(other)).unwrap();
                    }
                    Edit::Circuit => drop(rig.load(blinking(frequency, other), true)),
                }
                rig.wait(0.009);
                let frame = rig.frame();
                let mean = frame.reading(frame.readings() + brightness);
                (least, most) = (least.min(mean), most.max(mean));
            }
            println!("{frequency} Hz, {edit:?}: {least:.4} to {most:.4}");
            assert!(least > 0.1 && most / least < 1.02);
        }
    }
}

/// An LED at 12 V, with too little or enough in front of it.
fn lamp(ohms: f64) -> Json {
    json!([
        device("V1", "voltage_source", &[1, 0], json!({ "voltage": 12 })),
        device("R1", "resistor", &[1, 2], json!({ "resistance": ohms, "power_rating": 50 })),
        device("D1", "led", &[2, 0], json!({})),
    ])
}

fn burn(rig: &mut Rig) {
    for _ in 0..400 {
        rig.pass(5e-3);
        if !rig.bench.status().failures.is_empty() {
            return;
        }
    }
    panic!("the LED survived");
}

#[test]
fn time_runs_on_from_the_past_with_the_repaired_circuit() {
    for steps in [false, true] {
        for by_value in [false, true] {
            let mut rig = Rig::new(None);
            rig.load(lamp(2.0), false);
            rig.pass(1e-3);
            burn(&mut rig);
            let broke = rig.bench.status().failures[0].failure.time;
            rig.bench.repair("D1").unwrap();
            if by_value {
                rig.bench.set_param("R1", "resistance", Value::Number(1e3)).unwrap();
            } else {
                rig.load(lamp(1e3), true);
            }
            rig.pass(5e-3);
            rig.bench.seek(broke / 2.0).unwrap();
            if steps {
                let seconds = 2.0 * broke;
                rig.step(Direction::Forward, StepUnit::Duration { seconds });
            } else {
                rig.pass(2.0 * broke);
            }
            assert!(rig.frame().time() > 1.5 * broke);
            assert!(rig.bench.status().failures.is_empty());
            // 12 V less the LED's 1.9 V, over 1 kΩ.
            close(rig.frame().voltage(2), 1.9, 0.15);
        }
    }
}

#[test]
fn an_unchanged_circuit_replays_what_happened() {
    let mut rig = Rig::new(None);
    rig.load(lamp(2.0), false);
    burn(&mut rig);
    let broke = rig.bench.status().failures[0].failure.time;
    let end = rig.frame().history_end();
    rig.bench.seek(broke / 2.0).unwrap();
    assert!(rig.bench.status().failures.is_empty());
    rig.pass(0.6 * broke);
    let failure = &rig.bench.status().failures[0].failure;
    assert_eq!(failure.time, broke);
    assert!(rig.frame().history_end() >= end);
}

#[test]
fn a_burnt_led_names_its_rated_current() {
    let mut rig = Rig::new(None);
    rig.load(lamp(2.0), false);
    burn(&mut rig);
    let why = &rig.bench.status().failures[0].explanation.why;
    assert!(why.contains("rated for 20.0 mA"), "{why}");
}
