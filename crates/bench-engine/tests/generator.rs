//! Modulation and bursts of the function generator.

use bench_engine::*;
use std::f64::consts::TAU;

/// A generator of 1 V peak on node 1, with almost no load.
fn generator(params: &[(&str, f64)]) -> Simulation {
    let n = Netlist::new().with("G", "function_generator", &[1, 0], params).with(
        "R",
        "resistor",
        &[1, 0],
        &[("resistance", 1e6)],
    );
    Simulation::new(&n, Config::default()).unwrap()
}

/// Largest difference from `want` at moments all over the first `until` seconds.
fn error(sim: &mut Simulation, until: f64, want: impl Fn(f64) -> f64) -> f64 {
    sim.advance(until).unwrap();
    (1..700)
        .map(|i| {
            let t = until * f64::from(i) / 700.3;
            sim.seek(t).unwrap();
            (sim.voltage(1).unwrap() - want(t)).abs()
        })
        .fold(0.0, f64::max)
}

#[test]
fn amplitude_modulation_keeps_the_highest_point() {
    let mut sim = generator(&[
        ("frequency", 2e3),
        ("modulation", 1.0),
        ("mod_frequency", 150.0),
        ("mod_depth", 0.8),
    ]);
    let want = |t: f64| (0.5 + 0.4 * (TAU * 150.0 * t).sin()) * (TAU * 2e3 * t).sin();
    let e = error(&mut sim, 20e-3, want);
    assert!(e < 2e-3, "{e}");
}

#[test]
fn frequency_modulation_follows_the_exact_phase() {
    let mut sim = generator(&[
        ("frequency", 2e3),
        ("modulation", 2.0),
        ("mod_frequency", 300.0),
        ("deviation", 500.0),
    ]);
    let want = |t: f64| {
        let swing = 500.0 / 300.0 * (1.0 - (TAU * 300.0 * t).cos());
        (TAU * 2e3 * t + swing).sin()
    };
    let e = error(&mut sim, 20e-3, want);
    assert!(e < 5e-3, "{e}");
}

#[test]
fn edges_stay_sharp_while_the_frequency_moves() {
    let params = [
        ("shape", 1.0),
        ("frequency", 5e3),
        ("modulation", 2.0),
        ("mod_shape", 3.0),
        ("mod_frequency", 200.0),
        ("deviation", 4e3),
    ];
    let mut sim = generator(&params);
    let cycles = |t: f64| {
        let p = (200.0 * t).fract();
        5e3 * t + 4e3 / 200.0 * (p * p - p)
    };
    sim.advance(20e-3).unwrap();
    for i in 1..2000 {
        let t = 20e-3 * f64::from(i) / 2000.7;
        let p = cycles(t).fract();
        // Right beside an edge the answer depends on its 20 ns.
        if [0.0, 0.5, 1.0].iter().any(|edge| (p - edge).abs() < 2e-3) {
            continue;
        }
        sim.seek(t).unwrap();
        let v = sim.voltage(1).unwrap();
        let want = if p < 0.5 { 1.0 } else { -1.0 };
        assert!((v - want).abs() < 1e-3, "{v} at {t}, phase {p}");
    }
}

#[test]
fn bursts_repeat_with_whole_cycles_and_rest_in_between() {
    let mut sim = generator(&[
        ("frequency", 1e3),
        ("offset", 0.5),
        ("burst", 1.0),
        ("burst_cycles", 3.0),
        ("burst_period", 7.3e-3),
    ]);
    let want = |t: f64| {
        let t = t.rem_euclid(7.3e-3);
        0.5 + if t < 3e-3 { (TAU * 1e3 * t).sin() } else { 0.0 }
    };
    let e = error(&mut sim, 40e-3, want);
    assert!(e < 2e-3, "{e}");
}

#[test]
fn a_burst_shorter_than_its_cycles_follows_on_directly() {
    let mut sim = generator(&[
        ("frequency", 1e3),
        ("burst", 1.0),
        ("burst_cycles", 4.0),
        ("burst_period", 1e-3),
    ]);
    let e = error(&mut sim, 20e-3, |t| (TAU * 1e3 * t).sin());
    assert!(e < 2e-3, "{e}");
}

#[test]
fn a_triggered_burst_sounds_once_and_again_after_rewinding() {
    let mut sim = generator(&[
        ("shape", 1.0),
        ("frequency", 1e3),
        ("burst", 2.0),
        ("burst_cycles", 2.0),
        // A count from before the circuit was opened is not a new trigger.
        ("burst_trigger", 5.0),
    ]);
    let high = |sim: &mut Simulation, from: f64, to: f64| {
        let count = 2000;
        (0..count)
            .filter(|i| {
                sim.seek(from + (to - from) * f64::from(*i) / f64::from(count)).unwrap();
                sim.voltage(1).unwrap() > 0.0
            })
            .count() as f64
            * (to - from)
            / f64::from(count)
    };
    sim.advance(5e-3).unwrap();
    assert_eq!(high(&mut sim, 0.1e-3, 5e-3), 0.0);
    sim.seek(5e-3).unwrap();
    sim.set_param("G", "burst_trigger", 6.0).unwrap();
    sim.advance(10e-3).unwrap();
    // Two cycles that are high for half a millisecond each.
    for _ in 0..2 {
        let time = high(&mut sim, 5e-3, 15e-3);
        assert!((time - 1e-3).abs() < 2e-5, "{time}");
    }
}
