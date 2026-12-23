//! What the tester makes of parts whose values are known.

use bench_engine::{Condition, Config, Netlist, Simulation};
use bench_tester::{Finding, Report, Request, test};

const ANY: [Option<u32>; 3] = [Some(1), Some(2), Some(3)];

fn run(netlist: Netlist) -> Report {
    test(&Request { netlist, contacts: ANY }, &Condition::default())
}
fn find(netlist: Netlist) -> Finding {
    run(netlist).finding
}
fn close(value: f64, expected: f64, share: f64) {
    assert!((value - expected).abs() <= share * expected.abs(), "{value} is not {expected}");
}

#[test]
fn an_empty_socket_is_unknown() {
    assert_eq!(find(Netlist::new()), Finding::Unknown);
}

#[test]
fn resistors_from_a_tenth_of_an_ohm_to_fifty_megohms() {
    for ohms in [0.1, 4.7, 100.0, 2200.0, 47e3, 1e6, 33e6] {
        let found = find(Netlist::new().with("R1", "resistor", &[3, 1], &[("resistance", ohms)]));
        let Finding::Resistors { resistors } = found else { panic!("{ohms} Ω is {found:?}") };
        assert_eq!((resistors.len(), resistors[0].contacts), (1, [1, 3]));
        close(resistors[0].ohms, ohms, 0.02);
    }
    let huge = Netlist::new().with("R1", "resistor", &[1, 2], &[("resistance", 100e6)]);
    assert_eq!(find(huge), Finding::Unknown);
}

#[test]
fn a_potentiometer_is_two_resistors() {
    let pot = [("resistance", 10e3), ("position", 0.3)];
    let found = find(Netlist::new().with("P1", "potentiometer", &[1, 2, 3], &pot));
    let Finding::Resistors { resistors } = found else { panic!("{found:?}") };
    assert_eq!(resistors.iter().map(|r| r.contacts).collect::<Vec<_>>(), [[1, 2], [2, 3]]);
    close(resistors[0].ohms, 3e3, 0.02);
    close(resistors[1].ohms, 7e3, 0.02);
}

#[test]
fn capacitors_from_picofarads_to_a_tenth_of_a_farad() {
    for farads in [47e-12, 1e-9, 100e-9, 2.2e-6, 100e-6, 4.7e-3, 0.1] {
        let values = [("capacitance", farads), ("esr", 0.5)];
        let found = find(Netlist::new().with("C1", "capacitor", &[2, 3], &values));
        let Finding::Capacitor { contacts, farads: measured, esr } = found else {
            panic!("{farads} F is {found:?}")
        };
        assert_eq!(contacts, [2, 3]);
        close(measured, farads, 0.03);
        assert_eq!(esr.is_some(), farads > 20e-9);
        if let Some(esr) = esr {
            close(esr, 0.5, 0.1);
        }
    }
    let tiny = Netlist::new().with("C1", "capacitor", &[2, 3], &[("capacitance", 10e-12)]);
    assert_eq!(find(tiny), Finding::Unknown);
}

#[test]
fn an_electrolytic_capacitor_either_way_round() {
    for nets in [[1, 2], [2, 1]] {
        let values = [("capacitance", 470e-6)];
        let report = run(Netlist::new().with("C1", "electrolytic_capacitor", &nets, &values));
        let Finding::Capacitor { farads, .. } = report.finding else { panic!("{report:?}") };
        close(farads, 470e-6, 0.03);
        assert!(report.seconds > 1.8);
    }
}

#[test]
fn inductors_with_their_resistance() {
    for (henries, ohms) in [(22e-6, 0.3), (1e-3, 2.0), (0.1, 60.0), (4.0, 400.0)] {
        let values = [("inductance", henries), ("resistance", ohms)];
        let found = find(Netlist::new().with("L1", "inductor", &[1, 3], &values));
        let Finding::Inductor { contacts, henries: measured, ohms: series } = found else {
            panic!("{henries} H is {found:?}")
        };
        assert_eq!(contacts, [1, 3]);
        close(measured, henries, 0.05);
        close(series, ohms, 0.05);
    }
}

#[test]
fn diodes_with_their_direction() {
    for (model, preset, low, high) in [
        ("diode", "1N4148", 0.6, 0.85),
        ("diode", "1N4007", 0.55, 0.8),
        ("diode", "1N5819", 0.12, 0.35),
    ] {
        let found = find(Netlist::new().with_part("D1", model, preset, &[3, 2], &[]));
        let Finding::Diodes { diodes } = &found else { panic!("{preset} is {found:?}") };
        assert_eq!(diodes.len(), 1, "{preset} is {found:?}");
        assert_eq!((diodes[0].anode, diodes[0].cathode), (3, 2));
        assert!((low..high).contains(&diodes[0].volts), "{preset} is {found:?}");
        assert!(diodes[0].farads > 1e-12, "{preset} is {found:?}");
    }
    let found = find(Netlist::new().with("D1", "led", &[1, 2], &[]));
    let Finding::Diodes { diodes } = &found else { panic!("{found:?}") };
    assert!(diodes.len() == 1 && diodes[0].volts > 1.6, "{found:?}");
}

#[test]
fn two_diodes_in_series_are_not_three() {
    let two = Netlist::new().with_part("D1", "diode", "1N4148", &[1, 2], &[]).with_part(
        "D2",
        "diode",
        "1N4148",
        &[2, 3],
        &[],
    );
    let Finding::Diodes { diodes } = find(two) else { panic!() };
    let ways: Vec<_> = diodes.iter().map(|d| (d.anode, d.cathode)).collect();
    assert_eq!(ways, [(1, 2), (2, 3)]);
}

#[test]
fn bipolar_transistors_with_their_pins() {
    // Terminals of the model: collector, base, emitter.
    for (model, preset, nets) in [
        ("npn", "2N3904", [3, 2, 1]),
        ("npn", "BC547B", [1, 2, 3]),
        ("pnp", "2N3906", [3, 2, 1]),
        ("pnp", "2N3906", [2, 1, 3]),
    ] {
        let found = find(Netlist::new().with_part("Q1", model, preset, &nets, &[]));
        let Finding::Bipolar { npn, base, collector, emitter, gain, volts } = found else {
            panic!("{preset} is {found:?}")
        };
        assert_eq!(npn, model == "npn");
        assert_eq!([collector, base, emitter].map(u32::from), nets, "{preset}");
        assert!((80.0..500.0).contains(&gain), "{preset} has {gain}");
        assert!((0.6..0.9).contains(&volts), "{preset} has {volts}");
    }
}

#[test]
fn mosfets_with_threshold_and_diode() {
    for (model, preset, nets) in [("nmos", "2N7000", [3, 2, 1]), ("nmos", "IRF540N", [2, 1, 3])] {
        let found = find(Netlist::new().with_part("Q1", model, preset, &nets, &[]));
        let Finding::Mosfet { n_channel, gate, drain, source, threshold, farads, diode } = found
        else {
            panic!("{preset} is {found:?}")
        };
        assert!(n_channel);
        assert_eq!([drain, gate, source].map(u32::from), nets, "{preset}");
        assert!((1.0..4.5).contains(&threshold), "{preset} has {threshold}");
        assert!(farads > 10e-12, "{preset} has {farads}");
        assert!(diode.is_some_and(|volts| (0.3..1.0).contains(&volts)), "{preset} has {diode:?}");
    }
    let found = find(Netlist::new().with("Q1", "pmos", &[1, 2, 3], &[]));
    let Finding::Mosfet { n_channel, threshold, .. } = found else { panic!("{found:?}") };
    assert!(!n_channel && threshold < 0.0);
}

#[test]
fn jfets_by_their_gate() {
    for (model, is_n) in [("njfet", true), ("pjfet", false)] {
        let found = find(Netlist::new().with("Q1", model, &[1, 3, 2], &[]));
        let Finding::Jfet { n_channel, gate, amps, gate_volts, .. } = found else {
            panic!("{model} is {found:?}")
        };
        assert_eq!((n_channel, gate), (is_n, 3));
        assert!(amps > 20e-6);
        assert_eq!(gate_volts < 0.0, is_n);
    }
}

#[test]
fn a_battery_stops_the_test() {
    let found = find(Netlist::new().with("B1", "voltage_source", &[2, 1], &[("voltage", 1.5)]));
    let Finding::Cell { plus, minus, volts } = found else { panic!("{found:?}") };
    assert_eq!((plus, minus), (2, 1));
    close(volts, 1.5, 0.01);
}

#[test]
fn the_rest_of_a_circuit_fools_it() {
    // Two resistors side by side can only be measured as one, also through the bench's ground.
    let netlist = Netlist::new()
        .with("R1", "resistor", &[1, 0], &[("resistance", 1e3)])
        .with("R2", "resistor", &[0, 1], &[("resistance", 1e3)])
        .with("R3", "resistor", &[7, 8], &[("resistance", 5.0)]);
    let request = Request { netlist, contacts: [Some(1), Some(0), None] };
    let report = test(&request, &Condition::default());
    let Finding::Resistors { resistors } = report.finding else { panic!() };
    assert_eq!(resistors.len(), 1);
    close(resistors[0].ohms, 500.0, 0.02);
}

#[test]
fn a_burnt_part_is_no_longer_what_it_was() {
    // 5 V straight across an LED on the bench.
    let bench = Netlist::new().with("V1", "voltage_source", &[5, 0], &[("voltage", 5.0)]).with(
        "D1",
        "led",
        &[5, 0],
        &[],
    );
    let mut sim = Simulation::new(&bench, Config::default()).unwrap();
    sim.advance_until(5.0, 10_000_000).unwrap();
    assert_eq!(sim.failures().len(), 1);
    let alone = Netlist::new().with("D1", "led", &[1, 2], &[]);
    let request = Request { netlist: alone, contacts: [Some(1), Some(2), None] };
    assert!(matches!(test(&request, &Condition::default()).finding, Finding::Diodes { .. }));
    assert!(!matches!(test(&request, &sim.condition()).finding, Finding::Diodes { .. }));
}

#[test]
fn a_zener_diode_below_the_supply_conducts_both_ways() {
    for (preset, breakdown) in [("BZX55C2V7", 2.7), ("BZX55C3V9", 3.9)] {
        let found = find(Netlist::new().with_part("D1", "zener", preset, &[1, 2], &[]));
        let Finding::Diodes { diodes } = &found else { panic!("{preset} is {found:?}") };
        let ways: Vec<_> = diodes.iter().map(|d| (d.anode, d.cathode)).collect();
        assert_eq!(ways, [(1, 2), (2, 1)], "{preset} is {found:?}");
        close(diodes[1].volts, breakdown, 0.15);
    }
}
