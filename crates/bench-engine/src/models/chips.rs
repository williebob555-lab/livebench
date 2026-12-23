//! Comparators, references, drivers, optocouplers and switching controllers.

use super::integrated::{OPAMP_ENDS, POS, input_bias};
use crate::circuit::{Builder, Cause, Held, Nd};
use crate::devices::blocks::{
    Comparator, Driver, Lopsided, OpAmp, Phototransistor, Regulator, ShuntReference,
};
use crate::devices::semiconductors::{Diode, Graded};
use crate::noise::shot;
use crate::spec::*;
use crate::wave::Wave;
use std::f64::consts::TAU;

const COMPARATOR: &[Param] = &[
    fixed("gain", "", 200e3, (100.0, 1e9), "Gain with a pull-up of 15 kΩ to 15 V."),
    fixed("offset", "V", 0.0, (-0.1, 0.1), "Input offset voltage.")
        .varies(Spread::Within("max_offset")),
    fixed(
        "max_offset",
        "V",
        5e-3,
        (0.0, 0.1),
        "Largest offset it leaves the factory with. Counts when tolerances are on.",
    ),
    fixed("bias_current", "A", -25e-9, (-1e-3, 1e-3), "Current into each input."),
    fixed(
        "response_time",
        "s",
        1.3e-6,
        (1e-9, 1e-2),
        "Time to react when the inputs pass each other by 5 mV.",
    ),
    fixed("sink_current", "A", 16e-3, (1e-6, 10.0), "Current at which its output gives in."),
    fixed("on_resistance", "Ω", 37.0, (0.01, 1e5), "Resistance of its output while low."),
    fixed("max_output_current", "A", 20e-3, POS, "Rated output current. 0 for unlimited."),
    fixed("supply_current", "A", 0.45e-3, (1e-9, 1.0), "Current the chip takes for itself."),
    fixed("min_supply", "V", 2.0, (0.5, 100.0), "Supply voltage it needs."),
    fixed("max_supply", "V", 36.0, POS, "Supply voltage it survives. 0 for unlimited."),
    fixed("thermal_resistance", "K/W", 115.0, (0.1, 1e4), "Junction to ambient."),
];
const LM393: Preset =
    preset("LM393", "For 2 to 36 V. The output only pulls down and needs a pull-up resistor.", &[]);

const fn input(n: u8, name: &'static str, about: &'static str) -> Terminal {
    leg(n, Role::Other, name, about)
}

const COUPLER: &[Param] = &[
    fixed(
        "transfer_ratio",
        "",
        1.2,
        (0.01, 100.0),
        "Output current per LED current, at 5 mA and 5 V.",
    )
    .varies(Spread::Relative(0.3)),
    fixed("bandwidth", "Hz", 80e3, (1.0, 1e9), "Frequency up to which it follows the light."),
    fixed("max_led_current", "A", 50e-3, POS, "Rated LED current. 0 for unlimited."),
    fixed("max_reverse", "V", 6.0, POS, "Reverse voltage the LED tolerates. 0 for unlimited."),
    fixed("max_voltage", "V", 35.0, POS, "Rated voltage across the transistor. 0 for unlimited."),
    fixed("max_current", "A", 50e-3, POS, "Rated transistor current. 0 for unlimited."),
    fixed("thermal_resistance", "K/W", 500.0, (0.1, 1e4), "Junction to ambient."),
];

pub const MODELS: &[ModelSpec] = &[
    ModelSpec {
        name: "comparator",
        about: "Tells which of two voltages is higher. Its output pulls down while the inverting input is higher, and lets go otherwise.",
        terminals: OPAMP_ENDS,
        params: COMPARATOR,
        states: &[st("output_low", "", "How far the output is turned on, 0 to 1.")],
        presets: &[LM393],
        build: |b| {
            let p = [0, 1, 2, 3, 4].map(|i| b.pin(i));
            comparator(b, p, 1.0, "output_low");
            comparator_package(b, p[3], p[4]);
        },
    },
    ModelSpec {
        name: "comparator_dual",
        about: "Two comparators in one chip. Each output pulls down while its inverting input is higher, and lets go otherwise.",
        terminals: &[
            input(1, "out_a", "Output of comparator A. Only pulls down."),
            input(2, "in-_a", "Inverting input of comparator A."),
            input(3, "in+_a", "Non-inverting input of comparator A."),
            input(4, "v-", "Ground, or the negative supply."),
            input(5, "in+_b", "Non-inverting input of comparator B."),
            input(6, "in-_b", "Inverting input of comparator B."),
            input(7, "out_b", "Output of comparator B. Only pulls down."),
            input(8, "v+", "Positive supply."),
        ],
        params: COMPARATOR,
        states: &[
            st("output_low_a", "", "How far output A is turned on, 0 to 1."),
            st("output_low_b", "", "How far output B is turned on, 0 to 1."),
        ],
        presets: &[LM393],
        build: |b| {
            let (vp, vn) = (b.pin(7), b.pin(3));
            for (pins, name) in [([2, 1, 0], "output_low_a"), ([4, 5, 6], "output_low_b")] {
                let [inp, inn, out] = pins.map(|i| b.pin(i));
                comparator(b, [inp, inn, out, vp, vn], 0.5, name);
            }
            comparator_package(b, vp, vn);
        },
    },
    ModelSpec {
        name: "shunt_reference",
        about: "A precise, adjustable zener. It draws as much cathode current as it takes to hold its reference input at 2.5 V.",
        terminals: &[
            input(1, "ref", "Reference input, held at 2.495 V above the anode."),
            input(2, "anode", "Ground side."),
            input(3, "cathode", "Regulated side. Feed it through a resistor."),
        ],
        params: &[
            fixed("voltage", "V", 2.495, (0.1, 100.0), "Reference voltage.")
                .varies(Spread::Relative(0.022)),
            fixed("impedance", "Ω", 0.2, (1e-3, 1e3), "Resistance it regulates with."),
            fixed("bandwidth", "Hz", 5e3, (1.0, 1e9), "Frequency up to which it is that good."),
            fixed("reference_current", "A", 2e-6, (0.0, 1e-3), "Current into the reference input."),
            fixed(
                "min_current",
                "A",
                0.4e-3,
                (1e-6, 1.0),
                "Cathode current it needs before it regulates.",
            ),
            fixed("noise_voltage", "V/√Hz", 180e-9, (0.0, 1e-3), "Noise of its reference voltage."),
            fixed("max_current", "A", 150e-3, POS, "Cathode current it survives. 0 for unlimited."),
            fixed("max_voltage", "V", 37.0, POS, "Cathode voltage it survives. 0 for unlimited."),
            fixed("thermal_resistance", "K/W", 140.0, (0.1, 1e4), "Junction to ambient."),
        ],
        states: &[],
        presets: &[preset("TL431", "Holds 2.5 to 36 V, set by two resistors.", &[])],
        build: shunt_reference,
    },
    ModelSpec {
        name: "ULN2003",
        about: "Seven strong switches to ground, for relays, motors and lamps driven from logic. Diodes to the common terminal catch the kick of coils.",
        terminals: &[
            leg(1, Role::Input, "1b", "Input of channel 1. 3 V or more turns it on."),
            leg(2, Role::Input, "2b", "Input of channel 2."),
            leg(3, Role::Input, "3b", "Input of channel 3."),
            leg(4, Role::Input, "4b", "Input of channel 4."),
            leg(5, Role::Input, "5b", "Input of channel 5."),
            leg(6, Role::Input, "6b", "Input of channel 6."),
            leg(7, Role::Input, "7b", "Input of channel 7."),
            leg(8, Role::Ground, "e", "Ground of all channels."),
            input(9, "com", "Connect to the supply of the coils, so that the diodes catch them."),
            leg(10, Role::Output, "7c", "Output of channel 7. Only pulls down."),
            leg(11, Role::Output, "6c", "Output of channel 6. Only pulls down."),
            leg(12, Role::Output, "5c", "Output of channel 5. Only pulls down."),
            leg(13, Role::Output, "4c", "Output of channel 4. Only pulls down."),
            leg(14, Role::Output, "3c", "Output of channel 3. Only pulls down."),
            leg(15, Role::Output, "2c", "Output of channel 2. Only pulls down."),
            leg(16, Role::Output, "1c", "Output of channel 1. Only pulls down."),
        ],
        params: &[
            fixed("input_resistance", "Ω", 2700.0, (1.0, 1e7), "Resistor at each input."),
            fixed("gain", "", 1000.0, (1.0, 1e6), "Output current per input current.")
                .varies(Spread::Relative(0.3)),
            fixed("max_output_current", "A", 0.5, POS, "Current each output survives."),
            fixed("max_voltage", "V", 50.0, POS, "Voltage each output survives."),
            fixed("max_input", "V", 30.0, POS, "Input voltage it survives."),
            fixed("thermal_resistance", "K/W", 67.0, (0.1, 1e4), "Junction to ambient."),
        ],
        states: &[],
        presets: &[],
        build: driver_array,
    },
    ModelSpec {
        name: "optocoupler",
        about: "An LED shining on a transistor. Carries a signal between circuits that share no connection.",
        terminals: &[
            input(1, "anode", "Current into the LED."),
            input(2, "cathode", "Current out of the LED."),
            input(3, "emitter", "Current leaves the transistor here."),
            input(4, "collector", "Current enters the transistor here."),
        ],
        params: COUPLER,
        states: &[st("light", "A", "Light on the transistor, as the LED current that makes it.")],
        presets: &[
            preset("PC817C", "Transfers 200 to 400 %.", &[("transfer_ratio", 3.0)]),
            preset("PC817A", "Transfers 80 to 160 %.", &[("transfer_ratio", 1.2)]),
            preset("PC817B", "Transfers 130 to 260 %.", &[("transfer_ratio", 1.9)]),
            preset("PC817D", "Transfers 300 to 600 %.", &[("transfer_ratio", 4.4)]),
        ],
        build: optocoupler,
    },
    ModelSpec {
        name: "UC3842",
        about: "Runs a switching power supply. In each cycle it turns a MOSFET on, and off again once the current has risen far enough.",
        terminals: &[
            input(1, "comp", "Output of the error amplifier. Sets how far the current rises."),
            input(2, "vfb", "Feedback, compared with 2.5 V."),
            input(3, "isense", "Voltage of the current sensing resistor. 1 V always turns it off."),
            input(4, "rt/ct", "Resistor to `vref` and capacitor to ground. Set the frequency."),
            leg(5, Role::Ground, "gnd", "Ground."),
            leg(6, Role::Output, "out", "Drives the gate of the MOSFET."),
            leg(7, Role::Supply, "vcc", "Supply. Starts at 16 V and stops below 10 V."),
            input(8, "vref", "Reference voltage of 5 V, up to 20 mA."),
        ],
        params: &[
            fixed("start_voltage", "V", 16.0, (1.0, 100.0), "Supply voltage at which it starts.")
                .varies(Spread::Relative(0.08)),
            fixed("stop_voltage", "V", 10.0, (1.0, 100.0), "Supply voltage at which it stops.")
                .varies(Spread::Relative(0.12)),
            fixed("reference_voltage", "V", 5.0, (1.0, 10.0), "Voltage at `vref`.")
                .varies(Spread::Relative(0.02)),
            fixed("supply_current", "A", 11e-3, (1e-6, 1.0), "Current it takes while running."),
            fixed("start_current", "A", 0.5e-3, (1e-9, 1.0), "Current it takes before it starts."),
            fixed("max_output_current", "A", 1.0, POS, "Peak current the output survives."),
            fixed("clamp_voltage", "V", 34.0, (1.0, 1e3), "A zener limits the supply to this."),
            fixed("thermal_resistance", "K/W", 74.0, (0.1, 1e4), "Junction to ambient."),
        ],
        states: &[
            st("running", "", "1 while the supply is high enough to work."),
            st("output_high", "", "1 while the output is high."),
        ],
        presets: &[],
        build: controller,
    },
];

/// One comparator, which takes `share` of the supply current.
fn comparator(b: &mut Builder, [inp, inn, out, vp, vn]: [Nd; 5], share: f64, name: &str) {
    const C: f64 = 5e-12;
    // With 5 mV more than enough, the gain node crosses half its swing in time.
    let slope = 0.5 / b.p("response_time");
    let gm = C * slope / 5e-3;
    let i_sink = b.p("sink_current");
    // The output stage amplifies by its slope times the pull-up of 15 kΩ.
    let first = b.p("gain") / (2.0 * i_sink * 15e3);
    let eq = Comparator {
        gm,
        i_max: 4.0 * gm * 5e-3,
        c: C,
        g_load: gm / first.max(1.0),
        offset: b.p("offset"),
        i_sink,
        r_on: b.p("on_resistance"),
        i_quiescent: share * b.p("supply_current"),
        v_min: 0.5 * b.p("min_supply"),
    };
    let g = b.node();
    b.nonlinear(
        eq,
        1.0,
        [(inp, inn), (g, vn), (out, vn), (vp, vn)],
        [(vn, g), (g, vn), (out, vn), (vp, vn)],
        [false, false, true, true],
    );
    b.r(inp, inn, 5e6);
    b.c(inp, inn, 3e-12);
    b.c(out, vn, 5e-12);
    let bias = b.p("bias_current");
    input_bias(b, [(inp, bias), (inn, bias)], vp, vn);
    b.state(name, move |v| ((v.v(g, vn) - 0.5) * 2.0).clamp(0.0, 1.0));
    let (index, max) = (b.device_index(), b.p("max_output_current"));
    b.lenient_rating(Cause::OverCurrent, max, 2.0, move |v| {
        v.terminal_current(index, out.pin()).abs()
    });
}

fn comparator_package(b: &mut Builder, vp: Nd, vn: Nd) {
    let max = b.p("max_supply");
    b.rating(Cause::OverVoltage, max, move |v| v.v(vp, vn));
    b.rating(Cause::ReverseVoltage, 0.7, move |v| v.v(vn, vp));
    package(b);
}

/// Heat path of a small plastic package.
fn package(b: &mut Builder) {
    let r = b.p("thermal_resistance");
    b.heat_path(0.3 * r, 0.02, 0.7 * r, 8.0, 150.0);
}

fn plain_diode(is: f64, n: f64, bv: f64) -> Diode {
    Diode {
        is,
        n,
        bv,
        ibv: 1e-3,
        nbv: 1.0,
        junction: Graded::new(5e-12, 0.75, 0.33),
        tt: 0.0,
        eg: 1.11,
        xti: 3.0,
    }
}

fn shunt_reference(b: &mut Builder) {
    let (vr, anode, cathode) = (b.pin(0), b.pin(1), b.pin(2));
    let max = b.p("max_current");
    let gm = 1.0 / b.p("impedance");
    let eq = ShuntReference {
        v_ref: b.p("voltage"),
        drift: -1.4e-3,
        gm,
        corner: b.p("bandwidth"),
        i_max: if max > 0.0 { 1.5 * max } else { 0.3 },
        i_idle: b.p("min_current"),
        v_low: 1.9,
    };
    let g = b.node();
    b.nonlinear(
        eq,
        1.0,
        [(vr, anode), (g, anode), (cathode, anode)],
        [(anode, g), (g, anode), (cathode, anode)],
        [false, false, true],
    );
    // Noise at the reference input, seen at the gain node.
    let noise = b.p("noise_voltage") * gm * 10.0 * 1e-6;
    b.noise(anode, g, 100.0, move |_| noise * noise);
    let i = b.p("reference_current");
    b.r(vr, anode, b.p("voltage") / i.max(1e-12));
    b.c(vr, anode, 5e-12);
    b.c(cathode, anode, 20e-12);
    // Connected backwards it is an ordinary diode.
    b.nonlinear(
        plain_diode(1e-14, 1.0, f64::INFINITY),
        1.0,
        [(anode, cathode)],
        [(anode, cathode)],
        [true],
    );
    let index = b.device_index();
    b.rating(Cause::OverCurrent, max, move |v| v.terminal_current(index, 2).abs());
    let volts = b.p("max_voltage");
    b.rating(Cause::OverVoltage, volts, move |v| v.v(cathode, anode));
    package(b);
}

fn driver_array(b: &mut Builder) {
    let (e, com) = (b.pin(7), b.pin(8));
    let (index, max) = (b.device_index(), b.p("max_output_current"));
    let (volts, most) = (b.p("max_voltage"), b.p("max_input"));
    for channel in 0..7 {
        let (input, output) = (b.pin(channel), b.pin(15 - channel));
        let eq = Driver {
            r_in: b.p("input_resistance"),
            v_on: 1.34,
            gain: b.p("gain"),
            v_low: 0.75,
            r_low: 1.25,
        };
        b.nonlinear(
            eq,
            1.0,
            [(input, e), (output, e), (com, e)],
            [(input, e), (output, e), (output, com)],
            [true; 3],
        );
        b.c(input, e, 15e-12);
        b.c(output, e, 20e-12);
        b.lenient_rating(Cause::OverCurrent, max, 1.5, move |v| {
            v.terminal_current(index, 15 - channel).abs()
        });
        b.rating(Cause::OverVoltage, volts, move |v| v.v(output, e));
        b.rating(Cause::OverVoltage, most, move |v| v.v(input, e));
    }
    package(b);
}

fn optocoupler(b: &mut Builder) {
    let (anode, cathode, emitter, collector) = (b.pin(0), b.pin(1), b.pin(2), b.pin(3));
    let inner = b.node();
    let current = b.v(anode, inner, 1.5, Wave::Const(0.0));
    let mut led = plain_diode(2e-14, 1.65, f64::INFINITY);
    led.junction = Graded::new(30e-12, 1.0, 0.4);
    let u = b.nonlinear(led, 1.0, [(inner, cathode)], [(inner, cathode)], [true]);
    b.noise(inner, cathode, 0.0, move |v| shot(v.s.cur[u.cur]));
    // The transistor follows the light with a delay.
    let light = b.quantity();
    b.gain(Nd::GND, light, current, Nd::GND, 1.0);
    b.abstracted(|b| b.r(light, Nd::GND, 1.0));
    let bandwidth = b.p("bandwidth");
    b.c(light, Nd::GND, 1.0 / (TAU * bandwidth));
    b.state("light", move |v| v.v(light, Nd::GND).max(0.0));
    let eq = Phototransistor { transfer: b.p("transfer_ratio") };
    let u = b.nonlinear(
        eq,
        1.0,
        [(light, Nd::GND), (collector, emitter)],
        [(collector, emitter)],
        [true],
    );
    b.noise(collector, emitter, 0.0, move |v| shot(v.s.cur[u.cur]));
    b.c(collector, emitter, 6e-12);
    // Keeps the isolated side defined and lets fast edges through a little.
    b.c(cathode, emitter, 0.6e-12);

    let index = b.device_index();
    let (led_max, max) = (b.p("max_led_current"), b.p("max_current"));
    b.lenient_rating(Cause::OverCurrent, led_max, 2.0, move |v| v.terminal_current(index, 0).abs());
    b.lenient_rating(Cause::OverCurrent, max, 2.0, move |v| v.terminal_current(index, 3).abs());
    let (reverse, volts) = (b.p("max_reverse"), b.p("max_voltage"));
    b.rating(Cause::ReverseVoltage, reverse, move |v| v.v(cathode, anode));
    b.rating(Cause::ReverseVoltage, reverse, move |v| v.v(emitter, collector));
    b.rating(Cause::OverVoltage, volts, move |v| v.v(collector, emitter));
    package(b);
}

// Latched states of the switching controller.
const RUNNING: usize = 0;
const DISCHARGE: usize = 1;
/// Set by the oscillator, cleared by the current.
const ARMED: usize = 2;

fn controller(b: &mut Builder) {
    let [comp, vfb, sense, rt, gnd, out, vcc, vref] = [0, 1, 2, 3, 4, 5, 6, 7].map(|i| b.pin(i));
    let at = b.aux(3);
    b.digital();

    // Everything but a trickle is fed through a switch that closes at 16 V.
    let inside = b.node();
    b.held(vcc, inside, 0.0, move |v| if v.aux[at + RUNNING] > 0.5 { 100.0 } else { 1e-12 });
    b.r(vcc, gnd, 15.0 / b.p("start_current"));
    // Without it nothing decides on the voltage in there while the switch is open.
    b.r(inside, gnd, 1e6);
    let nominal = b.p("reference_voltage");
    let regulator = Regulator {
        v_ref: nominal,
        dropout: 1.5,
        i_limit: 0.1,
        r_out: 0.3,
        feedthrough: 5e-4,
        i_bias: b.p("supply_current") - b.p("start_current"),
        t_shutdown: 180.0,
    };
    let i = b.quantity();
    b.nonlinear(
        regulator,
        1.0,
        [(inside, vref), (vref, gnd), (i, Nd::GND)],
        [(inside, vref), (inside, gnd), (i, Nd::GND)],
        [true, true, false],
    );
    b.c(vref, gnd, 10e-9);
    // A trace leaks through while the switch is open. At exactly 0 V the parts fed from here could
    // not decide whether they have a supply.
    b.r(vcc, vref, 47e6);
    b.nonlinear(
        plain_diode(1e-14, 1.0, b.p("clamp_voltage")),
        1.0,
        [(gnd, vcc)],
        [(gnd, vcc)],
        [true],
    );

    // Error amplifier: 90 dB, 1 MHz, able to pull harder than it pushes.
    const CC: f64 = 20e-12;
    let gm = TAU * 1e6 * CC;
    let amplifier = OpAmp {
        gm,
        i_max: 1e6 * CC,
        cc: CC,
        g_load: gm / 31e3,
        offset: 0.0,
        headroom_high: 0.0,
        headroom_low: 0.7,
        r_out: 50.0,
        i_short: 20e-3,
        i_quiescent: 1e-6,
        v_min: 1.0,
    };
    let (half, g, wanted) = (b.node(), b.node(), b.node());
    b.r(vref, half, 50e3);
    b.r(half, gnd, 50e3);
    b.nonlinear(
        amplifier,
        1.0,
        [(half, vfb), (g, gnd), (wanted, gnd), (vref, gnd)],
        [(gnd, g), (g, gnd), (vref, wanted), (wanted, gnd), (vref, gnd)],
        [false, false, true, true, true],
    );
    b.nonlinear(
        Lopsided { r: 100.0, source: 0.8e-3, sink: 6e-3 },
        1.0,
        [(wanted, comp)],
        [(wanted, comp)],
        [true],
    );
    input_bias(b, [(vfb, -0.3e-6), (sense, -2e-6)], vref, gnd);
    b.r(comp, gnd, 10e6);
    b.r(sense, gnd, 1e6);

    // Oscillator and output stage.
    let drives = move |v: &Held| {
        let aux = &v.aux[at..];
        aux[RUNNING] > 0.5 && aux[DISCHARGE] < 0.5 && aux[ARMED] > 0.5
    };
    b.held(rt, gnd, 0.0, move |v| if v.aux[at + DISCHARGE] > 0.5 { 1.0 / 219.0 } else { 1e-12 });
    b.r(rt, gnd, 50e6);
    b.held(vcc, out, 1.4, move |v| if drives(v) { 1.0 / 8.0 } else { 1e-12 });
    b.held(out, gnd, 0.0, move |v| if drives(v) { 1e-12 } else { 1.0 / 7.0 });

    let (start, stop) = (b.p("start_voltage"), b.p("stop_voltage"));
    let nodes = [comp, sense, rt, gnd, vcc].map(|n| n.u as usize);
    let (upper, lower) = (0.56 * nominal, 0.22 * nominal);
    b.latch(move |x, _, aux| {
        let [comp, sense, rt, gnd, vcc] = nodes.map(|i| x[i]);
        let aux = &mut aux[at..at + 3];
        let was = [aux[0], aux[1], aux[2]];
        let flag = |on: bool| f64::from(u8::from(on));
        aux[RUNNING] = flag(vcc - gnd > if was[RUNNING] > 0.5 { stop } else { start });
        if aux[RUNNING] == 0.0 {
            aux.fill(0.0);
            return was[RUNNING] > 0.5;
        }
        aux[DISCHARGE] = flag(rt - gnd > if was[DISCHARGE] > 0.5 { lower } else { upper });
        // Two diode drops and a divider by three lie between amplifier and comparator.
        let threshold = ((comp - gnd - 1.4) / 3.0).clamp(0.0, 1.0);
        aux[ARMED] = if sense - gnd >= threshold {
            0.0
        } else if aux[DISCHARGE] > 0.5 {
            1.0
        } else {
            was[ARMED]
        };
        was != [aux[0], aux[1], aux[2]]
    });
    b.state("running", move |v| v.s.aux[at + RUNNING]);
    b.state("output_high", move |v| f64::from(u8::from(drives(&Held { aux: &v.s.aux, tick: 0 }))));

    let (index, max) = (b.device_index(), b.p("max_output_current"));
    b.lenient_rating(Cause::OverCurrent, max, 2.0, move |v| v.terminal_current(index, 5).abs());
    // The clamp takes 30 mA; more than that burns it out.
    let u_clamp = b.p("clamp_voltage");
    b.rating(Cause::OverVoltage, u_clamp + 2.0, move |v| v.v(vcc, gnd));
    b.rating(Cause::ReverseVoltage, 0.7, move |v| v.v(gnd, vcc));
    package(b);
}
