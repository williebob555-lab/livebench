//! Measures how fast typical audio circuits run, as a multiple of real time.
//! The fastest of several equal stretches counts, since anything else running on
//! the machine only ever makes one slower. An argument picks the circuits whose
//! name contains it.

use bench_engine::*;
use std::time::Instant;

fn guitar(n: usize) -> Vec<f32> {
    (0..n)
        .map(|i| {
            let t = i as f32 / 48e3;
            let envelope = (-(t % 0.5) * 6.0).exp();
            envelope
                * ((t * 1234.0).sin() + 0.5 * (t * 2468.0).sin() + 0.3 * (t * 3702.0).sin())
                * 0.5
        })
        .collect()
}

fn circuits() -> Vec<(&'static str, Netlist)> {
    let filter = Netlist::new()
        .with("IN", "audio_input", &[1, 0], &[])
        .with("R1", "resistor", &[1, 2], &[("resistance", 10e3)])
        .with("C1", "capacitor", &[2, 0], &[("capacitance", 10e-9)])
        .with("OUT", "audio_output", &[2, 0], &[("input_resistance", 1e6)]);
    let clipper = Netlist::new()
        .with("IN", "audio_input", &[1, 0], &[("level", 5.0)])
        .with("R1", "resistor", &[1, 2], &[("resistance", 2.2e3)])
        .with("C1", "capacitor", &[2, 0], &[("capacitance", 10e-9)])
        .with_part("D1", "diode", "1N4148", &[2, 0], &[])
        .with_part("D2", "diode", "1N4148", &[0, 2], &[])
        .with("OUT", "audio_output", &[2, 0], &[("input_resistance", 1e6)]);
    let stage = |n: Netlist, k: u32, from: Net, to: Net| {
        let b = 100 * k;
        n.with(&format!("CI{k}"), "capacitor", &[from, b + 1], &[("capacitance", 1e-6)])
            .with(&format!("RA{k}"), "resistor", &[10, b + 1], &[("resistance", 100e3)])
            .with(&format!("RB{k}"), "resistor", &[b + 1, 0], &[("resistance", 22e3)])
            .with(&format!("RC{k}"), "resistor", &[10, to], &[("resistance", 4.7e3)])
            .with(&format!("RE{k}"), "resistor", &[b + 2, 0], &[("resistance", 1e3)])
            .with(
                &format!("CE{k}"),
                "electrolytic_capacitor",
                &[b + 2, 0],
                &[("capacitance", 47e-6)],
            )
            .with_part(&format!("Q{k}"), "npn", "2N3904", &[to, b + 1, b + 2], &[])
    };
    let base = Netlist::new().with("IN", "audio_input", &[1, 0], &[("level", 0.02)]).with_part(
        "B",
        "battery",
        "9 V block",
        &[10, 0],
        &[],
    );
    let one = stage(base.clone(), 1, 1, 2).with(
        "OUT",
        "audio_output",
        &[2, 0],
        &[("input_resistance", 1e6)],
    );
    let two = stage(stage(base, 1, 1, 2), 2, 2, 3).with(
        "OUT",
        "audio_output",
        &[3, 0],
        &[("input_resistance", 1e6)],
    );
    // Tube Screamer style: op-amp with diodes in the feedback, tone and volume.
    let screamer = Netlist::new()
        .with("IN", "audio_input", &[1, 0], &[("level", 0.3)])
        .with_part("B", "battery", "9 V block", &[10, 0], &[])
        .with("RV1", "resistor", &[10, 11], &[("resistance", 10e3)])
        .with("RV2", "resistor", &[11, 0], &[("resistance", 10e3)])
        .with("CV", "electrolytic_capacitor", &[11, 0], &[("capacitance", 47e-6)])
        .with("C1", "capacitor", &[1, 2], &[("capacitance", 1e-6)])
        .with("R1", "resistor", &[2, 11], &[("resistance", 10e3)])
        .with_part("U1", "opamp", "RC4558", &[2, 3, 4, 10, 0], &[])
        .with("R2", "resistor", &[3, 5], &[("resistance", 4.7e3)])
        .with("C2", "capacitor", &[5, 0], &[("capacitance", 47e-9)])
        .with("R3", "resistor", &[3, 6], &[("resistance", 51e3)])
        .with("DRIVE", "potentiometer", &[6, 4, 7], &[("resistance", 500e3), ("position", 0.7)])
        .with("C3", "capacitor", &[3, 4], &[("capacitance", 51e-12)])
        .with_part("D1", "diode", "1N4148", &[3, 4], &[])
        .with_part("D2", "diode", "1N4148", &[4, 3], &[])
        .with("R4", "resistor", &[4, 8], &[("resistance", 1e3)])
        .with("C4", "capacitor", &[8, 0], &[("capacitance", 220e-9)])
        .with("C5", "capacitor", &[8, 9], &[("capacitance", 1e-6)])
        .with("VOL", "potentiometer", &[0, 12, 9], &[("resistance", 100e3)])
        .with("OUT", "audio_output", &[12, 0], &[("input_resistance", 1e6)]);
    let tube = Netlist::new()
        .with("IN", "audio_input", &[1, 0], &[])
        .with("B", "voltage_source", &[10, 0], &[("voltage", 300.0)])
        .with("RG", "resistor", &[1, 2], &[("resistance", 68e3)])
        .with("RL", "resistor", &[1, 0], &[("resistance", 1e6)])
        .with("RP", "resistor", &[10, 3], &[("resistance", 100e3), ("power_rating", 1.0)])
        .with("RK", "resistor", &[4, 0], &[("resistance", 1.5e3)])
        .with("CK", "electrolytic_capacitor", &[4, 0], &[("capacitance", 22e-6)])
        .with_part("T1", "triode", "12AX7", &[3, 2, 4], &[])
        .with("CC", "capacitor", &[3, 5], &[("capacitance", 22e-9), ("max_voltage", 630.0)])
        .with("VOL", "potentiometer", &[0, 6, 5], &[("resistance", 1e6)])
        .with("OUT", "audio_output", &[6, 0], &[("input_resistance", 1e6), ("full_scale", 50.0)]);
    let lm386 = Netlist::new()
        .with("IN", "audio_input", &[1, 0], &[("level", 0.2)])
        .with_part("B", "battery", "9 V block", &[10, 0], &[])
        .with("VOL", "potentiometer", &[0, 2, 1], &[])
        .with("U1", "lm386", &[3, 0, 2, 0, 4, 10, 5, 6], &[])
        .with("CB", "electrolytic_capacitor", &[5, 0], &[("capacitance", 10e-6)])
        .with("CZ", "capacitor", &[4, 7], &[("capacitance", 47e-9)])
        .with("RZ", "resistor", &[7, 0], &[("resistance", 10.0)])
        .with("CO", "electrolytic_capacitor", &[4, 8], &[("capacitance", 220e-6)])
        .with_part("LS", "speaker", "3 inch full range", &[8, 0], &[]);
    // An oscillator of one Schmitt trigger, divided down and mixed.
    let mut organ = Netlist::new()
        .with("V", "voltage_source", &[10, 0], &[("voltage", 5.0)])
        .with("IN", "audio_input", &[1, 0], &[("level", 0.0)])
        .with("R", "resistor", &[2, 3], &[("resistance", 47e3)])
        .with("C", "capacitor", &[2, 0], &[("capacitance", 10e-9)])
        .with("U1", "74HC14", &[2, 3, 0, 91, 0, 92, 0, 93, 0, 94, 0, 95, 0, 10], &[])
        .with("U2", "74HC393", &[3, 0, 4, 5, 6, 7, 0, 21, 22, 23, 24, 0, 7, 10], &[])
        .with("CF", "capacitor", &[8, 0], &[("capacitance", 10e-9)])
        .with("OUT", "audio_output", &[8, 0], &[("input_resistance", 10e3)]);
    for (k, net) in [3, 4, 5, 6, 7, 24].into_iter().enumerate() {
        organ = organ.with(&format!("M{k}"), "resistor", &[net, 8], &[("resistance", 22e3)]);
    }
    // A clock of 1 kHz, a counter and a digit.
    let mut digit = Netlist::new()
        .with("V", "voltage_source", &[10, 0], &[("voltage", 5.0)])
        .with("IN", "audio_input", &[1, 0], &[("level", 0.0)])
        .with("CLK", "logic_clock", &[2, 0], &[("frequency", 1e3)])
        .with("U1", "74HC163", &[10, 2, 0, 0, 0, 0, 10, 0, 10, 10, 14, 13, 12, 11, 15, 10], &[])
        .with("U2", "74HC138", &[11, 12, 13, 0, 0, 10, 37, 0, 36, 35, 34, 33, 32, 31, 30, 10], &[])
        .with_part(
            "D",
            "seven_segment_anode",
            "red",
            &[44, 43, 10, 42, 47, 41, 40, 10, 45, 46],
            &[],
        )
        .with("OUT", "audio_output", &[14, 0], &[("input_resistance", 10e3)]);
    for k in 0..8 {
        digit =
            digit.with(&format!("R{k}"), "resistor", &[40 + k, 30 + k], &[("resistance", 330.0)]);
    }
    // Ten chips that rest while the pedal plays.
    let mut crowded = screamer.clone().with("V5", "voltage_source", &[500, 0], &[("voltage", 5.0)]);
    for k in 0..10 {
        let (id, b) = (format!("L{k}"), 510 + 10 * k);
        let y = [b, b + 1, b + 2, b + 3];
        let nets = [500, 0, y[0], 0, 0, y[1], 0, y[2], 500, 500, y[3], y[0], y[1], 500];
        crowded = crowded.with(&id, "74HC00", &nets, &[]);
    }
    vec![
        ("RC filter", filter),
        ("diode clipper", clipper),
        ("one transistor stage", one),
        ("two transistor stages", two),
        ("overdrive pedal", screamer),
        ("12AX7 stage", tube),
        ("LM386 and speaker", lm386),
        ("logic organ", organ),
        ("clock, counter, digit", digit),
        ("pedal beside ten chips", crowded),
    ]
}

fn main() {
    const STRETCH: f64 = 0.5;
    const STRETCHES: usize = 6;
    let input = guitar(48_000 * 4);
    println!(
        "{:24} {:>8} {:>8} {:>8} {:>10} {:>8}",
        "circuit", "x2", "x4", "study", "iter/step", "us/step"
    );
    let wanted = std::env::args().nth(1).unwrap_or_default();
    for (name, n) in circuits().into_iter().filter(|(name, _)| name.contains(&wanted)) {
        let mut cells = Vec::new();
        let mut details = Vec::new();
        for config in [Config::live(48e3, 2), Config::live(48e3, 4), Config::default()] {
            let mut sim = Simulation::new(&n, Config { start: Start::Settled, ..config }).unwrap();
            sim.push_input("IN", &input).unwrap();
            let device = if n.device("OUT").is_some() { "OUT" } else { "LS" };
            sim.record_signal(Signal::Output { device: device.into() }).unwrap();
            // The input repeats every half second, so stretches are alike.
            let mut best = f64::INFINITY;
            let mut detail = (0.0, 0.0);
            let mut run = || -> Result<(), EngineError> {
                for _ in 0..STRETCHES {
                    let (i0, t0) = (sim.iterations(), Instant::now());
                    let p = sim.advance(STRETCH)?;
                    let wall = t0.elapsed().as_secs_f64();
                    if wall < best {
                        best = wall;
                        let steps = p.steps as f64;
                        detail = ((sim.iterations() - i0) as f64 / steps, wall * 1e6 / steps);
                    }
                }
                Ok(())
            };
            cells.push(match run() {
                Ok(()) => format!("{:.1}x", STRETCH / best),
                Err(e) => e.to_string(),
            });
            details.push(detail);
            if !sim.failures().is_empty() {
                println!("  {:?}", sim.failures());
            }
        }
        println!(
            "{name:24} {:>8} {:>8} {:>8} {:>10.2} {:>8.2}",
            cells[0], cells[1], cells[2], details[1].0, details[1].1
        );
    }
}
