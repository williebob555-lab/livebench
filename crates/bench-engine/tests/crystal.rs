//! Quartz crystals: how exactly they swing, how they start, and what stops them.

use bench_engine::*;
use std::f64::consts::TAU;

const CM: f64 = 18e-15;
const C0: f64 = 5e-12;

/// Frequency from the times at which a net rises through `level`, each found between two steps.
fn frequency(sim: &mut Simulation, net: Net, level: f64, time: f64) -> f64 {
    let end = sim.time() + time;
    let (mut before, mut crossings) = ((sim.time(), sim.voltage(net).unwrap()), Vec::new());
    while sim.time() < end {
        sim.step_forward().unwrap();
        let now = (sim.time(), sim.voltage(net).unwrap());
        if before.1 < level && now.1 >= level {
            let part = (level - before.1) / (now.1 - before.1);
            crossings.push(before.0 + part * (now.0 - before.0));
        }
        before = now;
    }
    assert!(crossings.len() > 10, "it does not swing: {} crossings", crossings.len());
    (crossings.len() - 1) as f64 / (crossings[crossings.len() - 1] - crossings[0])
}

/// The usual clock circuit, with a transistor for the amplifier.
fn transistor_oscillator(preset: &str, pull_up: f64, c: f64) -> Netlist {
    Netlist::new()
        .with("V", "battery", &[1, 0], &[("voltage", 5.0)])
        .with("RC", "resistor", &[1, 2], &[("resistance", pull_up)])
        .with("RB", "resistor", &[2, 3], &[("resistance", 1e6)])
        .with_part("Q", "npn", "2N3904", &[2, 3, 0], &[])
        .with_part("X", "crystal", preset, &[2, 3], &[])
        .with("C1", "capacitor", &[2, 0], &[("capacitance", c)])
        .with("C2", "capacitor", &[3, 0], &[("capacitance", c)])
}

#[test]
fn it_resonates_where_its_data_say() {
    let net = Netlist::new()
        .with("G", "function_generator", &[1, 0], &[("amplitude", 1.0)])
        .with("R1", "resistor", &[1, 2], &[("resistance", 50.0)])
        .with_part("X", "crystal", "10 MHz", &[2, 3], &[])
        .with("R2", "resistor", &[3, 0], &[("resistance", 50.0)]);
    let sim = Simulation::new(&net, Config::default()).unwrap();
    let series = 10e6 / (1.0 + CM / (C0 + 20e-12)).sqrt();
    let parallel = series * (1.0 + CM / C0).sqrt();
    let r = sim.frequency_response("G", (3, 0), &[series, parallel, 9e6]).unwrap();
    // At series resonance only its losses remain: 50 / (50 + 50 + 50 + 50), with those of the generator.
    assert!((r[0].gain - 0.25).abs() < 0.01, "{r:?}");
    assert!(r[1].gain < 1e-3 && r[2].gain < 0.05, "{r:?}");
}

#[test]
fn it_rings_as_long_as_its_losses_allow() {
    // Struck once by a step, it dies away on its own.
    let net = Netlist::new()
        .with(
            "G",
            "function_generator",
            &[1, 0],
            &[("shape", 1.0), ("frequency", 10.0), ("amplitude", 1.0), ("offset", 5.0)],
        )
        .with("R1", "resistor", &[1, 2], &[("resistance", 50.0)])
        .with_part("X", "crystal", "10 MHz", &[2, 0], &[]);
    let mut sim = Simulation::new(&net, Config::default()).unwrap();
    sim.advance(10e-6).unwrap();
    let first = sim.state("X", "swing").unwrap();
    let time = 100e-6;
    sim.advance(time).unwrap();
    let rate = (first / sim.state("X", "swing").unwrap()).ln() / time;
    let l = 1.0 / ((TAU * 10e6).powi(2) * CM);
    // 50 Ω each in the generator, the resistor and the quartz.
    let expected = 150.0 / (2.0 * l);
    assert!((rate / expected - 1.0).abs() < 0.02, "{rate} per s, not {expected}");
}

#[test]
fn oscillators_start_by_themselves_at_the_printed_frequency() {
    let net = transistor_oscillator("10 MHz", 2.2e3, 40e-12);
    let mut sim = Simulation::new(&net, Config::default()).unwrap();
    sim.advance(2e-3).unwrap();
    let level = middle(&mut sim, 2, 4e-7);
    let measured = frequency(&mut sim, 2, level, 20e-6);
    assert!((measured / 10e6 - 1.0).abs() < 300e-6, "{measured}");
}

#[test]
fn it_replays_exactly() {
    let net = transistor_oscillator("10 MHz", 1e3, 40e-12);
    let mut sim = Simulation::new(&net, Config::default()).unwrap();
    sim.advance(0.4e-3).unwrap();
    let at = sim.time();
    let there = (sim.voltage(2).unwrap(), sim.state("X", "swing").unwrap());
    sim.advance(0.2e-3).unwrap();
    sim.seek(0.1e-3).unwrap();
    sim.seek(at).unwrap();
    assert_eq!(there, (sim.voltage(2).unwrap(), sim.state("X", "swing").unwrap()));
}

#[test]
fn a_crystal_without_a_supply_shows_nothing() {
    let net = Netlist::new()
        .with_part("X", "crystal", "16 MHz", &[1, 2], &[])
        .with("R1", "resistor", &[1, 0], &[("resistance", 1e6)])
        .with("R2", "resistor", &[2, 0], &[("resistance", 1e6)]);
    let config = Config { noise: false, ..Config::default() };
    let mut sim = Simulation::new(&net, config).unwrap();
    sim.advance(0.1).unwrap();
    assert!(sim.voltage(1).unwrap().abs() < 1e-9);
}

/// What the app uses while time runs.
fn live() -> Config {
    Config::live(48_000.0, 4)
}

/// The clock circuit with a gate, as it is built with a logic chip.
fn gate_oscillator(preset: &str, series: f64, feedback: f64, c: f64) -> Netlist {
    let mut nets: Vec<Net> = (50..64).collect();
    // 1a, 1y, ground, supply; the other inputs are tied low.
    for (pin, net) in [(0, 2), (1, 3), (6, 0), (13, 1), (2, 0), (4, 0), (8, 0), (10, 0), (12, 0)] {
        nets[pin] = net;
    }
    Netlist::new()
        .with("V", "battery", &[1, 0], &[("voltage", 5.0)])
        .with("U", "74HC04", &nets, &[])
        .with("RF", "resistor", &[3, 2], &[("resistance", feedback)])
        .with("RS", "resistor", &[3, 4], &[("resistance", series.max(1e-3))])
        .with_part("X", "crystal", preset, &[4, 2], &[])
        .with("C1", "capacitor", &[4, 0], &[("capacitance", c)])
        .with("C2", "capacitor", &[2, 0], &[("capacitance", c)])
}

#[test]
fn a_gate_keeps_it_swinging() {
    for (preset, f, series, feedback, c, wait) in [
        ("32.768 kHz", 32768.0, 330e3, 10e6, 22e-12, 1.0),
        ("8 MHz", 8e6, 0.0, 1e6, 22e-12, 5e-3),
        ("16 MHz", 16e6, 470.0, 1e6, 22e-12, 2e-3),
    ] {
        let net = gate_oscillator(preset, series, feedback, c);
        let mut sim = Simulation::new(&net, live()).unwrap();
        sim.advance(wait).unwrap();
        let measured = frequency(&mut sim, 3, 2.5, 200.0 / f);
        assert!((measured / f - 1.0).abs() < 300e-6, "{preset}: {measured}");
    }
}

/// Middle between the highest and lowest voltage on a net.
fn middle(sim: &mut Simulation, net: Net, time: f64) -> f64 {
    let end = sim.time() + time;
    let (mut low, mut high) = (f64::INFINITY, f64::NEG_INFINITY);
    while sim.time() < end {
        sim.step_forward().unwrap();
        let v = sim.voltage(net).unwrap();
        (low, high) = (low.min(v), high.max(v));
    }
    0.5 * (low + high)
}

#[test]
fn a_gate_starts_a_slow_one_without_a_resistor() {
    // It takes some 15 ms to reach its full swing, so this only watches it grow.
    let net = gate_oscillator("4 MHz", 0.0, 1e6, 22e-12);
    let mut sim = Simulation::new(&net, live()).unwrap();
    sim.advance(1e-3).unwrap();
    let early = sim.state("X", "swing").unwrap();
    sim.advance(3e-3).unwrap();
    let late = sim.state("X", "swing").unwrap();
    assert!(late > 5.0 * early, "{early} A, then {late} A");
}
