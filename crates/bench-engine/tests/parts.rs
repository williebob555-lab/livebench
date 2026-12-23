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
