//! Moving through time, and changing things along the way.

use bench_engine::*;

/// An amplifier with everything that makes replay hard: nonlinear parts,
/// switching edges, noise, a relay and live input.
fn busy() -> Netlist {
    Netlist::new()
        .with("V1", "voltage_source", &[1, 0], &[("voltage", 9.0)])
        .with(
            "G1",
            "function_generator",
            &[2, 0],
            &[("shape", 1.0), ("frequency", 3e3), ("amplitude", 0.2)],
        )
        .with("G2", "function_generator", &[3, 2], &[("shape", 6.0), ("amplitude", 0.05)])
        .with("C1", "capacitor", &[3, 4], &[("capacitance", 1e-6)])
        .with("R1", "resistor", &[1, 4], &[("resistance", 100e3)])
        .with("R2", "resistor", &[4, 0], &[("resistance", 22e3)])
        .with("RC", "resistor", &[1, 5], &[("resistance", 4.7e3)])
        .with("RE", "resistor", &[6, 0], &[("resistance", 1e3)])
        .with_part("Q1", "npn", "2N3904", &[5, 4, 6], &[])
        .with("P1", "potentiometer", &[0, 7, 5], &[("position", 0.3)])
        .with(
            "G3",
            "function_generator",
            &[8, 0],
            &[("shape", 1.0), ("frequency", 400.0), ("amplitude", 14.0)],
        )
        .with("K1", "relay", &[8, 0, 7, 9, 10], &[("coil_inductance", 0.01)])
        .with("RL", "resistor", &[10, 0], &[("resistance", 10e3)])
        .with("RM", "resistor", &[9, 0], &[("resistance", 1e3)])
        .with("M1", "audio_input", &[11, 0], &[])
        .with("RI", "resistor", &[11, 4], &[("resistance", 47e3)])
}

fn sound(n: usize) -> Vec<f32> {
    (0..n).map(|i| (i as f32 * 0.21).sin() * 0.5).collect()
}

#[test]
fn replay_is_bit_identical_after_rewinding_with_changes_in_between() {
    let mut sim = Simulation::new(&busy(), Config::default()).unwrap();
    sim.push_input("M1", &sound(2000)).unwrap();
    sim.advance(3e-3).unwrap();
    sim.set_param("P1", "position", 0.8).unwrap();
    sim.advance(2e-3).unwrap();
    sim.set_param("G1", "frequency", 5e3).unwrap();
    sim.advance(1e-3).unwrap();
    sim.set_param("C1", "capacitance", 2.2e-6).unwrap();
    sim.advance(1e-3).unwrap();
    let mut edited = sim.netlist();
    edited = edited.with("R9", "resistor", &[5, 0], &[("resistance", 20e3)]);
    sim.set_netlist(&edited).unwrap();
    sim.advance(5e-3).unwrap();
    sim.step_forward().unwrap();
    let (end, end_step, last) = (sim.time(), sim.step_index(), sim.raw_state().clone());

    for back in [1e-7, 4e-4, 5.5e-3, 6.5e-3, 1.0] {
        sim.rewind(back).unwrap();
        assert!(sim.time() < end);
        assert!(!sim.at_head());
        sim.advance_until(end, u64::MAX).unwrap();
        assert_eq!(sim.step_index(), end_step, "after rewinding {back}");
        assert!(sim.raw_state().identical(&last), "after rewinding {back}");
    }
}

#[test]
fn stepping_back_retraces_every_step() {
    let mut sim = Simulation::new(&busy(), Config::default()).unwrap();
    let mut trail = vec![sim.raw_state().clone()];
    for _ in 0..1500 {
        sim.step_forward().unwrap();
        trail.push(sim.raw_state().clone());
    }
    for want in trail.iter().rev().skip(1) {
        assert!(sim.step_back().unwrap());
        assert!(sim.raw_state().identical(want), "step {}", want.step);
        assert_eq!(sim.time(), want.time());
    }
    assert!(!sim.step_back().unwrap(), "there is nothing before the beginning");
    sim.step_forward().unwrap();
    assert!(sim.raw_state().identical(&trail[1]));
}

#[test]
fn seeking_lands_exactly_and_readings_are_continuous_between_steps() {
    let n = Netlist::new().with("G", "function_generator", &[1, 0], &[("frequency", 1e3)]).with(
        "R",
        "resistor",
        &[1, 0],
        &[("resistance", 1e6)],
    );
    let mut sim = Simulation::new(&n, Config::default()).unwrap();
    sim.advance(5e-3).unwrap();
    for t in [4.9e-3, 1.2345e-3, 3.000_001e-3, 0.0, 2.5e-3, 1e-9] {
        sim.seek(t).unwrap();
        assert_eq!(sim.time(), t);
        let want = (std::f64::consts::TAU * 1e3 * t).sin();
        assert!(
            (sim.voltage(1).unwrap() - want).abs() < 2e-4,
            "at {t}: {}",
            sim.voltage(1).unwrap()
        );
    }
}

#[test]
fn seeking_far_ahead_arrives_in_the_same_state_as_playing_there() {
    let mut sim = Simulation::new(&busy(), Config::default()).unwrap();
    sim.push_input("M1", &sound(2000)).unwrap();
    sim.advance(15e-3).unwrap();
    sim.set_param("P1", "position", 0.8).unwrap();
    sim.advance(15e-3).unwrap();
    for time in [4e-3, 14.9e-3, 15.3e-3, 28e-3, 30e-3] {
        sim.seek(2e-3).unwrap();
        sim.advance_until(time, u64::MAX).unwrap();
        let (step, played) = (sim.step_index(), sim.raw_state().clone());
        sim.seek(2e-3).unwrap();
        sim.seek(time).unwrap();
        assert_eq!((sim.time(), sim.step_index()), (time, step));
        assert!(sim.raw_state().identical(&played), "at {time}");
    }
}

#[test]
fn changing_the_past_discards_the_future() {
    let mut sim = Simulation::new(&busy(), Config::default()).unwrap();
    let probe = sim.record_signal(Signal::Voltage { plus: 5, minus: 0 }).unwrap();
    sim.advance(4e-3).unwrap();
    sim.seek(2e-3).unwrap();
    sim.set_param("V1", "voltage", 12.0).unwrap();
    assert!(sim.at_head());
    let (_, end) = sim.history();
    assert!(end < 2.01e-3);
    sim.advance(4e-3).unwrap();
    let mut last = -1.0;
    sim.visit(probe, 0.0, 1.0, |t, _| {
        for &t in t {
            assert!(t > last, "time must keep increasing");
            last = t;
        }
    })
    .unwrap();
    assert!(last >= 6e-3);
}

#[test]
fn a_signal_recorded_late_matches_one_recorded_live() {
    let mut sim = Simulation::new(&busy(), Config::default()).unwrap();
    let live = sim.record_signal(Signal::Voltage { plus: 5, minus: 0 }).unwrap();
    sim.advance(6e-3).unwrap();
    sim.set_param("P1", "position", 0.6).unwrap();
    sim.advance(6e-3).unwrap();
    let late = sim.record_signal(Signal::Voltage { plus: 5, minus: 6 }).unwrap();
    let emitter = sim.record_signal(Signal::Voltage { plus: 6, minus: 0 }).unwrap();
    sim.backfill(late, 0.0, 1.0).unwrap();
    sim.backfill(emitter, 0.0, 1.0).unwrap();
    let get = |id| {
        let mut out = Vec::new();
        sim.visit(id, 0.0, 1.0, |_, v| out.extend_from_slice(v)).unwrap();
        out
    };
    let (a, b, e) = (get(live), get(late), get(emitter));
    assert_eq!(a.len(), b.len());
    for i in 0..a.len() {
        assert!((a[i] - b[i] - e[i]).abs() < 1e-5);
    }
}

#[test]
fn long_history_stays_small_and_reachable() {
    let n = Netlist::new()
        .with("G", "function_generator", &[1, 0], &[("frequency", 50.0)])
        .with("R", "resistor", &[1, 2], &[("resistance", 1e3)])
        .with("C", "capacitor", &[2, 0], &[("capacitance", 1e-6)]);
    let config = Config { max_step: 1e-5, history_bytes: 8 << 20, ..Config::default() };
    let mut sim = Simulation::new(&n, config).unwrap();
    let id = sim.record_signal(Signal::Voltage { plus: 2, minus: 0 }).unwrap();
    sim.advance(20.0).unwrap();
    let (start, end) = sim.history();
    assert!(start > 1.0, "old history must go once memory runs out");
    assert!(end - start > 4.0, "kept {start}..{end}");
    sim.seek(start).unwrap();
    assert_eq!(sim.time(), start);
    sim.seek(0.5 * (start + end)).unwrap();
    let mut out = [(0.0, 0.0); 100];
    sim.envelope(id, start, end, &mut out).unwrap();
    assert!(out.iter().all(|o| o.0 < -0.9 && o.1 > 0.9));
}

/// Dragging a scope probe over a running circuit reloads the netlist again and
/// again. Nothing but the probe's own small load may be noticed.
#[test]
fn moving_a_probe_leaves_the_rest_of_the_circuit_alone() {
    let with_probe = |net| busy().with("CH1", "scope_input", &[net, 0], &[]);
    let start = Config::default();
    let mut plain = Simulation::new(&with_probe(1), start).unwrap();
    let mut moved = Simulation::new(&with_probe(1), start).unwrap();
    let mut worst: f64 = 0.0;
    let mut slowest = std::time::Duration::ZERO;
    for k in 0..40u32 {
        let t = 3e-3 + f64::from(k) * 1e-4;
        let clock = std::time::Instant::now();
        moved.set_netlist(&with_probe([1, 2, 6, 7][k as usize % 4])).unwrap();
        slowest = slowest.max(clock.elapsed());
        plain.advance_until(t, u64::MAX).unwrap();
        moved.advance_until(t, u64::MAX).unwrap();
        // The base sits behind the largest impedances of the circuit.
        worst = worst.max((plain.voltage(4).unwrap() - moved.voltage(4).unwrap()).abs());
        let (a, b) = (plain.state("Q1", "temperature"), moved.state("Q1", "temperature"));
        assert!((a.unwrap() - b.unwrap()).abs() < 0.05);
    }
    println!("largest disturbance {worst} V, slowest edit {slowest:?}");
    assert!(worst < 2e-3, "{worst}");
    assert_eq!(moved.history().0, 0.0);
}

#[test]
fn tolerances_give_every_part_its_own_value_and_replay() {
    let mut n = Netlist::new().with("V", "voltage_source", &[1, 0], &[("voltage", 10.0)]);
    for i in 0..200 {
        let nets = if i % 2 == 0 { [1, 2] } else { [2, 0] };
        n = n.with(&format!("R{i}"), "resistor", &nets, &[("resistance", 1e6)]);
    }
    n = n.with("C", "capacitor", &[2, 0], &[("capacitance", 1e-8)]);
    let mut sim = Simulation::new(&n, Config::default()).unwrap();
    assert_eq!(sim.actual("R7", "resistance").unwrap(), 1e6);
    sim.advance(1e-3).unwrap();
    sim.set_spread(Some(1)).unwrap();
    let of = |sim: &Simulation| -> Vec<f64> {
        (0..200).map(|i| sim.actual(&format!("R{i}"), "resistance").unwrap() / 1e6 - 1.0).collect()
    };
    let first = of(&sim);
    assert!(first.iter().all(|x| x.abs() < 0.050_001));
    let mean = first.iter().sum::<f64>() / 200.0;
    let sigma = (first.iter().map(|x| x * x).sum::<f64>() / 200.0).sqrt();
    assert!(mean.abs() < 0.006 && (0.02..0.03).contains(&sigma), "{mean} {sigma}");

    // Turning a knob keeps the part's error and shows the value one asked for.
    sim.set_param("R3", "resistance", 2e6).unwrap();
    sim.advance(0.05).unwrap();
    let r3 = sim.actual("R3", "resistance").unwrap();
    assert!((r3 / (2e6 * (1.0 + first[3])) - 1.0).abs() < 1e-3);
    assert_eq!(sim.param("R3", "resistance").unwrap(), 2e6);
    assert_eq!(sim.netlist().device("R3").unwrap().params["resistance"], Value::Number(2e6));

    // Other parts do not change when the circuit does; another draw changes all.
    sim.set_netlist(&n.clone().with("RX", "resistor", &[2, 0], &[])).unwrap();
    assert_eq!(of(&sim)[4], first[4]);
    sim.set_spread(Some(2)).unwrap();
    assert!(of(&sim).iter().zip(&first).all(|(a, b)| a != b));
    sim.advance(1e-3).unwrap();
    sim.step_forward().unwrap();
    let (end, last) = (sim.time(), sim.raw_state().clone());
    sim.seek(0.0).unwrap();
    assert_eq!(sim.spread(), None);
    sim.advance_until(end, u64::MAX).unwrap();
    assert!(sim.raw_state().identical(&last));
}

#[test]
fn a_probe_on_a_terminal_keeps_its_past_through_edits() {
    let pin = |device: &str, terminal| Pin { device: device.into(), terminal };
    let n = Netlist::new()
        .with("G", "function_generator", &[5, 0], &[("frequency", 1e3)])
        .with("R", "resistor", &[5, 7], &[])
        .with("C", "capacitor", &[7, 0], &[]);
    let mut sim = Simulation::new(&n, Config { noise: false, ..Config::default() }).unwrap();
    let direct = sim.record_signal(Signal::Between { plus: pin("C", 0), minus: None }).unwrap();
    sim.advance(2e-3).unwrap();
    // The same circuit with its nets numbered anew.
    let renumbered = Netlist::new()
        .with("G", "function_generator", &[1, 0], &[("frequency", 1e3)])
        .with("R", "resistor", &[1, 2], &[])
        .with("C", "capacitor", &[2, 0], &[]);
    sim.set_netlist(&renumbered).unwrap();
    sim.advance(2e-3).unwrap();
    let whole = |sim: &Simulation, id| {
        let mut all = vec![];
        sim.visit(id, 0.0, 4e-3, |_, v| all.extend(v.iter().map(|v| v.to_bits()))).unwrap();
        all
    };

    // One filled in afterwards, and one that catches up while time passes again.
    let across = Signal::Between { plus: pin("R", 1), minus: Some(pin("C", 1)) };
    let late = sim.record_signal(across).unwrap();
    sim.backfill(late, 0.0, 4e-3).unwrap();
    assert_eq!(whole(&sim, late), whole(&sim, direct));
    sim.seek(0.0).unwrap();
    let voltage = sim.record_signal(Signal::State { device: "C".into(), state: "voltage".into() });
    let voltage = voltage.unwrap();
    sim.advance(4e-3).unwrap();
    let mut out = [(0.0, 0.0); 40];
    sim.envelope(voltage, 1e-5, 3.9e-3, &mut out).unwrap();
    assert!(out.iter().all(|(low, high)| low.is_finite() && high.is_finite()));
    assert!(sim.record_signal(Signal::Between { plus: pin("C", 2), minus: None }).is_err());
}

#[test]
fn a_wire_connected_while_running_ends_like_a_fresh_start() {
    // A 12 V source, a divider, a zener and a capacitor, with some ends still loose. Nets are
    // numbered anew at every edit, as the bench does it.
    let circuit = |zener_end: u32, numbers: [u32; 2], load: Option<f64>| {
        let [supply, node] = numbers;
        let mut n = Netlist::new()
            .with("V1", "voltage_source", &[supply, 0], &[("voltage", 12.0)])
            .with("R1", "resistor", &[supply, node], &[("resistance", 470.0)])
            .with("R2", "resistor", &[node, 0], &[("resistance", 1e3)])
            .with("D1", "zener", &[zener_end, node], &[])
            .with("C1", "capacitor", &[node, zener_end], &[("capacitance", 1e-6)]);
        if let Some(ohms) = load {
            n = n.with("RL", "resistor", &[node, 0], &[("resistance", ohms)]);
        }
        n
    };
    let stages = [
        circuit(3, [1, 2], None),
        circuit(0, [1, 2], None),
        circuit(0, [2, 1], Some(2.2e3)),
        circuit(1, [2, 3], None),
        circuit(2, [3, 1], Some(4.7e3)),
        circuit(0, [1, 2], None),
    ];
    let settings = Config { noise: false, ..Config::live(48_000.0, 4) };
    let mut running = Simulation::new(&stages[0], settings).unwrap();
    running.advance(0.05).unwrap();
    for (k, stage) in stages.iter().enumerate().skip(1) {
        running.set_netlist(stage).unwrap();
        assert_eq!(running.voltage(0).unwrap(), 0.0);
        running.advance(0.1).unwrap();
        let mut fresh = Simulation::new(stage, settings).unwrap();
        fresh.advance(0.1).unwrap();
        assert!(running.failures().is_empty(), "stage {k}: {:?}", running.failures());
        assert_eq!(running.voltage(0).unwrap(), 0.0);
        for terminal in 0..2 {
            for device in ["V1", "R1", "R2"] {
                let net = stage.device(device).unwrap().nets[terminal];
                let [a, b] = [&running, &fresh].map(|s| s.voltage(net).unwrap());
                assert!((a - b).abs() < 0.02, "stage {k}, {device}.{terminal}: {a} V, not {b} V");
            }
        }
    }
}

#[test]
fn a_fresh_transistor_works_beside_one_that_is_still_shorted() {
    let n = Netlist::new()
        .with("VP", "voltage_source", &[1, 0], &[("voltage", 12.0)])
        .with("VN", "voltage_source", &[0, 2], &[("voltage", 12.0)])
        .with("G", "function_generator", &[3, 0], &[("frequency", 1e3), ("amplitude", 4.0)])
        .with_part("Q1", "npn", "2N3904", &[1, 3, 4], &[])
        .with_part("Q2", "pnp", "2N3906", &[2, 3, 4], &[])
        .with("LS", "speaker", &[4, 0], &[]);
    let mut sim = Simulation::new(&n, Config::live(48_000.0, 4)).unwrap();
    // Both burn, and then get very hot as they short the supplies, until they melt open.
    while sim.failures().len() < 2 {
        sim.advance(1e-3).unwrap();
        assert!(sim.time() < 10.0);
    }
    while sim.state("Q1", "temperature").unwrap() < 250.0 {
        sim.advance(1e-3).unwrap();
        assert!(sim.time() < 10.0);
    }
    for part in ["Q1", "Q2"] {
        assert!(sim.current(part, 0).unwrap().abs() > 1.0, "{part} is not shorted");
    }
    sim.repair("Q1").unwrap();
    assert!((sim.state("Q1", "temperature").unwrap() - 25.0).abs() < 1.0);
    sim.repair("Q2").unwrap();
    sim.advance(0.05).unwrap();
    assert!(sim.failures().is_empty());
}
