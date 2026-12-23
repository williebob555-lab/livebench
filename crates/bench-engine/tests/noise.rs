//! The hiss of real parts, measured from the running circuit and compared with
//! theory and with ngspice's noise analysis.

use bench_engine::*;
use std::f64::consts::TAU;

const RATE: f64 = 48_000.0;
const BOLTZMANN: f64 = 1.380_649e-23;

fn quiet_room() -> Config {
    Config { start: Start::Settled, ambient: 27.0, heating: false, ..Config::default() }
}

/// What a net does over `seconds`, after a moment to settle, without its mean.
fn listen(n: &Netlist, config: Config, net: Net, seconds: f64) -> Vec<f64> {
    let mut sim = Simulation::new(n, config).unwrap();
    let id = sim.record_signal(Signal::Voltage { plus: net, minus: 0 }).unwrap();
    // Recordings hold single precision, so the steady voltage has to be small.
    sim.advance(seconds + 0.02).unwrap();
    let mut x = vec![0.0; (seconds * RATE) as usize];
    let got = sim.read_samples(id, RATE, (0.01 * RATE) as u64, &mut x).unwrap();
    assert_eq!(got, x.len());
    let mean = x.iter().map(|&v| f64::from(v)).sum::<f64>() / x.len() as f64;
    x.iter().map(|&v| f64::from(v) - mean).collect()
}

/// Volts per root hertz around `f`, averaged over many short stretches.
fn density(x: &[f64], f: f64, width: usize) -> f64 {
    let bin = RATE / width as f64;
    let first = (f / bin).round() as usize;
    let (mut sum, mut count) = (0.0, 0);
    let window: Vec<f64> =
        (0..width).map(|i| 1.0 - (TAU * i as f64 / width as f64).cos()).collect();
    let weight: f64 = window.iter().map(|w| w * w).sum();
    for part in x.chunks_exact(width) {
        for k in [first - 2, first, first + 2] {
            let (mut c, mut s) = (0.0, 0.0);
            for (i, (v, w)) in part.iter().zip(&window).enumerate() {
                let p = TAU * ((k * i) % width) as f64 / width as f64;
                c += v * w * p.cos();
                s += v * w * p.sin();
            }
            sum += 2.0 * (c * c + s * s) / (weight * RATE);
            count += 1;
        }
    }
    (sum / f64::from(count)).sqrt()
}

fn close(what: &str, got: f64, want: f64, slack: f64) {
    println!("{what}: {got:.4e}, expected {want:.4e}");
    assert!((got / want - 1.0).abs() < slack, "{what} is {got:e}, not {want:e}");
}

#[test]
fn a_resistor_makes_its_thermal_noise() {
    // Two in parallel make as much as one of half the value.
    let n = Netlist::new().with("R1", "resistor", &[1, 0], &[("resistance", 200e3)]).with(
        "R2",
        "resistor",
        &[1, 0],
        &[("resistance", 200e3)],
    );
    let want = (4.0 * BOLTZMANN * 300.15 * 100e3).sqrt();
    for max_step in [5e-6, 1.0 / 96e3, 0.7e-6] {
        let seconds = if max_step < 1e-6 { 0.8 } else { 3.0 };
        let x = listen(&n, Config { max_step, ..quiet_room() }, 1, seconds);
        close("100 kΩ", density(&x, 5e3, 480), want, 0.06);
    }
}

#[test]
fn a_capacitor_holds_k_t_over_c() {
    let n = Netlist::new().with("R", "resistor", &[1, 0], &[("resistance", 100e3)]).with(
        "C",
        "capacitor",
        &[1, 0],
        &[("capacitance", 1e-9), ("esr", 0.0), ("leakage", 1e15)],
    );
    let x = listen(&n, quiet_room(), 1, 3.0);
    let rms = (x.iter().map(|v| v * v).sum::<f64>() / x.len() as f64).sqrt();
    close("1 nF", rms, (BOLTZMANN * 300.15 / 1e-9).sqrt(), 0.06);
}

#[test]
fn an_op_amp_amplifies_its_input_noise() {
    let amp = |corner: f64| {
        Netlist::new()
            .with("VP", "voltage_source", &[10, 0], &[("voltage", 15.0)])
            .with("VN", "voltage_source", &[0, 11], &[("voltage", 15.0)])
            .with_part(
                "U",
                "opamp",
                "TL072",
                &[0, 1, 2, 10, 11],
                &[("noise_corner", corner), ("bias_current", 0.0)],
            )
            .with("RF", "resistor", &[2, 1], &[("resistance", 9.9e3)])
            .with("RG", "resistor", &[1, 0], &[("resistance", 100.0)])
    };
    let resistors = 4.0 * BOLTZMANN * 300.15 * 99.0;
    let input = |f: f64, corner: f64| (18e-9f64.powi(2) * (1.0 + corner / f) + resistors).sqrt();
    let x = listen(&amp(0.0), quiet_room(), 2, 3.0);
    // Gain 100 with 3 MHz of gain-bandwidth: 30 kHz of bandwidth.
    let gain = |f: f64| 100.0 / (1.0 + (f / 30e3).powi(2)).sqrt();
    close("flat at 4 kHz", density(&x, 4e3, 480), gain(4e3) * input(4e3, 0.0), 0.06);
    let x = listen(&amp(2e3), quiet_room(), 2, 8.0);
    for (f, width) in [(20.0, 12_000), (100.0, 4_800), (1e3, 960), (5e3, 480)] {
        let want = gain(f) * input(f, 2e3);
        close(&format!("1/f at {f} Hz"), density(&x, f, width), want, 0.15);
    }
}

/// Values from `noise v(4) VG` and `noise v(24) VH` in ngspice, at 2 and 10 kHz.
#[test]
fn transistors_agree_with_ngspice() {
    let bjt = Netlist::new()
        .with("V", "voltage_source", &[1, 0], &[("voltage", 12.0), ("resistance", 1e-6)])
        .with("C1", "capacitor", &[0, 3], &[("capacitance", 1e-6), ("esr", 0.0), ("leakage", 1e15)])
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
        .with_part("Q", "npn", "2N3904", &[4, 3, 5], &[("noise_corner", 0.0)]);
    let jfet = Netlist::new()
        .with("V", "voltage_source", &[1, 0], &[("voltage", 15.0), ("resistance", 1e-6)])
        .with("RG", "resistor", &[2, 0], &[("resistance", 1e6)])
        .with("RD", "resistor", &[1, 4], &[("resistance", 3.3e3)])
        .with("RS", "resistor", &[3, 0], &[("resistance", 680.0)])
        .with_part("J", "njfet", "2N5457", &[4, 2, 3], &[("noise_corner", 0.0)]);
    for (name, n, at_2k, at_10k) in
        [("2N3904", bjt, 1.246_704e-7, 1.276_395e-7), ("2N5457", jfet, 3.765_032e-7, 3.649_741e-7)]
    {
        // Lift the output off its steady voltage before recording it.
        let n = n.with("CO", "capacitor", &[4, 9], &[("capacitance", 1e-6)]).with(
            "RO",
            "resistor",
            &[9, 0],
            &[("resistance", 1e9)],
        );
        let x = listen(&n, quiet_room(), 9, 3.0);
        close(name, density(&x, 2e3, 480), at_2k, 0.06);
        close(name, density(&x, 10e3, 480), at_10k, 0.06);
    }
}

#[test]
fn noise_can_be_switched_off_and_back_on_and_replays() {
    let n = Netlist::new().with("R", "resistor", &[1, 0], &[("resistance", 1e6)]);
    let mut sim = Simulation::new(&n, Config::default()).unwrap();
    sim.advance(1e-3).unwrap();
    assert!(sim.voltage(1).unwrap() != 0.0);
    sim.set_noise(false).unwrap();
    sim.advance(1e-3).unwrap();
    assert_eq!(sim.voltage(1).unwrap(), 0.0);
    sim.set_noise(true).unwrap();
    sim.advance(1e-3).unwrap();
    sim.set_max_step(0.3e-6).unwrap();
    sim.advance(1e-3).unwrap();
    let end = (sim.time(), sim.raw_state().clone());
    sim.rewind(3.5e-3).unwrap();
    sim.advance_until(end.0, u64::MAX).unwrap();
    assert!(sim.raw_state().identical(&end.1));
    // The current through the lone resistor is zero: its noise current flows
    // back through its own resistance.
    assert!(sim.current("R", 0).unwrap().abs() < 1e-15);
}
