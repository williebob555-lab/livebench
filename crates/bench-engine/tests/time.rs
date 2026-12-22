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
