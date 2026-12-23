//! Digital parts: every chip against its truth table, and next to analog ones.

use bench_engine::*;

fn quiet() -> Config {
    Config { noise: false, fragile: false, ..Config::default() }
}

/// A chip with a lever on every input, or a wire from another circuit.
struct Rig {
    sim: Simulation,
    model: &'static ModelSpec,
}

impl Rig {
    fn new(name: &str) -> Rig {
        let model = models().find(|m| m.name == name).unwrap();
        let mut n = Netlist::new().with("GND", "ground", &[0], &[]).with(
            "V",
            "voltage_source",
            &[1, 0],
            &[("voltage", 5.0)],
        );
        let nets: Vec<Net> = model
            .terminals
            .iter()
            .enumerate()
            .map(|(i, t)| match t.role {
                Role::Ground => 0,
                Role::Supply => 1,
                _ => 10 + i as Net,
            })
            .collect();
        for (t, &net) in model.terminals.iter().zip(&nets) {
            match t.role {
                Role::Input => {
                    n = n.with(t.name, "logic_toggle", &[net, 0], &[]);
                }
                // Something weak that an output can overrule.
                Role::Both => {
                    n = n.with(t.name, "logic_toggle", &[net, 0], &[("output_resistance", 1e5)]);
                }
                // Halfway between high and low while nothing drives it.
                Role::Output => {
                    n = n
                        .with(
                            &format!("U{}", t.name),
                            "resistor",
                            &[1, net],
                            &[("resistance", 1e5)],
                        )
                        .with(
                            &format!("D{}", t.name),
                            "resistor",
                            &[net, 0],
                            &[("resistance", 1e5)],
                        );
                }
                _ => {}
            }
        }
        let sim = Simulation::new(&n.with("X", name, &nets, &[]), quiet()).unwrap();
        let mut rig = Rig { sim, model };
        rig.wait();
        rig
    }
    fn wait(&mut self) {
        self.sim.advance(20e-6).unwrap();
    }
    fn set(&mut self, name: &str, high: bool) {
        self.sim.set_param(name, "level", f64::from(u8::from(high))).unwrap();
        self.wait();
    }
    /// Sets several inputs, given as the bits of a number.
    fn number(&mut self, names: &[&str], value: u32) {
        for (k, n) in names.iter().enumerate() {
            self.set(n, value >> k & 1 == 1);
        }
    }
    fn pulse(&mut self, clock: &str) {
        self.set(clock, true);
        self.set(clock, false);
    }
    /// 1 or 0, or 2 if nothing drives it.
    fn get(&self, name: &str) -> u32 {
        let i = self.model.terminals.iter().position(|t| t.name == name).unwrap();
        match self.sim.voltage(10 + i as Net).unwrap() {
            v if v > 4.5 => 1,
            v if v < 0.5 => 0,
            _ => 2,
        }
    }
    fn read(&self, names: &[&str]) -> u32 {
        names
            .iter()
            .enumerate()
            .map(|(k, n)| {
                let v = self.get(n);
                assert!(v < 2, "{n} of {} is not driven", self.model.name);
                v << k
            })
            .sum()
    }
}

#[test]
fn gates_follow_their_truth_tables() {
    type Gate = fn(u32, u32) -> bool;
    let nand: Gate = |x, w| x != (1 << w) - 1;
    let nor: Gate = |x, _| x == 0;
    let and: Gate = |x, w| x == (1 << w) - 1;
    let or: Gate = |x, _| x != 0;
    let chips: [(&str, u32, Gate); 11] = [
        ("74HC00", 4, nand),
        ("74HC02", 4, nor),
        ("74HC04", 6, nor),
        ("74HC08", 4, and),
        ("74HC10", 3, nand),
        ("74HC14", 6, nor),
        ("74HC21", 2, and),
        ("74HC30", 1, nand),
        ("74HC32", 4, or),
        ("74HC132", 4, nand),
        ("74HC05", 6, nor),
    ];
    for (name, count, gate) in chips {
        let mut rig = Rig::new(name);
        for g in 1..=count {
            let own = move |t: &&Terminal| count == 1 || t.name.starts_with(&g.to_string());
            let pick = |role| {
                rig.model
                    .terminals
                    .iter()
                    .filter(own)
                    .filter(move |t| t.role == role)
                    .map(|t| t.name)
            };
            let inputs: Vec<&str> = pick(Role::Input).collect();
            let output = pick(Role::Output).next().unwrap();
            let width = inputs.len() as u32;
            for x in 0..1 << width {
                rig.number(&inputs, x);
                // The 74HC05 lets go instead of pulling up.
                let high = if name == "74HC05" { 2 } else { 1 };
                let want = if gate(x, width) { high } else { 0 };
                assert_eq!(rig.get(output), want, "{name}, {output} at {x:b}");
            }
        }
    }
    let singles: [(&str, [u32; 4]); 6] = [
        ("gate_and", [0, 0, 0, 1]),
        ("gate_or", [0, 1, 1, 1]),
        ("gate_nand", [1, 1, 1, 0]),
        ("gate_nor", [1, 0, 0, 0]),
        ("gate_xor", [0, 1, 1, 0]),
        ("gate_xnor", [1, 0, 0, 1]),
    ];
    for (name, want) in singles {
        let mut rig = Rig::new(name);
        for x in 0..4 {
            rig.number(&["a", "b"], x);
            assert_eq!(rig.get("y"), want[x as usize], "{name} at {x:b}");
        }
    }
    for (name, invert) in [("gate_not", true), ("gate_buffer", false)] {
        let mut rig = Rig::new(name);
        for high in [false, true, false] {
            rig.set("a", high);
            assert_eq!(rig.get("y") == 1, high != invert, "{name}");
        }
    }
}

#[test]
fn flip_flops_and_registers_remember() {
    let mut r = Rig::new("74HC74");
    r.number(&["/1clr", "/1pre", "/2clr", "/2pre"], 0b1101);
    r.set("/1pre", true);
    r.set("/1clr", false);
    assert_eq!(r.read(&["1q", "/1q"]), 0b10);
    r.set("/1clr", true);
    r.set("1d", true);
    assert_eq!(r.read(&["1q", "/1q"]), 0b10, "before the clock");
    r.set("1clk", true);
    assert_eq!(r.read(&["1q", "/1q"]), 0b01);
    r.set("1d", false);
    r.set("1clk", false);
    assert_eq!(r.read(&["1q", "/1q"]), 0b01, "only a rise counts");
    r.set("/2pre", false);
    assert_eq!(r.read(&["2q", "/2q"]), 0b01);

    for (name, width) in [("74HC174", 6), ("74HC273", 8)] {
        let mut r = Rig::new(name);
        let d: Vec<String> = (1..=width).map(|k| format!("{k}d")).collect();
        let q: Vec<String> = (1..=width).map(|k| format!("{k}q")).collect();
        let (d, q): (Vec<&str>, Vec<&str>) =
            (d.iter().map(|s| &**s).collect(), q.iter().map(|s| &**s).collect());
        assert_eq!(r.read(&q), 0, "cleared");
        r.set("/clr", true);
        for x in [0b0010_0101, 0b0001_1010] {
            r.number(&d, x);
            r.pulse("clk");
            assert_eq!(r.read(&q), x, "{name}");
        }
        r.set("/clr", false);
        assert_eq!(r.read(&q), 0, "{name}");
    }

    let d = ["1d", "2d", "3d", "4d", "5d", "6d", "7d", "8d"];
    let q = ["1q", "2q", "3q", "4q", "5q", "6q", "7q", "8q"];
    for name in ["74HC373", "74HC573", "74HC374", "74HC574"] {
        let mut r = Rig::new(name);
        let clock = if name.contains("73") { "le" } else { "clk" };
        for x in [0xA5, 0x3C] {
            r.number(&d, x);
            r.pulse(clock);
            r.number(&d, !x & 0xFF);
            assert_eq!(r.read(&q), x, "{name}");
        }
        if clock == "le" {
            r.set("le", true);
            r.number(&d, 0x0F);
            assert_eq!(r.read(&q), 0x0F, "{name} is transparent");
        }
        r.set("/oe", true);
        assert_eq!(r.get("1q"), 2, "{name} lets go");
        r.set("/oe", false);
        assert!(r.get("1q") < 2);
    }
}

#[test]
fn counters_count() {
    let mut r = Rig::new("74HC163");
    let q = ["qa", "qb", "qc", "qd"];
    r.set("clk", true);
    assert_eq!(r.read(&q), 0, "cleared by the clock");
    r.set("clk", false);
    r.number(&["/clr", "/load", "enp", "ent"], 0b1111);
    for k in 1..=20 {
        r.pulse("clk");
        assert_eq!(r.read(&q), k % 16);
        assert_eq!(r.get("rco"), u32::from(k == 15));
    }
    r.set("enp", false);
    r.pulse("clk");
    assert_eq!(r.read(&q), 4, "stands still");
    r.number(&["a", "b", "c", "d"], 11);
    r.set("/load", false);
    assert_eq!(r.read(&q), 4, "waits for the clock");
    r.pulse("clk");
    assert_eq!(r.read(&q), 11);

    let mut r = Rig::new("74HC393");
    let q = ["2qa", "2qb", "2qc", "2qd"];
    r.set("2clr", true);
    r.set("2clr", false);
    for k in 1..=17 {
        r.set("2clk", true);
        assert_eq!(r.read(&q), (k - 1) % 16, "counts on the fall");
        r.set("2clk", false);
        assert_eq!(r.read(&q), k % 16);
    }
}

#[test]
fn shift_registers_shift() {
    let out = ["qa", "qb", "qc", "qd", "qe", "qf", "qg", "qh"];
    let mut r = Rig::new("74HC164");
    r.set("/clr", true);
    r.set("b", true);
    for k in (0..8).rev() {
        r.set("a", 0xB1 >> k & 1 == 1);
        r.pulse("clk");
    }
    assert_eq!(r.read(&out), 0xB1);

    let mut r = Rig::new("74HC165");
    r.number(&["a", "b", "c", "d", "e", "f", "g", "h"], 0b1010_0110);
    r.set("sh/ld", true);
    for k in (0..8).rev() {
        assert_eq!(r.get("qh"), 0b1010_0110 >> k & 1);
        assert_eq!(r.get("/qh"), 1 - r.get("qh"));
        r.pulse("clk");
    }

    let mut r = Rig::new("74HC595");
    r.set("/srclr", true);
    for k in (0..8).rev() {
        r.set("ser", 0x9C >> k & 1 == 1);
        r.pulse("srclk");
    }
    r.pulse("rclk");
    assert_eq!(r.read(&out), 0x9C);
    assert_eq!(r.get("qh'"), 1);
    r.pulse("srclk");
    assert_eq!(r.read(&out), 0x9C, "shown only when asked");
    r.set("/oe", true);
    assert_eq!(r.get("qa"), 2);
    assert_eq!(r.get("qh'"), 0, "always works");
}

#[test]
fn decoders_and_switches_pick() {
    let mut r = Rig::new("74HC138");
    let y = ["/y0", "/y1", "/y2", "/y3", "/y4", "/y5", "/y6", "/y7"];
    assert_eq!(r.read(&y), 0xFF, "off without g1");
    r.set("g1", true);
    for x in 0..8 {
        r.number(&["a", "b", "c"], x);
        assert_eq!(r.read(&y), 0xFF ^ 1 << x);
    }
    r.set("/g2b", true);
    assert_eq!(r.read(&y), 0xFF);

    let mut r = Rig::new("74HC139");
    r.set("/1g", true);
    for x in 0..4 {
        r.number(&["2a", "2b"], x);
        assert_eq!(r.read(&["/2y0", "/2y1", "/2y2", "/2y3"]), 0xF ^ 1 << x);
        assert_eq!(r.read(&["/1y0", "/1y1", "/1y2", "/1y3"]), 0xF);
    }

    let mut r = Rig::new("74HC157");
    r.number(&["1a", "2a", "3a", "4a"], 0b0110);
    r.number(&["1b", "2b", "3b", "4b"], 0b0011);
    let y = ["1y", "2y", "3y", "4y"];
    assert_eq!(r.read(&y), 0b0110);
    r.set("s", true);
    assert_eq!(r.read(&y), 0b0011);
    r.set("/g", true);
    assert_eq!(r.read(&y), 0);
}

#[test]
fn buffers_let_go() {
    for (name, works) in [("74HC125", false), ("74HC126", true)] {
        let mut r = Rig::new(name);
        for k in 1..=4 {
            let enable = if works { format!("{k}oe") } else { format!("/{k}oe") };
            r.set(&format!("{k}a"), true);
            r.set(&enable, works);
            assert_eq!(r.get(&format!("{k}y")), 1, "{name}");
            r.set(&enable, !works);
            assert_eq!(r.get(&format!("{k}y")), 2, "{name}");
        }
    }
    let mut r = Rig::new("74HC244");
    r.number(&["1a1", "1a2", "1a3", "1a4"], 0b1001);
    r.number(&["2a1", "2a2", "2a3", "2a4"], 0b0101);
    assert_eq!(r.read(&["1y1", "1y2", "1y3", "1y4"]), 0b1001);
    assert_eq!(r.read(&["2y1", "2y2", "2y3", "2y4"]), 0b0101);
    r.set("/2oe", true);
    assert_eq!((r.get("1y1"), r.get("2y1")), (1, 2));

    let mut r = Rig::new("74HC245");
    let a = ["a1", "a2", "a3", "a4", "a5", "a6", "a7", "a8"];
    let b = ["b1", "b2", "b3", "b4", "b5", "b6", "b7", "b8"];
    r.set("/oe", true);
    r.number(&a, 0x5A);
    r.number(&b, 0xC3);
    r.set("dir", true);
    r.set("/oe", false);
    assert_eq!(r.read(&b), 0x5A, "from A to B");
    r.set("/oe", true);
    r.set("dir", false);
    r.set("/oe", false);
    assert_eq!(r.read(&a), 0xC3, "from B to A");
}

fn supply() -> Netlist {
    Netlist::new().with("GND", "ground", &[0], &[]).with(
        "V",
        "voltage_source",
        &[1, 0],
        &[("voltage", 5.0)],
    )
}

/// Moments at which a net crosses 2.5 V upwards.
fn rises(sim: &Simulation, id: SignalId, from: f64, to: f64) -> Vec<f64> {
    let mut found = Vec::new();
    let mut last: Option<(f64, f32)> = None;
    sim.visit(id, from, to, |t, v| {
        for (&t, &v) in t.iter().zip(v) {
            if last.is_some_and(|(_, l)| l < 2.5 && v >= 2.5) {
                found.push(t);
            }
            last = Some((t, v));
        }
    })
    .unwrap();
    found
}

#[test]
fn a_schmitt_trigger_oscillates_at_its_textbook_frequency() {
    let n = supply()
        .with("R", "resistor", &[2, 3], &[("resistance", 10e3)])
        .with("C", "capacitor", &[2, 0], &[("capacitance", 100e-9), ("esr", 0.0)])
        .with_part("U", "gate_not", "74HC Schmitt", &[2, 3, 1, 0], &[]);
    for config in [quiet(), Config { noise: false, ..Config::live(48e3, 2) }] {
        let mut sim = Simulation::new(&n, config).unwrap();
        let id = sim.record_signal(Signal::Voltage { plus: 3, minus: 0 }).unwrap();
        sim.advance(50e-3).unwrap();
        let t = rises(&sim, id, 5e-3, 50e-3);
        let f = (t.len() - 1) as f64 / (t[t.len() - 1] - t[0]);
        let want = 1.0 / (1e-3 * ((0.69f64 / 0.47).ln() + (0.53f64 / 0.31).ln()));
        assert!((f / want - 1.0).abs() < 0.01, "{f:.1} Hz instead of {want:.1}");
    }
}

#[test]
fn a_latch_of_two_nands_makes_up_its_mind() {
    for id in ["U1", "U2", "IC7"] {
        let n = supply()
            .with("S", "logic_toggle", &[2, 0], &[("level", 1.0)])
            .with("R", "logic_toggle", &[3, 0], &[("level", 1.0)])
            .with(id, "74HC00", &[2, 5, 4, 3, 4, 5, 0, 8, 0, 0, 11, 0, 0, 1], &[]);
        let mut sim = Simulation::new(&n, quiet()).unwrap();
        sim.advance(1e-3).unwrap();
        let (q, p) = (sim.voltage(4).unwrap(), sim.voltage(5).unwrap());
        assert!((q - p).abs() > 4.5, "{q} {p}");
        for (lever, high) in [("S", true), ("R", false), ("S", true)] {
            sim.set_param(lever, "level", 0.0).unwrap();
            sim.advance(50e-6).unwrap();
            sim.set_param(lever, "level", 1.0).unwrap();
            sim.advance(50e-6).unwrap();
            assert_eq!(sim.voltage(4).unwrap() > 2.5, high);
        }
    }
}

#[test]
fn a_ring_of_gates_cannot_stop_time() {
    let n = supply().with("U", "74HC04", &[2, 3, 3, 4, 4, 2, 0, 9, 0, 10, 0, 11, 0, 1], &[]);
    let mut sim = Simulation::new(&n, quiet()).unwrap();
    let steps = sim.advance(20e-3).unwrap().steps;
    println!("{steps} steps for a ring");
    assert!(steps < 100_000);
}

#[test]
fn outputs_sag_like_real_ones() {
    // Without a resistor, an output lights an LED with far more than it is made for.
    let bare = supply().with("U", "gate_buffer", &[1, 2, 1, 0], &[]).with_part(
        "D",
        "led",
        "red",
        &[2, 0],
        &[],
    );
    let mut sim = Simulation::new(&bare, quiet()).unwrap();
    sim.advance(5e-3).unwrap();
    let (v, i) = (sim.voltage(2).unwrap(), sim.current("D", 0).unwrap());
    println!("LED on an output: {v:.2} V, {:.1} mA", i * 1e3);
    assert!((1.8..2.5).contains(&v) && (35e-3..65e-3).contains(&i));
    // 4 mA at 4.5 V: the data sheet promises at least 3.98 V, typically 4.3 V.
    let n = supply().with("U", "gate_buffer", &[1, 2, 1, 0], &[]).with(
        "I",
        "current_source",
        &[2, 0],
        &[("current", 4e-3)],
    );
    let mut sim = Simulation::new(&n, quiet()).unwrap();
    sim.set_param("V", "voltage", 4.5).unwrap();
    sim.advance(40e-3).unwrap();
    let v = sim.voltage(2).unwrap();
    assert!((4.25..4.4).contains(&v), "{v}");
}

#[test]
fn a_button_bounces_and_a_counter_counts_every_bounce() {
    let n = supply()
        .with("R", "resistor", &[1, 2], &[("resistance", 10e3)])
        .with("B", "push_button", &[2, 0], &[])
        .with("CLR", "logic_toggle", &[3, 0], &[("level", 1.0)])
        .with("U", "74HC393", &[2, 3, 4, 5, 6, 7, 0, 21, 22, 23, 24, 0, 0, 1], &[]);
    let mut sim = Simulation::new(&n, quiet()).unwrap();
    sim.advance(1e-3).unwrap();
    sim.set_param("CLR", "level", 0.0).unwrap();
    sim.advance(1e-3).unwrap();
    let mut counted = 0;
    for _ in 0..3 {
        for pressed in [1.0, 0.0] {
            sim.set_param("B", "pressed", pressed).unwrap();
            sim.advance(20e-3).unwrap();
            assert_eq!(sim.voltage(2).unwrap() < 1.0, pressed == 1.0);
        }
        let now: u32 = (0..4).map(|k| u32::from(sim.voltage(4 + k).unwrap() > 2.5) << k).sum();
        let new = (now + 16 - counted) % 16;
        println!("counted {new} for one press");
        assert!(new > 1, "{new}");
        counted = now;
    }
}

#[test]
fn a_clock_keeps_time_and_gives_single_pulses() {
    let n = supply()
        .with("CLK", "logic_clock", &[2, 0], &[("frequency", 3e3), ("duty", 0.25)])
        .with("RL", "resistor", &[2, 0], &[("resistance", 10e3)]);
    let mut sim = Simulation::new(&n, quiet()).unwrap();
    let id = sim.record_signal(Signal::Voltage { plus: 2, minus: 0 }).unwrap();
    sim.advance(20e-3).unwrap();
    let t = rises(&sim, id, 1e-4, 20e-3);
    for w in t.windows(2) {
        assert!((w[1] - w[0] - 1.0 / 3e3).abs() < 1e-7, "{}", w[1] - w[0]);
    }
    sim.set_param("CLK", "running", 0.0).unwrap();
    sim.advance(5e-3).unwrap();
    let from = sim.time();
    sim.set_param("CLK", "pulses", 3.0).unwrap();
    sim.advance(5e-3).unwrap();
    assert_eq!(rises(&sim, id, from, sim.time()).len(), 3);
    assert!(sim.voltage(2).unwrap() < 0.1);
}

#[test]
fn a_floating_input_misbehaves_and_is_reported() {
    let n = supply().with("U", "gate_not", &[2, 3, 1, 0], &[]).with(
        "R",
        "resistor",
        &[3, 0],
        &[("resistance", 10e3)],
    );
    let mut sim = Simulation::new(&n, quiet()).unwrap();
    let id = sim.record_signal(Signal::Voltage { plus: 3, minus: 0 }).unwrap();
    sim.advance(0.5).unwrap();
    assert_eq!(sim.state("U", "floating_inputs").unwrap(), 1.0);
    let flips = rises(&sim, id, 0.0, 0.5).len();
    assert!(flips > 5, "{flips}");
    let calm = n.with("PULL", "resistor", &[2, 0], &[("resistance", 100e3)]);
    let mut sim = Simulation::new(&calm, quiet()).unwrap();
    let id = sim.record_signal(Signal::Voltage { plus: 3, minus: 0 }).unwrap();
    sim.advance(0.1).unwrap();
    assert_eq!(sim.state("U", "floating_inputs").unwrap(), 0.0);
    assert_eq!(rises(&sim, id, 1e-3, 0.1).len(), 0);
}

#[test]
fn digital_circuits_replay_bit_for_bit() {
    let n = supply()
        .with("CLK", "logic_clock", &[2, 0], &[("frequency", 1234.0)])
        .with("B", "push_button", &[3, 0], &[])
        .with("RB", "resistor", &[1, 3], &[("resistance", 10e3)])
        .with("U", "74HC163", &[3, 2, 0, 0, 0, 0, 1, 0, 1, 1, 14, 13, 12, 11, 15, 1], &[])
        .with("R", "resistor", &[11, 20], &[("resistance", 1e3)])
        .with("C", "capacitor", &[20, 0], &[("capacitance", 100e-9)])
        .with_part("D", "seven_segment_cathode", "red", &[11, 12, 0, 13, 14, 15, 20, 0, 2, 3], &[]);
    let mut sim = Simulation::new(&n, Config::default()).unwrap();
    sim.advance(5e-3).unwrap();
    sim.set_param("B", "pressed", 1.0).unwrap();
    sim.advance(5e-3).unwrap();
    sim.set_param("B", "pressed", 0.0).unwrap();
    sim.advance(5.1234e-3).unwrap();
    let end = sim.raw_state().clone();
    let t = sim.time();
    sim.seek(3.3e-3).unwrap();
    sim.seek(t).unwrap();
    assert!(sim.raw_state().identical(&end));
}
