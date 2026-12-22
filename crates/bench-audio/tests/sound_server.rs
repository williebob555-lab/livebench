//! The real backend against a real sound server, with virtual devices. Run it
//! with `scripts/test-sound-server.sh`, which starts a private PulseAudio.

#![cfg(target_os = "linux")]

use bench_audio::*;
use std::f32::consts::TAU;
use std::process::Command;
use std::time::{Duration, Instant};

fn wait(system: &AudioSystem, what: &str, condition: impl Fn(&AudioStatus) -> bool) -> AudioStatus {
    let start = Instant::now();
    loop {
        let status = system.status();
        if condition(&status) {
            return status;
        }
        assert!(start.elapsed() < Duration::from_secs(10), "never {what}: {status:#?}");
        std::thread::sleep(Duration::from_millis(20));
    }
}

fn device(status: &StreamStatus) -> &str {
    match (&status.state, &status.device) {
        (StreamState::Running, Some(device)) => &device.name,
        _ => "",
    }
}

#[test]
#[ignore = "needs scripts/test-sound-server.sh"]
fn plays_records_and_follows_devices() {
    let settings =
        AudioSettings { input_allowed: true, volume_db: -6.0, ..AudioSettings::default() };
    let system = AudioSystem::start(48_000, settings, Hardware::new).unwrap();
    let (mut output, mut input) = system.take_ports().unwrap();
    system.set_needs(true, true);

    let (stop, stopped) = std::sync::mpsc::channel::<()>();
    let simulation = std::thread::spawn(move || {
        output.set_transport(true, 1.0);
        let mut time = 0u64;
        let mut frames = Vec::new();
        while stopped.try_recv() == Err(std::sync::mpsc::TryRecvError::Empty) {
            if let Demand::Frames(count) = output.demand() {
                let mut heard = vec![[0.0; 2]; count];
                input.pull(&mut heard);
                frames.clear();
                frames.extend((0..count).map(|_| {
                    time += 1;
                    let mut frame = [0.0; MAX_SOURCES];
                    frame[0] = 0.1 * (TAU * 440.0 * (time % 48_000) as f32 / 48_000.0).sin();
                    frame
                }));
                output.push(&frames);
            }
            std::thread::sleep(Duration::from_millis(1));
        }
        time
    });

    let status = wait(&system, "running", |s| {
        s.input.state == StreamState::Running && device(&s.output).contains("Room")
    });
    println!("{status:#?}");
    assert!(status.devices.inputs.iter().all(|d| !d.id.contains("monitor")));

    // The virtual microphone hears the virtual room.
    std::thread::sleep(Duration::from_millis(1500));
    let before = system.take_levels();
    let started = Instant::now();
    std::thread::sleep(Duration::from_secs(8));
    let levels = system.take_levels();
    println!("{levels:#?}");
    let expected = 0.1 * 10f32.powf(-6.0 / 20.0);
    assert!((levels.output.peak[0] - expected).abs() < 0.003);
    assert!((levels.input.peak[0] - expected).abs() < 0.005);
    assert_eq!(levels.underruns, before.underruns);
    assert_eq!(levels.interruptions, before.interruptions);
    assert!(started.elapsed() < Duration::from_secs(9));
    assert_eq!(levels.hold, None, "a generator is not feedback");

    // Unplugging the default output moves the sound, but with an open
    // microphone it waits for the user.
    let unload = Command::new("pactl")
        .args(["unload-module", &std::env::var("ROOM_MODULE").unwrap()])
        .status()
        .unwrap();
    assert!(unload.success());
    let status = wait(&system, "moved", |s| device(&s.output).contains("Second"));
    assert!(status.output.device.is_some());
    system.resume();
    let resumed = Instant::now();
    while (system.take_levels().output.peak[0] - expected).abs() > 0.003 {
        assert!(
            resumed.elapsed() < Duration::from_secs(8),
            "the new device stays silent: {:#?} {:#?}",
            system.status(),
            system.take_levels()
        );
        std::thread::sleep(Duration::from_millis(200));
    }

    drop(stop);
    assert!(simulation.join().unwrap() > 48_000 * 8);
}
