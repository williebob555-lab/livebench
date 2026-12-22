//! Compares results with ngspice, an established simulator.
//!
//! The reference numbers were made by `tests/reference/run.sh` and are stored
//! next to it, so ngspice is not needed to run these tests.

use bench_engine::*;
use std::collections::BTreeMap;

/// Reads `name: t v` lines.
fn reference(file: &str) -> Vec<(f64, Vec<f64>)> {
    let path = format!("{}/tests/reference/{file}.txt", env!("CARGO_MANIFEST_DIR"));
    let text = std::fs::read_to_string(&path).unwrap_or_else(|e| panic!("{path}: {e}"));
    let rows: Vec<_> = text
        .lines()
        .filter_map(|l| {
            let v: Vec<f64> = l.split_whitespace().filter_map(|x| x.parse().ok()).collect();
            // wrdata repeats the abscissa before every column.
            (v.len() >= 2).then(|| (v[0], v.iter().skip(1).step_by(2).copied().collect()))
        })
        .collect();
    assert!(rows.len() > 20, "{path} is incomplete");
    rows
}

/// Largest difference over a transient, sampled where the reference is.
fn compare(file: &str, n: &Netlist, config: Config, nets: &[Net], tolerance: f64) {
    let mut sim = Simulation::new(n, config).unwrap();
    let mut worst = BTreeMap::new();
    for (t, want) in reference(file) {
        sim.advance_until(t, u64::MAX).unwrap();
        for (net, want) in nets.iter().zip(want) {
            let got = sim.voltage(*net).unwrap();
            let e = worst.entry(*net).or_insert((0.0f64, 0.0, 0.0, 0.0));
            if (got - want).abs() > e.0 {
                *e = ((got - want).abs(), t, got, want);
            }
        }
    }
    println!("{file}: {worst:?}");
    for (net, (e, t, got, want)) in worst {
        assert!(e < tolerance, "{file} net {net} at {t}: {got}, reference {want}");
    }
}

/// ngspice works at 27 °C and does not let parts warm up.
fn settled() -> Config {
    Config {
        start: Start::Settled,
        fragile: false,
        ambient: 27.0,
        heating: false,
        ..Config::default()
    }
}

/// 2N3904 common-emitter stage driven into clipping.
#[test]
fn transistor_amplifier() {
    let n = Netlist::new()
        .with("V", "voltage_source", &[1, 0], &[("voltage", 12.0), ("resistance", 1e-6)])
        .with(
            "G",
            "function_generator",
            &[2, 0],
            &[("amplitude", 0.05), ("output_resistance", 50.0)],
        )
        .with("C1", "capacitor", &[2, 3], &[("capacitance", 1e-6), ("esr", 0.0), ("leakage", 1e15)])
        .with("R1", "resistor", &[1, 3], &[("resistance", 47e3)])
        .with("R2", "resistor", &[3, 0], &[("resistance", 10e3)])
        .with("RC", "resistor", &[1, 4], &[("resistance", 4.7e3)])
        .with("RE", "resistor", &[5, 0], &[("resistance", 1e3)])
        .with(
            "CE",
            "capacitor",
            &[5, 0],
            &[("capacitance", 10e-6), ("esr", 0.0), ("leakage", 1e15)],
        )
        .with_part("Q", "npn", "2N3904", &[4, 3, 5], &[]);
    compare("transistor_amplifier", &n, settled(), &[4, 5], 6e-3);
}

/// 1N4148 rectifier with a square drive: recovery and junction charge.
#[test]
fn diode_switching() {
    let n = Netlist::new()
        .with(
            "G",
            "function_generator",
            &[1, 0],
            &[
                ("shape", 1.0),
                ("frequency", 200e3),
                ("amplitude", 5.0),
                ("rise_time", 20e-9),
                ("output_resistance", 50.0),
            ],
        )
        .with_part("D", "diode", "1N4148", &[1, 2], &[])
        .with("R", "resistor", &[2, 0], &[("resistance", 1e3)])
        .with(
            "C",
            "capacitor",
            &[2, 0],
            &[("capacitance", 20e-12), ("esr", 0.0), ("leakage", 1e15)],
        );
    let config = Config { max_step: 100e-9, ..settled() };
    compare("diode_switching", &n, config, &[2], 0.05);
}

/// Series resonance: phase and damping over many cycles.
#[test]
fn resonance() {
    let n = Netlist::new()
        .with(
            "G",
            "function_generator",
            &[1, 0],
            &[
                ("shape", 1.0),
                ("frequency", 100.0),
                ("amplitude", 1.0),
                ("rise_time", 1e-6),
                ("output_resistance", 1e-3),
            ],
        )
        .with("L", "inductor", &[1, 2], &[("inductance", 10e-3), ("resistance", 5.0)])
        .with("C", "capacitor", &[2, 0], &[("capacitance", 1e-6), ("esr", 0.0), ("leakage", 1e15)]);
    compare("resonance", &n, settled(), &[2], 4e-3);
}

/// 2N5457 source follower and common-source stage.
#[test]
fn jfet_stage() {
    let n = Netlist::new()
        .with("V", "voltage_source", &[1, 0], &[("voltage", 15.0), ("resistance", 1e-6)])
        .with(
            "G",
            "function_generator",
            &[2, 0],
            &[("amplitude", 0.4), ("output_resistance", 50.0)],
        )
        .with("RD", "resistor", &[1, 3], &[("resistance", 3.3e3)])
        .with("RS", "resistor", &[4, 0], &[("resistance", 680.0)])
        .with_part("J", "njfet", "2N5457", &[3, 2, 4], &[]);
    compare("jfet_stage", &n, settled(), &[3, 4], 2e-3);
}

/// Complementary push-pull output with a loudspeaker-like load.
#[test]
fn push_pull() {
    let n = Netlist::new()
        .with("VP", "voltage_source", &[1, 0], &[("voltage", 12.0), ("resistance", 1e-6)])
        .with("VN", "voltage_source", &[0, 2], &[("voltage", 12.0), ("resistance", 1e-6)])
        .with(
            "G",
            "function_generator",
            &[3, 0],
            &[("amplitude", 6.0), ("output_resistance", 50.0)],
        )
        .with_part("Q1", "npn", "2N2222", &[1, 3, 4], &[])
        .with_part("Q2", "pnp", "2N2907", &[2, 3, 4], &[])
        .with("RL", "resistor", &[4, 5], &[("resistance", 47.0)])
        .with("LL", "inductor", &[5, 0], &[("inductance", 0.5e-3), ("resistance", 1e-3)]);
    compare("push_pull", &n, settled(), &[4], 0.02);
}

/// Koren 12AX7 stage, against ngspice evaluating the same equations.
#[test]
fn triode_stage() {
    let n = Netlist::new()
        .with("V", "voltage_source", &[1, 0], &[("voltage", 300.0), ("resistance", 1e-6)])
        .with(
            "G",
            "function_generator",
            &[2, 0],
            &[("amplitude", 1.0), ("output_resistance", 50.0)],
        )
        .with("RP", "resistor", &[1, 3], &[("resistance", 100e3), ("power_rating", 2.0)])
        .with("RK", "resistor", &[4, 0], &[("resistance", 1.5e3)])
        .with_part("T", "triode", "12AX7", &[3, 2, 4], &[]);
    compare("triode_stage", &n, settled(), &[3, 4], 0.02);
}

/// Small-signal response of the transistor stage, in volts per volt.
#[test]
fn transistor_frequency_response() {
    let n = Netlist::new()
        .with("V", "voltage_source", &[1, 0], &[("voltage", 12.0), ("resistance", 1e-6)])
        .with("G", "function_generator", &[2, 0], &[("output_resistance", 1e3)])
        .with("C1", "capacitor", &[2, 3], &[("capacitance", 1e-6), ("esr", 0.0), ("leakage", 1e15)])
        .with("R1", "resistor", &[1, 3], &[("resistance", 47e3)])
        .with("R2", "resistor", &[3, 0], &[("resistance", 10e3)])
        .with("RC", "resistor", &[1, 4], &[("resistance", 4.7e3)])
        .with("RE", "resistor", &[5, 0], &[("resistance", 1e3)])
        .with(
            "CE",
            "capacitor",
            &[5, 0],
            &[("capacitance", 10e-6), ("esr", 0.0), ("leakage", 1e15)],
        )
        .with_part("Q", "npn", "2N3904", &[4, 3, 5], &[]);
    let sim = Simulation::new(&n, settled()).unwrap();
    let want = reference("transistor_ac");
    let f: Vec<f64> = want.iter().map(|w| w.0).collect();
    let got = sim.frequency_response("G", (4, 0), &f).unwrap();
    for (g, w) in got.iter().zip(&want) {
        let e = (g.gain / w.1[0] - 1.0).abs();
        assert!(e < 5e-3, "at {} Hz: gain {}, reference {}", w.0, g.gain, w.1[0]);
        // The curves cover several decades, with both corners inside.
    }
    assert!(got[0].gain < 0.7 * got[got.len() / 2].gain);
    assert!(got[got.len() - 1].gain < 0.5 * got[got.len() / 2].gain);
}
