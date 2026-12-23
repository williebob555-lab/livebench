//! Every model and preset compiles, settles and runs.

use bench_engine::*;

/// Terminals on separate nets, loosely tied to ground, with a little stimulus.
fn harness(model: &ModelSpec, preset: Option<&str>) -> Netlist {
    let nets: Vec<Net> = (1..=model.terminals.len() as Net).collect();
    let mut n = Netlist::new();
    for &k in &nets {
        n = n.with(
            &format!("R{k}"),
            "resistor",
            &[k, 0],
            &[("resistance", 1e4 * f64::from(k)), ("power_rating", 100.0)],
        );
    }
    n = n.with("G", "function_generator", &[99, 0], &[("amplitude", 3.0), ("offset", 1.0)]).with(
        "RG",
        "resistor",
        &[99, 1],
        &[("resistance", 1e3)],
    );
    match preset {
        Some(p) => n.with_part("X", model.name, p, &nets, &[]),
        None => n.with("X", model.name, &nets, &[]),
    }
}

fn all() -> Vec<(&'static ModelSpec, Option<&'static str>)> {
    models()
        .flat_map(|m| {
            std::iter::once((m, None)).chain(m.presets.iter().map(move |p| (m, Some(p.name))))
        })
        .collect()
}

#[test]
fn every_model_runs_and_its_terminal_currents_sum_to_zero() {
    let mut problems = Vec::new();
    for (m, p) in all() {
        for start in [Start::PowerOn, Start::Settled] {
            let config = Config { start, fragile: false, ..Config::default() };
            let mut sim = match Simulation::new(&harness(m, p), config) {
                Ok(s) => s,
                Err(e) => {
                    problems.push(format!("{} {p:?} {start:?}: {e}", m.name));
                    continue;
                }
            };
            if let Err(e) = sim.advance(2e-3) {
                problems.push(format!("{} {p:?} {start:?}: {e}", m.name));
                continue;
            }
            // The ground part is the one place where current may leave.
            if m.name == "ground" {
                continue;
            }
            let i: Vec<f64> =
                (0..m.terminals.len()).map(|k| sim.current("X", k).unwrap()).collect();
            let (sum, size) = (i.iter().sum::<f64>(), i.iter().map(|x| x.abs()).sum::<f64>());
            if sum.abs() > 1e-6 * size + 1e-11 || sum.is_nan() {
                problems.push(format!("{} {p:?}: currents {i:?} sum to {sum}", m.name));
            }
        }
    }
    assert!(problems.is_empty(), "{}", problems.join("\n"));
}

#[test]
fn descriptions_are_consistent() {
    for m in models() {
        for p in m.params {
            assert!((p.min..=p.max).contains(&p.default), "{} {}", m.name, p.name);
        }
        for preset in m.presets {
            for (k, v) in preset.params {
                let p = m.params.iter().find(|p| p.name == *k);
                let p = p.unwrap_or_else(|| panic!("{} {}: {k}", m.name, preset.name));
                assert!((p.min..=p.max).contains(v), "{} {} {k}", m.name, preset.name);
            }
        }
        assert_eq!(models().filter(|o| o.name == m.name).count(), 1);
        let config = Config::default();
        let sim = Simulation::new(&harness(m, None), config).unwrap();
        let layout = sim.layout();
        let mut states = vec![f32::NAN; layout.state_count];
        sim.read_states(&mut states);
        assert!(states.iter().all(|s| s.is_finite()), "{}", m.name);
    }
}

/// The app's catalog reads a printed copy of the models. After a change, print it again with
/// `cargo run -p bench-engine --example models_json > packages/catalog/src/models.json`.
#[test]
fn the_catalog_has_the_present_models() {
    let path = concat!(env!("CARGO_MANIFEST_DIR"), "/../../packages/catalog/src/models.json");
    let printed: serde_json::Value =
        serde_json::from_str(&std::fs::read_to_string(path).unwrap()).unwrap();
    let models: Vec<_> = bench_engine::models().collect();
    let present =
        serde_json::json!({ "common_states": bench_engine::COMMON_STATES, "models": models });
    // Printed and read back, so that numbers go through the same rounding.
    let present: serde_json::Value = serde_json::from_str(&present.to_string()).unwrap();
    assert!(printed == present, "packages/catalog/src/models.json is out of date");
}

#[test]
fn a_part_without_a_supply_makes_no_voltage() {
    // These are sources, or have one inside. In a tube, the hot cathode is one.
    const SOURCES: [&str; 7] = [
        "battery",
        "voltage_source",
        "current_source",
        "bench_supply",
        "logic_clock",
        "triode",
        "pentode",
    ];
    for spec in models().filter(|s| !SOURCES.contains(&s.name)) {
        for preset in std::iter::once(None).chain(spec.presets.iter().map(|p| Some(p.name))) {
            let nets: Vec<u32> = (1..=spec.terminals.len() as u32).collect();
            let n = match preset {
                None => Netlist::new().with("X", spec.name, &nets, &[]),
                Some(p) => Netlist::new().with_part("X", spec.name, p, &nets, &[]),
            };
            let config = Config { noise: false, ..Config::live(48_000.0, 4) };
            let mut sim = Simulation::new(&n, config).unwrap();
            sim.advance(0.01).unwrap_or_else(|e| panic!("{} {preset:?}: {e}", spec.name));
            for &net in &nets {
                let v = sim.voltage(net).unwrap();
                // The law of a regulator still lets a few microamperes back through it.
                let has_regulator = spec.name.starts_with("regulator") || spec.name == "UC3842";
                let allowed = if has_regulator { 0.8 } else { 0.2 };
                assert!(v.abs() < allowed, "{} {preset:?}: {v} V at {net}", spec.name);
            }
            assert!(sim.failures().is_empty());
        }
    }
}
