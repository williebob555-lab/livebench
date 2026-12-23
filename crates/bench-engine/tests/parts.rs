//! Real parts measured on the bench, against the limits in their data sheets.

use bench_engine::*;

fn settled(n: &Netlist) -> Simulation {
    let config = Config {
        start: Start::Settled,
        fragile: false,
        noise: false,
        heating: false,
        ..Config::default()
    };
    Simulation::new(n, config).unwrap()
}

/// Gain, base-emitter voltage at one operating point of a transistor.
fn operate(part: &str, vce: f64, ic: f64) -> (f64, f64) {
    let is_npn = models().find(|m| m.name == "npn").unwrap().preset(part).is_some();
    let sign = if is_npn { 1.0 } else { -1.0 };
    let (mut low, mut high) = (ic * 1e-5, ic);
    let mut at = (0.0, 0.0);
    for _ in 0..40 {
        let ib = (low * high).sqrt();
        let n = Netlist::new()
            .with("GND", "ground", &[0], &[])
            .with("VC", "voltage_source", &[1, 0], &[("voltage", sign * vce)])
            .with("IB", "current_source", &[0, 2], &[("current", sign * ib)])
            .with_part("Q", if is_npn { "npn" } else { "pnp" }, part, &[1, 2, 0], &[]);
        let sim = settled(&n);
        let i = sign * sim.current("Q", 0).unwrap();
        at = (i / ib, sign * sim.voltage(2).unwrap());
        if i < ic { low = ib } else { high = ib }
    }
    at
}

fn saturation(part: &str, ic: f64, ib: f64) -> f64 {
    let is_npn = models().find(|m| m.name == "npn").unwrap().preset(part).is_some();
    let sign = if is_npn { 1.0 } else { -1.0 };
    let n = Netlist::new()
        .with("GND", "ground", &[0], &[])
        .with("IC", "current_source", &[0, 1], &[("current", sign * ic)])
        .with("IB", "current_source", &[0, 2], &[("current", sign * ib)])
        .with_part("Q", if is_npn { "npn" } else { "pnp" }, part, &[1, 2, 0], &[]);
    sign * settled(&n).voltage(1).unwrap()
}

#[test]
fn transistors_keep_to_their_data_sheets() {
    // Part, collector voltage and current, range of the gain, range of the base voltage.
    type Row = (&'static str, f64, f64, (f64, f64), (f64, f64));
    let rows: &[Row] = &[
        ("2N5551", 5.0, 10e-3, (80.0, 250.0), (0.55, 1.0)),
        ("2N5401", 5.0, 10e-3, (60.0, 240.0), (0.55, 1.0)),
        ("2N5087", 5.0, 1e-3, (250.0, 800.0), (0.5, 0.85)),
        ("S9014", 5.0, 1e-3, (200.0, 600.0), (0.5, 0.7)),
        ("S9014", 5.0, 2e-3, (200.0, 600.0), (0.58, 0.7)),
        ("S9015", 5.0, 1e-3, (200.0, 600.0), (0.5, 0.75)),
        ("S9015", 5.0, 2e-3, (200.0, 600.0), (0.6, 0.75)),
        ("S9018", 5.0, 1e-3, (28.0, 198.0), (0.5, 0.8)),
        ("S8050", 1.0, 100e-3, (85.0, 300.0), (0.6, 1.0)),
        ("S8050", 1.0, 800e-3, (40.0, 300.0), (0.6, 1.2)),
        ("S8550", 1.0, 100e-3, (85.0, 300.0), (0.6, 1.0)),
        ("S8550", 1.0, 800e-3, (40.0, 300.0), (0.6, 1.2)),
        ("C945", 6.0, 1e-3, (200.0, 400.0), (0.5, 0.8)),
        ("C1815", 6.0, 2e-3, (200.0, 400.0), (0.5, 0.8)),
        ("TIP41C", 4.0, 0.3, (30.0, 200.0), (0.5, 1.0)),
        ("TIP41C", 4.0, 3.0, (15.0, 75.0), (0.6, 1.5)),
        ("TIP42C", 4.0, 3.0, (15.0, 75.0), (0.6, 1.5)),
        ("D882", 2.0, 1.0, (100.0, 200.0), (0.6, 1.2)),
        ("B772", 2.0, 1.0, (100.0, 200.0), (0.6, 1.2)),
    ];
    let mut wrong = Vec::new();
    for &(part, vce, ic, gain, vbe) in rows {
        let (g, v) = operate(part, vce, ic);
        println!("{part}: gain {g:.0}, VBE {v:.3} V at {ic} A");
        if g < gain.0 || g > gain.1 || v < vbe.0 || v > vbe.1 {
            wrong.push(format!("{part} at {ic} A: gain {g:.0}, VBE {v:.3}"));
        }
    }
    // Collector and base current, highest voltage left.
    for (part, ic, ib, most) in [
        ("2N5551", 10e-3, 1e-3, 0.15),
        ("2N5401", 10e-3, 1e-3, 0.2),
        ("2N5087", 10e-3, 1e-3, 0.3),
        ("S9014", 100e-3, 5e-3, 0.3),
        ("S9015", 100e-3, 5e-3, 0.7),
        ("S9018", 10e-3, 1e-3, 0.5),
        ("S8050", 0.8, 80e-3, 0.5),
        ("S8550", 0.8, 80e-3, 0.5),
        ("C945", 100e-3, 10e-3, 0.3),
        ("C1815", 100e-3, 10e-3, 0.25),
        ("TIP41C", 6.0, 0.6, 1.5),
        ("TIP42C", 6.0, 0.6, 1.5),
        ("D882", 2.0, 0.2, 0.5),
        ("B772", 2.0, 0.2, 0.5),
    ] {
        let v = saturation(part, ic, ib);
        println!("{part}: {v:.3} V left at {ic} A");
        if v <= 0.0 || v > most {
            wrong.push(format!("{part}: {v:.3} V left at {ic} A"));
        }
    }
    assert!(wrong.is_empty(), "{}", wrong.join("\n"));
}

#[test]
fn diodes_keep_to_their_data_sheets() {
    let drop = |model: &str, part: &str, i: f64| {
        let n = Netlist::new()
            .with("GND", "ground", &[0], &[])
            .with("I", "current_source", &[0, 1], &[("current", i)])
            .with_part("D", model, part, &[1, 0], &[]);
        settled(&n).voltage(1).unwrap()
    };
    for (part, i, least, most) in [
        ("1N5399", 1.5, 0.8, 1.1),
        ("1N5408", 3.0, 0.8, 1.0),
        ("FR107", 1.0, 0.9, 1.3),
        ("FR207", 2.0, 0.9, 1.3),
        ("1N5822", 3.0, 0.4, 0.525),
        ("1N5822", 9.4, 0.5, 0.95),
    ] {
        let v = drop("diode", part, i);
        assert!((least..=most).contains(&v), "{part}: {v:.3} V at {i} A");
    }
    let zener = models().find(|m| m.name == "zener").unwrap();
    for p in zener.presets {
        let value = |name| p.params.iter().find(|(k, _)| *k == name).map(|(_, v)| *v);
        let (volts, i) = (value("voltage").unwrap(), value("test_current").unwrap_or(5e-3));
        let v = -drop("zener", p.name, -i);
        assert!((v / volts - 1.0).abs() < 0.01, "{}: {v:.3} V at {i} A", p.name);
        // Those for low voltages have a soft knee, and hold much less at small currents.
        let less = [1e-6, 10e-6, 100e-6, 1e-3].map(|i| -drop("zener", p.name, -i));
        assert!(less.is_sorted() && less[0] > 0.0, "{}: {less:?}", p.name);
    }
}

#[test]
fn every_amplifier_of_a_chip_works_on_its_own() {
    for (model, part, amplifiers, supply) in [
        ("opamp_dual", "LM358", vec![[2, 1, 0], [4, 5, 6]], [7, 3]),
        ("opamp_quad", "LM324", vec![[2, 1, 0], [4, 5, 6], [9, 8, 7], [11, 12, 13]], [3, 10]),
    ] {
        let legs = models().find(|m| m.name == model).unwrap().terminals.len();
        let mut nets = vec![0; legs];
        nets[supply[0]] = 1;
        let mut n = Netlist::new().with("GND", "ground", &[0], &[]).with(
            "V",
            "voltage_source",
            &[1, 0],
            &[("voltage", 12.0)],
        );
        for (k, [plus, minus, out]) in amplifiers.iter().enumerate() {
            let base = 10 * (k as Net + 1);
            (nets[*plus], nets[*minus], nets[*out]) = (base, base + 1, base + 1);
            let volts = 1.0 + k as f64;
            n = n.with(&format!("V{k}"), "voltage_source", &[base, 0], &[("voltage", volts)]);
        }
        let sim = settled(&n.with_part("U", model, part, &nets, &[]));
        for k in 0..amplifiers.len() {
            let v = sim.voltage(10 * (k as Net + 1) + 1).unwrap();
            assert!((v - 1.0 - k as f64).abs() < 1e-3, "{part}, amplifier {k}: {v}");
        }
        let taken = -sim.current("V", 0).unwrap();
        println!("{part} takes {:.2} mA", taken * 1e3);
    }
}

/// Voltage of a net over time, sampled every `dt` for `seconds`.
fn trace(sim: &mut Simulation, net: Net, seconds: f64, dt: f64) -> Vec<f64> {
    (0..(seconds / dt).round() as usize)
        .map(|_| {
            sim.advance(dt).unwrap();
            sim.voltage(net).unwrap()
        })
        .collect()
}

/// Times at which a trace crosses `level` upwards.
fn rises(trace: &[f64], level: f64, dt: f64) -> Vec<f64> {
    let crossed = trace.windows(2).enumerate().filter(|(_, w)| w[0] < level && w[1] >= level);
    crossed.map(|(i, w)| (i as f64 + (level - w[0]) / (w[1] - w[0])) * dt).collect()
}

#[test]
fn the_lm393_sinks_and_lets_go() {
    let bench = |difference: f64, amps: f64| {
        let n = Netlist::new()
            .with("GND", "ground", &[0], &[])
            .with("V", "voltage_source", &[1, 0], &[("voltage", 5.0)])
            .with("REF", "voltage_source", &[2, 0], &[("voltage", 1.4)])
            .with("IN", "voltage_source", &[3, 2], &[("voltage", difference)])
            .with("L", "resistor", &[1, 4], &[("resistance", 5.0 / amps)])
            .with_part("U", "comparator_dual", "LM393", &[4, 2, 3, 0, 2, 3, 5, 1], &[]);
        let sim = settled(&n);
        (sim.voltage(4).unwrap(), sim.current("U", 0).unwrap(), sim.current("U", 7).unwrap())
    };
    let (low, sink, supply) = bench(-0.005, 4.1e-3);
    println!("low at {low:.3} V with {:.2} mA, takes {:.2} mA", sink * 1e3, supply * 1e3);
    assert!((0.1..0.4).contains(&low) && (3.8e-3..4.2e-3).contains(&sink));
    assert!((0.3e-3..1e-3).contains(&supply));
    assert!(bench(-0.1, 1.0).1 > 6e-3, "sinks at least 6 mA");
    assert!(bench(0.005, 4e-3).0 > 4.99);
    // At 15 V over 15 kΩ, 0.1 mV of input moves the output by some 20 V.
    assert!(bench(1e-3, 1e-3).0 > 4.9 && bench(-1e-3, 1e-3).0 < 0.3);
}

#[test]
fn the_lm393_answers_in_time() {
    // 5 mV past the threshold after a step of 100 mV.
    let n = Netlist::new()
        .with("GND", "ground", &[0], &[])
        .with("V", "voltage_source", &[1, 0], &[("voltage", 5.0)])
        .with("REF", "voltage_source", &[2, 0], &[("voltage", 1.4)])
        .with(
            "IN",
            "function_generator",
            &[3, 0],
            &[("shape", 1.0), ("frequency", 1e4), ("amplitude", 0.05), ("offset", 1.355)],
        )
        .with("L", "resistor", &[1, 4], &[("resistance", 5.1e3)])
        .with_part("U", "comparator_dual", "LM393", &[4, 3, 2, 0, 2, 3, 5, 1], &[]);
    let mut sim = settled(&n);
    let dt = 20e-9;
    let mut input = Vec::new();
    let mut output = Vec::new();
    for _ in 0..10_000 {
        sim.advance(dt).unwrap();
        input.push(sim.voltage(3).unwrap());
        output.push(-sim.voltage(4).unwrap());
    }
    let (edge, answer) = (rises(&input, 1.38, dt), rises(&output, -1.4, dt));
    let edge = edge.last().unwrap();
    let delay = answer.iter().map(|t| t - edge).filter(|d| *d > 0.0).fold(1.0, f64::min);
    println!("answers after {:.2} us", delay * 1e6);
    assert!((0.7e-6..2e-6).contains(&delay));
}

#[test]
fn the_tl431_holds_its_voltage() {
    let bench = |volts: f64, r: f64, upper: f64, lower: f64| {
        let n = Netlist::new()
            .with("GND", "ground", &[0], &[])
            .with("V", "voltage_source", &[1, 0], &[("voltage", volts)])
            .with("R", "resistor", &[1, 2], &[("resistance", r)])
            .with("A", "resistor", &[2, 3], &[("resistance", upper)])
            .with("B", "resistor", &[3, 0], &[("resistance", lower)])
            .with_part("U", "shunt_reference", "TL431", &[3, 0, 2], &[]);
        let mut sim = settled(&n);
        sim.advance(2e-3).unwrap();
        (sim.voltage(2).unwrap(), sim.current("U", 2).unwrap())
    };
    let (v, i) = bench(12.0, 950.0, 0.01, 1e9);
    println!("{v:.4} V at {:.2} mA", i * 1e3);
    assert!((2.44..2.55).contains(&v) && (9e-3..11e-3).contains(&i));
    let (more, j) = bench(60.0, 950.0, 0.01, 1e9);
    let impedance = (more - v) / (j - i);
    println!("impedance {impedance:.3}");
    assert!((0.1..0.5).contains(&impedance));
    let (v, _) = bench(12.0, 470.0, 10e3, 10e3);
    println!("divider by two: {v:.4} V");
    assert!((4.95..5.05).contains(&v));
    // Starved of current, it lets go of its voltage.
    let (v, i) = bench(12.0, 47e3, 0.01, 1e9);
    println!("starved: {v:.3} V at {:.3} mA", i * 1e3);
    assert!(v < 2.44);
    // Off with its reference at ground.
    let n = Netlist::new()
        .with("GND", "ground", &[0], &[])
        .with("V", "voltage_source", &[1, 0], &[("voltage", 36.0)])
        .with_part("U", "shunt_reference", "TL431", &[0, 0, 1], &[]);
    assert!(settled(&n).current("U", 2).unwrap() < 1e-6);
}

#[test]
fn small_regulators_keep_to_their_data_sheets() {
    for (part, volts, supply, range, most) in
        [("78L05", 5.0, 10.0, (4.8, 5.2), 6e-3), ("78L09", 9.0, 16.0, (8.6, 9.4), 6e-3)]
    {
        let bench = |supply: f64, amps: f64| {
            let n = Netlist::new()
                .with("GND", "ground", &[0], &[])
                .with("V", "voltage_source", &[1, 0], &[("voltage", supply)])
                .with("L", "current_source", &[2, 0], &[("current", amps)])
                .with_part("U", "regulator", part, &[1, 0, 2], &[]);
            let sim = settled(&n);
            (sim.voltage(2).unwrap(), -sim.current("U", 1).unwrap())
        };
        let ((light, own), (heavy, _)) = (bench(supply, 1e-3), bench(supply, 0.1));
        println!("{part}: {light:.3} V, {heavy:.3} V at 100 mA, takes {:.2} mA", own * 1e3);
        assert!(light > range.0 && light < range.1);
        assert!((5e-3..60e-3).contains(&(light - heavy)));
        assert!((2e-3..most).contains(&own));
        assert!((bench(volts + 1.0, 0.04).0 - (volts - 0.7)).abs() < 0.1, "drops out");
    }
}

#[test]
fn the_uln2003_keeps_to_its_data_sheet() {
    let bench = |vin: f64, amps: f64| {
        let n = Netlist::new()
            .with("GND", "ground", &[0], &[])
            .with("IN", "voltage_source", &[1, 0], &[("voltage", vin)])
            .with("V", "voltage_source", &[2, 0], &[("voltage", 24.0)])
            .with("L", "resistor", &[2, 3], &[("resistance", 23.0 / amps)])
            .with("U", "ULN2003", &[1, 0, 0, 0, 0, 0, 0, 0, 2, 10, 11, 12, 13, 14, 15, 3], &[]);
        let sim = settled(&n);
        (sim.voltage(3).unwrap(), sim.current("U", 0).unwrap())
    };
    for (amps, typical, most) in [(0.1, 0.9, 1.1), (0.2, 1.0, 1.3), (0.35, 1.2, 1.6)] {
        let (v, _) = bench(3.85, amps);
        println!("{amps} A: {v:.2} V");
        assert!(v < most && (v - typical).abs() < 0.15);
    }
    let (_, i) = bench(3.85, 0.1);
    println!("input {:.2} mA", i * 1e3);
    assert!((0.8e-3..1.35e-3).contains(&i));
    assert!(bench(0.0, 0.1).0 > 23.9);
}

#[test]
fn the_uln2003_catches_the_kick_of_a_coil() {
    let n = Netlist::new()
        .with("GND", "ground", &[0], &[])
        .with(
            "IN",
            "function_generator",
            &[1, 0],
            &[("shape", 1.0), ("frequency", 50.0), ("amplitude", 2.5), ("offset", 2.5)],
        )
        .with("V", "voltage_source", &[2, 0], &[("voltage", 12.0)])
        .with("L", "inductor", &[2, 4], &[("inductance", 0.1)])
        .with("R", "resistor", &[4, 3], &[("resistance", 100.0)])
        .with("U", "ULN2003", &[1, 0, 0, 0, 0, 0, 0, 0, 2, 10, 11, 12, 13, 14, 15, 3], &[]);
    let mut sim = settled(&n);
    let v = trace(&mut sim, 3, 0.04, 10e-6);
    let (low, high) =
        (v.iter().copied().fold(99.0, f64::min), v.iter().copied().fold(0.0, f64::max));
    println!("{low:.2} to {high:.2} V");
    assert!((0.5..1.0).contains(&low) && (12.7..14.0).contains(&high));
}

#[test]
fn optocouplers_keep_to_their_data_sheet() {
    let bench = |part: &str, led: f64, supply: f64, load: f64| {
        let n = Netlist::new()
            .with("GND", "ground", &[0], &[])
            .with("I", "current_source", &[0, 1], &[("current", led)])
            .with("V", "voltage_source", &[2, 0], &[("voltage", supply)])
            .with("L", "resistor", &[2, 3], &[("resistance", load)])
            .with_part("U", "optocoupler", part, &[1, 0, 0, 3], &[]);
        let sim = settled(&n);
        (sim.voltage(1).unwrap(), sim.current("U", 3).unwrap(), sim.voltage(3).unwrap())
    };
    for (part, low, high) in
        [("PC817A", 0.8, 1.6), ("PC817B", 1.3, 2.6), ("PC817C", 2.0, 4.0), ("PC817D", 3.0, 6.0)]
    {
        let ratio = bench(part, 5e-3, 5.0, 0.01).1 / 5e-3;
        println!("{part}: {:.0} %", ratio * 100.0);
        assert!(ratio > low && ratio < high);
    }
    let (forward, _, left) = bench("PC817A", 20e-3, 5.0, 4.9e3);
    println!("LED {forward:.2} V, saturates at {left:.3} V");
    assert!((1.1..1.4).contains(&forward) && (0.03..0.2).contains(&left));
}

#[test]
fn photoresistors_keep_to_their_data_sheet() {
    // 10 lux is three fifths of the way.
    for (part, low, high, dark) in [
        ("GL5506", 2e3, 5e3, 0.2e6),
        ("GL5516", 5e3, 10e3, 0.5e6),
        ("GL5528", 10e3, 20e3, 1e6),
        ("GL5537", 20e3, 30e3, 2e6),
        ("GL5539", 50e3, 100e3, 5e6),
        ("GL5549", 100e3, 200e3, 10e6),
    ] {
        let ohms = |light: f64| {
            let n = Netlist::new()
                .with("GND", "ground", &[0], &[])
                .with("V", "voltage_source", &[1, 0], &[("voltage", 1.0)])
                .with_part("R", "photoresistor", part, &[1, 0], &[("light", light)]);
            let sim = settled(&n);
            1.0 / sim.current("R", 0).unwrap()
        };
        let (dim, night) = (ohms(0.6), ohms(0.0));
        println!("{part}: {:.1} kΩ, {:.2} MΩ in the dark", dim / 1e3, night / 1e6);
        assert!(dim > low && dim < high);
        assert!(night > 0.2 * dark && night <= dark);
    }
}

fn multivibrator(astable: f64) -> Netlist {
    // c r rc /ast ast -t gnd +t reset q /q retrig osc vcc
    Netlist::new()
        .with("V", "voltage_source", &[14, 0], &[("voltage", 10.0)])
        .with("GND", "ground", &[0], &[])
        .with("A", "voltage_source", &[5, 0], &[("voltage", astable)])
        .with("R", "resistor", &[2, 3], &[("resistance", 100e3)])
        .with("C", "capacitor", &[1, 3], &[("capacitance", 1e-9)])
}

#[test]
fn the_cd4047_runs_and_pulses() {
    let rc = 1e-4;
    let n = multivibrator(10.0).with(
        "U",
        "CD4047",
        &[1, 2, 3, 14, 5, 0, 0, 0, 0, 10, 11, 0, 13, 14],
        &[],
    );
    let mut sim = Simulation::new(&n, Config::default()).unwrap();
    let dt = 1e-6;
    let edges = rises(&trace(&mut sim, 10, 5e-3, dt), 5.0, dt);
    let period = (edges[edges.len() - 1] - edges[1]) / (edges.len() - 2) as f64;
    println!("period {:.3} RC", period / rc);
    assert!((period / rc / 4.40 - 1.0).abs() < 0.02);
    assert!(sim.failures().is_empty(), "{:?}", sim.failures());

    let n = multivibrator(0.0)
        .with(
            "T",
            "function_generator",
            &[8, 0],
            &[("shape", 1.0), ("frequency", 200.0), ("amplitude", 5.0), ("offset", 5.0)],
        )
        .with("U", "CD4047", &[1, 2, 3, 14, 5, 0, 0, 8, 0, 10, 11, 0, 13, 14], &[]);
    let mut sim = Simulation::new(&n, Config::default()).unwrap();
    sim.advance(6e-3).unwrap();
    let q = trace(&mut sim, 10, 10e-3, dt);
    let width = q.iter().filter(|v| **v > 5.0).count() as f64 * dt / 2.0;
    println!("pulse {:.3} RC", width / rc);
    assert_eq!(rises(&q, 5.0, dt).len(), 2);
    assert!((width / rc / 2.48 - 1.0).abs() < 0.02);
}

/// The controller with its timing parts, run open loop from `supply`.
fn switcher(supply: f64) -> Netlist {
    Netlist::new()
        .with("GND", "ground", &[0], &[])
        .with("V", "voltage_source", &[7, 0], &[("voltage", supply)])
        .with("RT", "resistor", &[8, 4], &[("resistance", 10e3)])
        .with("CT", "capacitor", &[4, 0], &[("capacitance", 3.3e-9)])
        .with("CR", "capacitor", &[8, 0], &[("capacitance", 100e-9)])
        .with("U", "UC3842", &[1, 2, 3, 4, 0, 6, 7, 8], &[])
}

#[test]
fn the_uc3842_starts_and_switches() {
    let grounded = |supply| {
        switcher(supply).with("F", "resistor", &[2, 0], &[]).with("S", "resistor", &[3, 0], &[])
    };
    let waiting = settled(&grounded(13.0));
    let trickle = waiting.current("U", 6).unwrap();
    println!("waits at {:.2} mA", trickle * 1e3);
    assert!(trickle < 1e-3 && waiting.voltage(8).unwrap() < 0.1);

    let mut sim = Simulation::new(&grounded(18.0), Config::default()).unwrap();
    sim.advance(200e-6).unwrap();
    let dt = 50e-9;
    let out = trace(&mut sim, 6, 400e-6, dt);
    let edges = rises(&out, 8.0, dt);
    let frequency = (edges.len() - 1) as f64 / (edges[edges.len() - 1] - edges[0]);
    let duty = out.iter().filter(|v| **v > 8.0).count() as f64 / out.len() as f64;
    let reference = sim.voltage(8).unwrap();
    println!("{:.1} kHz, {:.0} % on, {reference:.3} V", frequency / 1e3, duty * 100.0);
    assert!((47e3..57e3).contains(&frequency));
    assert!((0.90..1.0).contains(&duty));
    assert!((4.9..5.1).contains(&reference));
    // The feedback input is below 2.5 V, so the amplifier asks for all it can get.
    assert!(sim.voltage(1).unwrap() > 4.5);
}

#[test]
fn a_flyback_supply_settles_where_it_should() {
    // A boost converter from 18 V to 30 V, regulated by current and voltage.
    let n = switcher(18.0)
        .with("L", "inductor", &[7, 20], &[("inductance", 330e-6)])
        .with_part("M", "nmos", "IRF540N", &[20, 21, 3], &[])
        .with("RG", "resistor", &[6, 21], &[("resistance", 22.0)])
        .with("RS", "resistor", &[3, 0], &[("resistance", 0.33)])
        .with_part("D", "diode", "1N5822", &[20, 30], &[])
        .with("CO", "capacitor", &[30, 0], &[("capacitance", 47e-6)])
        .with("RL", "resistor", &[30, 0], &[("resistance", 100.0)])
        .with("FA", "resistor", &[30, 2], &[("resistance", 110e3)])
        .with("FB", "resistor", &[2, 0], &[("resistance", 10e3)])
        .with("RC", "resistor", &[2, 25], &[("resistance", 47e3)])
        .with("CC", "capacitor", &[25, 1], &[("capacitance", 10e-9)]);
    let mut sim = Simulation::new(&n, Config { fragile: false, ..Config::default() }).unwrap();
    sim.advance(30e-3).unwrap();
    let v = sim.voltage(30).unwrap();
    println!("holds {v:.2} V");
    assert!((29.0..31.0).contains(&v));
}

#[test]
fn regulators_hold_with_no_load_at_all() {
    for part in ["7805", "7812", "78L05", "LM317"] {
        let model = models().find(|m| m.name == "regulator").unwrap();
        let volts = model.preset(part).unwrap().params.iter().find(|p| p.0 == "voltage").unwrap().1;
        let n = Netlist::new()
            .with("GND", "ground", &[0], &[])
            .with("V", "voltage_source", &[1, 0], &[("voltage", volts + 5.0)])
            .with("L", "current_source", &[2, 0], &[("current", 0.0)])
            .with_part("U", "regulator", part, &[1, 0, 2], &[]);
        let v = settled(&n).voltage(2).unwrap();
        assert!((v - volts).abs() < 1e-3, "{part} holds {v}");
    }
}

#[test]
fn a_little_ripple_gets_through_a_regulator() {
    for (part, volts, decibels) in [("7805", 5.0, 73.0), ("78L05", 5.0, 49.0)] {
        let output = |input: f64| {
            let n = Netlist::new()
                .with("GND", "ground", &[0], &[])
                .with("V", "voltage_source", &[1, 0], &[("voltage", input)])
                .with("L", "resistor", &[2, 0], &[("resistance", 1e3)])
                .with_part("U", "regulator", part, &[1, 0, 2], &[]);
            settled(&n).voltage(2).unwrap()
        };
        let rejected = 20.0 * (3.0 / (output(volts + 8.0) - output(volts + 5.0))).log10();
        assert!((rejected - decibels).abs() < 1.0, "{part}: {rejected} dB");
    }
}

#[test]
fn a_larger_electrolytic_leaks_more() {
    let leaks = |farads: f64| {
        let n = Netlist::new()
            .with("GND", "ground", &[0], &[])
            .with("V", "voltage_source", &[1, 0], &[("voltage", 5.0)])
            .with("C", "electrolytic_capacitor", &[1, 0], &[("capacitance", farads)]);
        settled(&n).current("C", 0).unwrap()
    };
    let (small, large) = (leaks(1e-6), leaks(1e-3));
    // Data sheets allow 0.01 × C × V.
    assert!(small > 1e-9 && small < 0.01 * 1e-6 * 5.0, "{small}");
    assert!((large / small - 1e3).abs() < 10.0, "{large} against {small}");
}

#[test]
fn charging_an_led_gives_no_light() {
    // Fast edges that stay below the voltage where the LED conducts.
    let n = Netlist::new()
        .with("GND", "ground", &[0], &[])
        .with(
            "IN",
            "function_generator",
            &[1, 0],
            &[("shape", 1.0), ("frequency", 1e5), ("amplitude", 0.5), ("offset", 0.5)],
        )
        .with_part("D", "led", "red", &[1, 0], &[]);
    let mut sim = settled(&n);
    let (mut light, mut current) = (0.0f64, 0.0f64);
    for _ in 0..4000 {
        sim.advance(5e-9).unwrap();
        light = light.max(sim.state("D", "brightness").unwrap());
        current = current.max(sim.current("D", 0).unwrap());
    }
    println!("{:.2} mA at the edges, brightness {light:.5}", current * 1e3);
    assert!(current > 1e-3 && light < 1e-3);
}
