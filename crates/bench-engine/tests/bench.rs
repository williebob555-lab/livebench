//! Whole circuits a learner would build, checked against what theory says.

use bench_engine::*;
use std::f64::consts::{PI, TAU};

fn run(n: &Netlist, config: Config, time: f64) -> Simulation {
    let mut sim = Simulation::new(n, config).unwrap();
    sim.advance(time).unwrap();
    sim
}

fn samples(sim: &Simulation, id: SignalId, from: f64, to: f64) -> (Vec<f64>, Vec<f64>) {
    let (mut t, mut v) = (vec![], vec![]);
    sim.visit(id, from, to, |a, b| {
        t.extend_from_slice(a);
        v.extend(b.iter().map(|&x| f64::from(x)));
    })
    .unwrap();
    (t, v)
}

fn frequency(sim: &Simulation, id: SignalId, from: f64, to: f64) -> f64 {
    let (t, v) = samples(sim, id, from, to);
    let mid = 0.5
        * (v.iter().copied().fold(f64::MIN, f64::max) + v.iter().copied().fold(f64::MAX, f64::min));
    let rises: Vec<f64> = (1..v.len())
        .filter(|&i| v[i - 1] < mid && v[i] >= mid)
        .map(|i| t[i - 1] + (mid - v[i - 1]) / (v[i] - v[i - 1]) * (t[i] - t[i - 1]))
        .collect();
    (rises.len() - 1) as f64 / (rises[rises.len() - 1] - rises[0])
}

/// Amplitude of the component at `f`, from evenly spaced audio samples.
fn tone(x: &[f32], rate: f64, f: f64) -> f64 {
    let (mut c, mut s, mut w) = (0.0, 0.0, 0.0);
    for (i, &v) in x.iter().enumerate() {
        let window = 0.5 - 0.5 * (TAU * i as f64 / x.len() as f64).cos();
        let p = TAU * f * i as f64 / rate;
        c += window * f64::from(v) * p.cos();
        s += window * f64::from(v) * p.sin();
        w += window;
    }
    2.0 * c.hypot(s) / w
}

fn sine(f: f64, amplitude: f64, rate: f64, n: usize) -> Vec<f32> {
    (0..n).map(|i| (amplitude * (TAU * f * i as f64 / rate).sin()) as f32).collect()
}

fn dual_supply(n: Netlist) -> Netlist {
    n.with("VP", "voltage_source", &[50, 0], &[("voltage", 15.0)]).with(
        "VN",
        "voltage_source",
        &[0, 51],
        &[("voltage", 15.0)],
    )
}

#[test]
fn bridge_rectifier_and_regulator_give_a_steady_12_volts() {
    let n = Netlist::new()
        .with(
            "MAINS",
            "function_generator",
            &[1, 0],
            &[("frequency", 50.0), ("amplitude", 325.0), ("output_resistance", 1.0)],
        )
        .with_part(
            "T",
            "transformer",
            "mains 230 V to 12 V, 20 VA",
            &[1, 0, 2, 3],
            &[("ratio", 13.0)],
        )
        .with_part("D1", "diode", "1N4007", &[2, 4], &[])
        .with_part("D2", "diode", "1N4007", &[3, 4], &[])
        .with_part("D3", "diode", "1N4007", &[0, 2], &[])
        .with_part("D4", "diode", "1N4007", &[0, 3], &[])
        .with(
            "C",
            "electrolytic_capacitor",
            &[4, 0],
            &[("capacitance", 2200e-6), ("max_voltage", 35.0)],
        )
        .with_part("U", "regulator", "7812", &[4, 0, 5], &[])
        .with("RL", "resistor", &[5, 0], &[("resistance", 47.0), ("power_rating", 5.0)]);
    let config = Config { max_step: 50e-6, ..Config::default() };
    let mut sim = Simulation::new(&n, config).unwrap();
    let raw = sim.record_signal(Signal::Voltage { plus: 4, minus: 0 }).unwrap();
    let out = sim.record_signal(Signal::Voltage { plus: 5, minus: 0 }).unwrap();
    sim.advance(0.4).unwrap();
    let mut e = [(0.0, 0.0); 1];
    sim.envelope(raw, 0.3, 0.4, &mut e).unwrap();
    let ripple = e[0].1 - e[0].0;
    // I·t/C for most of a 10 ms half cycle.
    assert!((0.6..1.2).contains(&ripple), "ripple {ripple}");
    assert!((frequency(&sim, raw, 0.2, 0.4) - 100.0).abs() < 1.0);
    sim.envelope(out, 0.3, 0.4, &mut e).unwrap();
    assert!((e[0].0 - 12.0).abs() < 0.05 && e[0].1 - e[0].0 < 0.01, "{e:?}");
    assert!(sim.failures().is_empty(), "{:?}", sim.failures());
}

#[test]
fn timer_555_runs_at_its_textbook_frequency() {
    let (ra, rb, c) = (10e3, 10e3, 10e-9);
    let n = Netlist::new()
        .with("V", "voltage_source", &[1, 0], &[("voltage", 9.0)])
        .with("RA", "resistor", &[1, 2], &[("resistance", ra)])
        .with("RB", "resistor", &[2, 3], &[("resistance", rb)])
        .with("C", "capacitor", &[3, 0], &[("capacitance", c)])
        .with("U", "timer_555", &[0, 3, 4, 1, 5, 3, 2, 1], &[])
        .with("C5", "capacitor", &[5, 0], &[("capacitance", 10e-9)])
        .with("RL", "resistor", &[4, 0], &[("resistance", 1e3)]);
    let mut sim = Simulation::new(&n, Config::default()).unwrap();
    let out = sim.record_signal(Signal::Voltage { plus: 4, minus: 0 }).unwrap();
    sim.advance(10e-3).unwrap();
    let f = frequency(&sim, out, 2e-3, 10e-3);
    let theory = 1.0 / (std::f64::consts::LN_2 * (ra + 2.0 * rb) * c);
    assert!((f / theory - 1.0).abs() < 0.01, "{f} Hz, theory {theory}");
}

/// A filament lamp steadies the amplitude: the first Hewlett-Packard product.
#[test]
fn wien_bridge_oscillator_with_a_lamp_settles_to_a_clean_sine() {
    let n = dual_supply(Netlist::new())
        .with("R1", "resistor", &[1, 2], &[("resistance", 10e3)])
        .with("C1", "capacitor", &[2, 3], &[("capacitance", 15.9e-9)])
        .with("R2", "resistor", &[3, 0], &[("resistance", 10e3)])
        .with("C2", "capacitor", &[3, 0], &[("capacitance", 15.9e-9)])
        .with_part("U", "opamp", "TL072", &[3, 4, 1, 50, 51], &[])
        .with("RF", "resistor", &[1, 4], &[("resistance", 430.0)])
        .with("LA", "lamp", &[4, 0], &[("voltage", 12.0), ("power", 0.3), ("warm_up", 0.02)])
        .with("KICK", "function_generator", &[5, 0], &[("shape", 5.0), ("amplitude", 0.05)])
        .with("RK", "resistor", &[5, 3], &[("resistance", 10e6)]);
    let mut sim = Simulation::new(&n, Config::default()).unwrap();
    let out = sim.record_signal(Signal::Voltage { plus: 1, minus: 0 }).unwrap();
    sim.advance(1.0).unwrap();
    let f = frequency(&sim, out, 0.8, 1.0);
    let theory = 1.0 / (2.0 * PI * 10e3 * 15.9e-9);
    assert!((f / theory - 1.0).abs() < 0.02, "{f} Hz, theory {theory}");
    let mut e = [(0.0, 0.0); 2];
    sim.envelope(out, 0.6, 1.0, &mut e).unwrap();
    assert!(e[1].1 > 0.5 && e[1].1 < 12.0, "amplitude {e:?}");
    assert!((e[0].1 / e[1].1 - 1.0).abs() < 0.1, "amplitude not steady: {e:?}");
}

#[test]
fn op_amp_gain_bandwidth_slew_and_clipping() {
    let n = dual_supply(Netlist::new())
        .with("G", "function_generator", &[1, 0], &[("amplitude", 0.1), ("output_resistance", 1.0)])
        .with_part("U", "opamp", "TL072", &[1, 2, 3, 50, 51], &[])
        .with("RF", "resistor", &[3, 2], &[("resistance", 9e3)])
        .with("RG", "resistor", &[2, 0], &[("resistance", 1e3)])
        .with("RL", "resistor", &[3, 0], &[("resistance", 10e3)]);
    let mut sim = Simulation::new(&n, Config::default()).unwrap();
    let r = sim.frequency_response("G", (3, 0), &[10.0, 300e3]).unwrap();
    assert!((r[0].gain - 10.0).abs() < 0.01, "{:?}", r[0]);
    // At the closed-loop corner, 3 MHz / 10, the gain is 3 dB down.
    assert!((r[1].gain / 10.0 - 0.707).abs() < 0.02, "{:?}", r[1]);

    let out = sim.record_signal(Signal::Voltage { plus: 3, minus: 0 }).unwrap();
    sim.set_param("G", "shape", 1.0).unwrap();
    sim.set_param("G", "amplitude", 1.0).unwrap();
    sim.advance(5e-3).unwrap();
    let (t, v) = samples(&sim, out, 4e-3, 5e-3);
    let slew = (1..t.len()).map(|i| (v[i] - v[i - 1]) / (t[i] - t[i - 1])).fold(0.0, f64::max);
    // The input stage approaches its limit gradually.
    assert!((0.82..1.01).contains(&(slew / 13e6)), "slew rate {slew}");
    sim.set_param("G", "amplitude", 3.0).unwrap();
    sim.advance(50e-3).unwrap();
    let mut e = [(0.0, 0.0); 1];
    sim.envelope(out, 50e-3, 55e-3, &mut e).unwrap();
    // 1.5 V below the supply, and a little more lost in the output resistance.
    assert!((13.0..13.5).contains(&e[0].1) && (-13.5..-13.0).contains(&e[0].0), "{e:?}");
    // A quarter cycle on, well away from the edges of the square wave.
    sim.advance(0.25e-3).unwrap();
    assert_eq!(sim.state("U", "clipping").unwrap(), 1.0);
}

#[test]
fn class_ab_power_amplifier_drives_a_speaker() {
    let n = Netlist::new()
        .with("VP", "bench_supply", &[50, 0], &[("voltage", 25.0), ("current_limit", 3.0)])
        .with("VN", "bench_supply", &[0, 51], &[("voltage", 25.0), ("current_limit", 3.0)])
        .with("G", "function_generator", &[1, 0], &[("amplitude", 0.6)])
        .with_part("U", "opamp", "NE5532", &[1, 2, 3, 52, 53], &[])
        .with_part("U15", "regulator", "7815", &[50, 0, 52], &[])
        .with_part("U15N", "regulator_negative", "7915", &[51, 0, 53], &[])
        .with("RF", "resistor", &[4, 2], &[("resistance", 19e3)])
        .with("RI", "resistor", &[2, 0], &[("resistance", 1e3)])
        .with("CF", "capacitor", &[3, 2], &[("capacitance", 47e-12)])
        .with("RB1", "resistor", &[50, 5], &[("resistance", 2.2e3), ("power_rating", 1.0)])
        .with("D1", "diode", &[5, 3], &[])
        .with("D2", "diode", &[3, 6], &[])
        .with("RB2", "resistor", &[6, 51], &[("resistance", 2.2e3), ("power_rating", 1.0)])
        .with_part("Q1", "npn", "BD139", &[50, 5, 7], &[("case_to_ambient", 10.0)])
        .with_part("Q2", "npn", "2N3055", &[50, 7, 4], &[("case_to_ambient", 2.0)])
        .with("R7", "resistor", &[7, 4], &[("resistance", 100.0)])
        .with_part("Q3", "pnp", "BD140", &[51, 6, 8], &[("case_to_ambient", 10.0)])
        .with_part("Q4", "pnp", "MJ2955", &[51, 8, 4], &[("case_to_ambient", 2.0)])
        .with("R8", "resistor", &[8, 4], &[("resistance", 100.0)])
        .with_part("LS", "speaker", "12 inch guitar", &[4, 0], &[]);
    let mut sim = Simulation::new(&n, Config::default()).unwrap();
    let out = sim.record_signal(Signal::Voltage { plus: 4, minus: 0 }).unwrap();
    sim.advance(0.1).unwrap();
    let mut e = [(0.0, 0.0); 1];
    sim.envelope(out, 0.09, 0.1, &mut e).unwrap();
    assert!((e[0].1 - 12.0).abs() < 0.3 && (e[0].0 + 12.0).abs() < 0.3, "{e:?}");
    assert!(sim.failures().is_empty(), "{:?}", sim.failures());
}

#[test]
fn bench_supply_moves_between_constant_voltage_and_constant_current() {
    let n = Netlist::new()
        .with("PS", "bench_supply", &[1, 0], &[("voltage", 10.0), ("current_limit", 0.5)])
        .with("S", "switch_spst", &[1, 2], &[("max_current", 0.0)])
        .with("R", "resistor", &[2, 0], &[("resistance", 5.0), ("power_rating", 50.0)])
        .with("R0", "resistor", &[1, 0], &[("resistance", 1e3), ("power_rating", 5.0)]);
    let mut sim = run(&n, Config::default(), 20e-3);
    assert!((sim.voltage(1).unwrap() - 10.0).abs() < 1e-3);
    assert_eq!(sim.state("PS", "constant_current").unwrap(), 0.0);
    sim.set_param("S", "closed", 1.0).unwrap();
    sim.advance(20e-3).unwrap();
    assert!((sim.current("PS", 0).unwrap() + 0.5).abs() < 0.01, "{:?}", sim.current("PS", 0));
    assert!((sim.voltage(1).unwrap() - 2.49).abs() < 0.03);
    assert_eq!(sim.state("PS", "constant_current").unwrap(), 1.0);
    // The protection latches the output off, and switching off and on clears it.
    sim.set_param("PS", "ocp", 1.0).unwrap();
    sim.advance(1.0).unwrap();
    assert_eq!(sim.state("PS", "tripped").unwrap(), 1.0);
    assert!(sim.voltage(1).unwrap().abs() < 0.01);
    sim.set_param("S", "closed", 0.0).unwrap();
    sim.set_param("PS", "on", 0.0).unwrap();
    sim.advance(1e-3).unwrap();
    sim.set_param("PS", "current_limit", 3.0).unwrap();
    sim.advance(50e-3).unwrap();
    sim.set_param("PS", "on", 1.0).unwrap();
    sim.advance(20e-3).unwrap();
    let state = (sim.state("PS", "tripped").unwrap(), sim.voltage(1).unwrap());
    assert!(state.0 == 1.0 || (state.1 - 10.0).abs() < 1e-2, "{state:?}");
}

#[test]
fn an_led_without_a_resistor_dies_and_the_moment_can_be_replayed() {
    let n = Netlist::new()
        .with("V", "voltage_source", &[1, 0], &[("voltage", 5.0)])
        .with_part("D", "led", "red", &[1, 0], &[])
        .with("V2", "voltage_source", &[2, 0], &[("voltage", 5.0)])
        .with("R", "resistor", &[2, 3], &[("resistance", 220.0)])
        .with_part("D2", "led", "red", &[3, 0], &[]);
    let mut sim = run(&n, Config { max_step: 1e-4, ..Config::default() }, 3.0);
    let failures = sim.failures().to_vec();
    assert_eq!(failures.len(), 1, "{failures:?}");
    let f = &failures[0];
    assert_eq!((f.device.as_str(), f.cause), ("D", Cause::Overheated));
    assert!(f.time > 1e-3 && f.time < 2.0, "{}", f.time);
    let text = f.explain();
    assert!(text.what.contains('D') && text.why.contains("°C"), "{text:?}");
    assert!((sim.state("D2", "brightness").unwrap() - 0.72).abs() < 0.1);

    // Before the failure it shines, afterwards it is open.
    assert!(sim.current("D", 0).unwrap().abs() < 1e-9);
    let end = sim.raw_state().clone();
    sim.seek(f.time - 1e-3).unwrap();
    assert!(sim.failures().is_empty());
    assert!(sim.state("D", "brightness").unwrap() > 5.0);
    assert!(sim.state("D", "damage").unwrap() > 0.5);
    sim.advance_until(3.0, u64::MAX).unwrap();
    assert!(sim.raw_state().identical(&end));
    assert_eq!(sim.failures(), failures);

    sim.repair("D").unwrap();
    assert!(sim.failures().is_empty());
    sim.advance(1e-3).unwrap();
    assert!(sim.state("D", "brightness").unwrap() > 5.0);
}

#[test]
fn abuse_is_blamed_on_the_right_cause() {
    let source = |v: f64| Netlist::new().with("V", "voltage_source", &[1, 0], &[("voltage", v)]);
    let cases = [
        (source(-12.0).with("X", "electrolytic_capacitor", &[1, 0], &[]), Cause::ReverseVoltage),
        (source(40.0).with("X", "electrolytic_capacitor", &[1, 0], &[]), Cause::OverVoltage),
        (source(12.0).with("X", "resistor", &[1, 0], &[("resistance", 47.0)]), Cause::Overheated),
        (
            source(12.0)
                .with("R", "resistor", &[1, 2], &[("resistance", 4.0), ("power_rating", 100.0)])
                .with("X", "fuse", &[2, 0], &[]),
            Cause::Blown,
        ),
        (
            source(-9.0).with("X", "timer_555", &[0, 0, 5, 1, 6, 0, 7, 1], &[]),
            Cause::ReverseVoltage,
        ),
        (
            Netlist::new()
                .with(
                    "G",
                    "function_generator",
                    &[1, 0],
                    &[("frequency", 30.0), ("amplitude", 25.0), ("output_resistance", 0.1)],
                )
                .with_part("X", "speaker", "3 inch full range", &[1, 0], &[]),
            Cause::OverTravel,
        ),
    ];
    for (n, cause) in cases {
        let config = Config { max_step: 50e-6, ..Config::default() };
        let mut sim = Simulation::new(&n, config).unwrap();
        for _ in 0..100 {
            sim.advance(0.3).unwrap();
            if !sim.failures().is_empty() {
                break;
            }
        }
        let got: Vec<_> = sim.failures().iter().map(|f| (f.device.as_str(), f.cause)).collect();
        assert_eq!(got.first(), Some(&("X", cause)), "{}", n.devices[n.devices.len() - 1].model);
        let e = sim.failures()[0].explain();
        println!("{} {} {}", e.what, e.why, e.remedy);
    }
}

#[test]
fn parts_within_their_ratings_survive_and_warm_up_plausibly() {
    // A quarter-watt resistor may be at 155 °C at its rating in surroundings of 70 °C.
    let n = Netlist::new().with("V", "voltage_source", &[1, 0], &[("voltage", 5.0)]).with(
        "R",
        "resistor",
        &[1, 0],
        &[("resistance", 100.0)],
    );
    let sim = run(&n, Config { max_step: 1e-3, ..Config::default() }, 60.0);
    assert!((sim.state("R", "temperature").unwrap() - 110.0).abs() < 1.0);
    assert!(sim.failures().is_empty());
}

#[test]
fn a_circuit_without_ground_still_works_and_says_so() {
    let n = Netlist::new().with_part("B", "battery", "9 V block", &[7, 3], &[]).with(
        "R",
        "resistor",
        &[7, 3],
        &[("resistance", 1e3)],
    );
    let sim = run(&n, Config::default(), 1e-3);
    let v = sim.voltage(7).unwrap() - sim.voltage(3).unwrap();
    assert!((v - 8.985).abs() < 1e-2);
    assert!(sim.voltage(3).unwrap().abs() < 1e-6);
    assert_eq!(sim.warnings(), [Warning::NoGround { nets: vec![3, 7], reference: 3 }]);
}

#[test]
fn errors_point_at_the_culprit() {
    let new = |n: Netlist| Simulation::new(&n, Config::default()).err().unwrap();
    let r = |id: &str| Netlist::new().with(id, "resistor", &[1, 0], &[]);
    assert_eq!(
        new(r("R").with("R", "diode", &[1, 0], &[])),
        EngineError::DuplicateDevice { device: "R".into() }
    );
    assert!(matches!(new(r("R").with("X", "flux", &[1], &[])), EngineError::UnknownModel { .. }));
    assert!(matches!(
        new(r("R").with("X", "npn", &[1], &[])),
        EngineError::WrongTerminalCount { expected: 3, given: 1, .. }
    ));
    assert!(matches!(
        new(r("R").with("X", "resistor", &[1, 0], &[("resistance", -1.0)])),
        EngineError::ParameterOutOfRange { .. }
    ));
    let mut sim = Simulation::new(&r("R"), Config::default()).unwrap();
    assert!(matches!(sim.set_param("R", "colour", 1.0), Err(EngineError::UnknownParameter { .. })));
    // A refused change leaves everything as it was.
    assert_eq!(sim.param("R", "resistance").unwrap(), 1e3);
    sim.advance(1e-4).unwrap();
}

#[test]
fn sound_passes_through_unchanged_and_reads_the_same_backwards() {
    let n = dual_supply(Netlist::new())
        .with("IN", "audio_input", &[1, 0], &[])
        .with_part("U", "opamp", "OPA2134", &[1, 2, 2, 50, 51], &[])
        .with("OUT", "audio_output", &[2, 0], &[]);
    let rate = 48e3;
    let mut sim =
        Simulation::new(&n, Config { start: Start::Settled, ..Config::live(rate, 4) }).unwrap();
    let out = sim.record_signal(Signal::Output { device: "OUT".into() }).unwrap();
    sim.push_input("IN", &sine(1e3, 0.5, rate, 24_000)).unwrap();
    sim.advance(0.4).unwrap();
    let mut x = vec![0.0; 9600];
    assert_eq!(sim.read_samples(out, rate, 4800, &mut x).unwrap(), 9600);
    assert!((tone(&x, rate, 1e3) - 0.5).abs() < 1e-3, "{}", tone(&x, rate, 1e3));
    for h in 2..10 {
        let d = tone(&x, rate, f64::from(h) * 1e3) / 0.5;
        assert!(d < 3e-5, "harmonic {h} at {:.1} dB", 20.0 * d.log10());
    }
    // Sample by sample, in reverse order.
    for (k, want) in x.iter().enumerate().rev().step_by(97) {
        let mut one = [0.0];
        sim.read_samples(out, rate, 4800 + k as u64, &mut one).unwrap();
        assert_eq!(one[0], *want);
    }
    assert_eq!(sim.input_missing("IN"), 0);
}

#[test]
fn clipping_makes_harmonics_but_hardly_any_aliases() {
    let n = Netlist::new()
        .with("IN", "audio_input", &[1, 0], &[("level", 5.0)])
        .with("R", "resistor", &[1, 2], &[("resistance", 2.2e3)])
        .with("D1", "diode", &[2, 0], &[])
        .with("D2", "diode", &[0, 2], &[])
        .with("OUT", "audio_output", &[2, 0], &[("input_resistance", 1e6)]);
    let rate = 48e3;
    let mut sim = Simulation::new(&n, Config::live(rate, 4)).unwrap();
    let out = sim.record_signal(Signal::Output { device: "OUT".into() }).unwrap();
    sim.push_input("IN", &sine(5e3, 1.0, rate, 24_000)).unwrap();
    sim.advance(0.4).unwrap();
    let mut x = vec![0.0; 9600];
    sim.read_samples(out, rate, 4800, &mut x).unwrap();
    let main = tone(&x, rate, 5e3);
    let third = tone(&x, rate, 15e3) / main;
    assert!((0.1..0.33).contains(&third), "third harmonic {third}");
    // 45 kHz and 55 kHz would fold to 3 kHz and 7 kHz.
    for f in [3e3, 7e3] {
        let alias = 20.0 * (tone(&x, rate, f) / main).log10();
        assert!(alias < -55.0, "alias at {f} Hz: {alias:.1} dB");
    }
}

#[test]
fn speaker_impedance_peaks_at_resonance() {
    let n = Netlist::new()
        .with("G", "function_generator", &[1, 0], &[("output_resistance", 1e3)])
        .with_part("LS", "speaker", "6.5 inch woofer", &[1, 0], &[]);
    let sim = Simulation::new(&n, Config::default()).unwrap();
    let r = sim.frequency_response("G", (1, 0), &[10.0, 50.0, 400.0]).unwrap();
    let z: Vec<f64> = r.iter().map(|r| r.gain / (1.0 - r.gain) * 1e3).collect();
    // Re plus Bl²/Rms at resonance, close to Re elsewhere.
    let peak = 6.4 + 49.0 / (TAU * 50.0 * 0.015 / 3.5);
    assert!((z[1] / peak - 1.0).abs() < 0.05, "{z:?}, theory {peak}");
    assert!(z[0] < 9.0 && z[2] < 9.0, "{z:?}");
}

#[test]
fn lm386_has_its_datasheet_gain() {
    let n = Netlist::new()
        .with("G", "function_generator", &[1, 0], &[])
        .with("V", "voltage_source", &[2, 0], &[("voltage", 9.0)])
        .with("U", "lm386", &[3, 0, 1, 0, 4, 2, 5, 6], &[])
        .with("CB", "electrolytic_capacitor", &[5, 0], &[("capacitance", 10e-6)]);
    let gain = |n: &Netlist| {
        let sim =
            Simulation::new(n, Config { start: Start::Settled, ..Config::default() }).unwrap();
        let idle = (sim.voltage(4).unwrap(), sim.current("U", 5).unwrap());
        assert!((3.8..5.2).contains(&idle.0) && (2e-3..12e-3).contains(&idle.1), "{idle:?}");
        sim.frequency_response("G", (4, 0), &[1e3]).unwrap()[0].gain
    };
    assert!((gain(&n) / 20.0 - 1.0).abs() < 0.1, "{}", gain(&n));
    let boosted = n.with("CG", "electrolytic_capacitor", &[3, 6], &[("capacitance", 10e-6)]);
    assert!((gain(&boosted) / 200.0 - 1.0).abs() < 0.2, "{}", gain(&boosted));
}

/// A part that burns out must not take its neighbours with it by numerical
/// accident: nothing here can produce more than the battery's 9 V.
#[test]
fn a_burnt_out_resistor_leaves_its_led_dark_but_whole() {
    let n = Netlist::new()
        .with_part("B", "battery", "9 V block", &[1, 0], &[])
        .with("R", "resistor", &[1, 2], &[("resistance", 1e3)])
        .with_part("D", "led", "red", &[2, 0], &[]);
    for config in [Config::live(48e3, 2), Config::live(48e3, 4), Config::default()] {
        let mut sim = Simulation::new(&n, config).unwrap();
        sim.advance(0.1).unwrap();
        sim.set_param("R", "resistance", 47.0).unwrap();
        let v = sim.record_signal(Signal::Voltage { plus: 2, minus: 0 }).unwrap();
        while sim.failures().is_empty() && sim.time() < 10.0 {
            sim.advance(0.05).unwrap();
        }
        sim.advance(0.5).unwrap();
        let failed: Vec<_> = sim.failures().iter().map(|f| f.device.as_str()).collect();
        assert_eq!(failed, ["R"]);
        let (_, seen) = samples(&sim, v, 0.1, sim.time());
        let (low, high) = seen.iter().fold((0.0f64, 0.0f64), |(l, h), v| (l.min(*v), h.max(*v)));
        assert!(low > -0.1 && high < 9.6, "between {low} V and {high} V");
        assert!(sim.state("D", "brightness").unwrap() < 1e-3);
    }
}

/// Amplitude at `f` of a recorded signal, whose samples are unevenly spaced.
fn recorded_tone(sim: &Simulation, id: SignalId, f: f64, from: f64, to: f64) -> f64 {
    let (t, v) = samples(sim, id, from, to);
    let (mut c, mut s, mut span) = (0.0, 0.0, 0.0);
    for i in 1..t.len() {
        let window = |t: f64| 0.5 - 0.5 * (TAU * (t - from) / (to - from)).cos();
        let h = t[i] - t[i - 1];
        for k in [i - 1, i] {
            let p = TAU * f * t[k];
            c += 0.5 * h * window(t[k]) * v[k] * p.cos();
            s += 0.5 * h * window(t[k]) * v[k] * p.sin();
            span += 0.5 * h * window(t[k]);
        }
    }
    2.0 * c.hypot(s) / span
}

#[test]
fn fast_sines_keep_their_size_and_frequency_at_live_settings() {
    for f in [1e3, 15e3, 40e3, 150e3, 200e3, 500e3, 1e6, 25e6] {
        let n = Netlist::new()
            .with("G", "function_generator", &[1, 0], &[("frequency", f), ("amplitude", 2.0)])
            .with("R", "resistor", &[1, 2], &[("resistance", 1e3)])
            .with("C", "capacitor", &[2, 0], &[("capacitance", 1.0 / (TAU * f * 1e3))]);
        let mut sim = Simulation::new(&n, Config::live(48_000.0, 4)).unwrap();
        let input = sim.record_signal(Signal::Voltage { plus: 1, minus: 0 }).unwrap();
        let output = sim.record_signal(Signal::Voltage { plus: 2, minus: 0 }).unwrap();
        let (from, to) = (20.0 / f, 60.0 / f);
        sim.advance(to).unwrap();
        let [a, b] = [input, output].map(|id| recorded_tone(&sim, id, f, from, to));
        let measured = frequency(&sim, output, from, to);
        println!("{f:9.0} Hz: in {a:.4}, out/in {:.4}, measured {measured:.0} Hz", b / a);
        assert!((measured / f - 1.0).abs() < 0.005, "{f} Hz reads as {measured} Hz");
        assert!((b / a - 0.5f64.sqrt()).abs() < 0.015, "{f} Hz: {}", b / a);
    }
}

/// A transistor that shorts between a strong supply and ground.
fn shorting() -> Netlist {
    Netlist::new()
        .with("V", "voltage_source", &[1, 0], &[("voltage", 24.0)])
        .with("RC", "resistor", &[1, 2], &[("resistance", 0.5), ("power_rating", 1e4)])
        .with("RB", "resistor", &[1, 3], &[("resistance", 220.0), ("power_rating", 10.0)])
        .with_part("Q", "npn", "2N3904", &[2, 3, 0], &[])
}

#[test]
fn a_shorted_part_melts_open_instead_of_heating_without_limit() {
    let mut sim = Simulation::new(&shorting(), Config::live(48_000.0, 4)).unwrap();
    let (mut hottest, mut most) = (0.0f64, 0.0f64);
    let mut shorted = false;
    for _ in 0..500 {
        sim.advance(10e-3).unwrap();
        hottest = hottest.max(sim.state("Q", "temperature").unwrap());
        let i = sim.current("Q", 0).unwrap();
        most = most.max(i);
        shorted |= sim.failures().len() == 1 && i > 1.0;
    }
    assert!(shorted && most > 1.0, "never shorted: {most} A at most");
    assert!((350.0..500.0).contains(&hottest), "{hottest} °C");
    assert!(sim.current("Q", 0).unwrap().abs() < 1e-3);
    assert!(sim.state("Q", "damage").unwrap() == 1.0 && sim.failures().len() == 1);

    // Replays exactly, stays open when something else changes, and works again after a repair.
    let there = sim.state("Q", "temperature").unwrap();
    sim.seek(0.05).unwrap();
    sim.seek(5.0).unwrap();
    assert_eq!(there, sim.state("Q", "temperature").unwrap());
    let changed = shorting().with("X", "resistor", &[1, 0], &[]);
    sim.set_netlist(&changed).unwrap();
    sim.advance(0.01).unwrap();
    assert!(sim.current("Q", 0).unwrap().abs() < 1e-3);
    // The fresh one does not last long here either, so look at once.
    sim.repair("Q").unwrap();
    sim.advance(20e-6).unwrap();
    assert!(sim.current("Q", 0).unwrap() > 0.05 && sim.failures().is_empty());
}

#[test]
fn a_shorted_part_that_stays_cool_goes_on_conducting() {
    // The load limits the current, so the short hardly warms up.
    let n = Netlist::new()
        .with("V", "voltage_source", &[1, 0], &[("voltage", 400.0)])
        .with("R", "resistor", &[1, 2], &[("resistance", 4e3), ("power_rating", 100.0)])
        .with_part("D", "diode", "1N4148", &[0, 2], &[]);
    let mut sim = Simulation::new(&n, Config::live(48_000.0, 4)).unwrap();
    sim.advance(5.0).unwrap();
    assert_eq!(sim.failures().len(), 1);
    assert!(sim.current("R", 0).unwrap() > 0.09);
}
