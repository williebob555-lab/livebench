//! Supplies, generators and measuring instruments.

use crate::circuit::{Builder, Cause, Nd};
use crate::devices::blocks::Supply;
use crate::spec::*;
use crate::wave::{Generator, TABLE_MAX, TABLE_PARAMS, Wave};

const POS: (f64, f64) = (0.0, 1e12);
const ANY: (f64, f64) = (-1e6, 1e6);
const FLAG: (f64, f64) = (0.0, 1.0);

const POLES: &[Terminal] = &[t("plus", "Positive terminal."), t("minus", "Negative terminal.")];

const GENERATOR_CONTROLS: [Param; 22] = [
    switch(
        "shape",
        "",
        0.0,
        (0.0, 9.0),
        "0 sine, 1 square, 2 triangle, 3 ramp, 4 pulse, 5 white noise, 6 pink noise, 7 exponential, 8 DC (offset only), 9 drawn.",
    ),
    switch("frequency", "Hz", 1e3, (0.0, 1e9), "Frequency. Changes without a jump in phase."),
    knob("amplitude", "V", 1.0, (0.0, 1e4), "Peak voltage without load."),
    knob("offset", "V", 0.0, ANY, "Steady voltage added to the signal."),
    switch(
        "duty",
        "",
        0.5,
        (0.001, 0.999),
        "Fraction of the cycle spent high, for pulse and exponential.",
    ),
    switch("phase", "°", 0.0, (-360.0, 360.0), "Phase shift."),
    switch("rise_time", "s", 20e-9, (1e-12, 1.0), "Duration of the edges."),
    switch("on", "", 1.0, FLAG, "Output switch."),
    fixed("output_resistance", "Ω", 50.0, (1e-6, 1e6), "Output resistance."),
    switch("sweep", "", 0.0, (0.0, 2.0), "0 off, 1 linear, 2 logarithmic."),
    switch(
        "sweep_stop",
        "Hz",
        20e3,
        (0.0, 1e9),
        "Frequency at the end of the sweep. It starts at `frequency`.",
    ),
    switch("sweep_time", "s", 1.0, (1e-6, 1e4), "Duration of one sweep."),
    switch("seed", "", 1.0, (0.0, 1e9), "Selects the noise sequence."),
    switch(
        "modulation",
        "",
        0.0,
        (0.0, 2.0),
        "0 off, 1 amplitude, 2 frequency. Has no effect on bursts.",
    ),
    switch("mod_shape", "", 0.0, (0.0, 3.0), "0 sine, 1 square, 2 triangle, 3 ramp."),
    switch("mod_frequency", "Hz", 100.0, (0.0, 1e6), "Frequency of the modulation."),
    switch("mod_depth", "", 1.0, (0.0, 1.0), "How far the amplitude falls. At 1 it reaches zero."),
    switch(
        "deviation",
        "Hz",
        100.0,
        (0.0, 1e9),
        "How far the frequency moves each way, at most down to zero.",
    ),
    switch(
        "burst",
        "",
        0.0,
        (0.0, 2.0),
        "0 off, 1 a burst every `burst_period`, 2 a burst whenever `burst_trigger` grows.",
    ),
    switch("burst_cycles", "", 3.0, (1.0, 1e6), "Whole cycles in a burst."),
    switch("burst_period", "s", 10e-3, (1e-6, 1e4), "From one burst to the next."),
    switch("burst_trigger", "", 0.0, (0.0, 1e9), "Counts the triggers given so far."),
];

/// Names have to be constants, so they are written out.
const TABLE_NAMES: [&str; TABLE_PARAMS] = [
    "wave_00", "wave_01", "wave_02", "wave_03", "wave_04", "wave_05", "wave_06", "wave_07",
    "wave_08", "wave_09", "wave_10", "wave_11", "wave_12", "wave_13", "wave_14", "wave_15",
    "wave_16", "wave_17", "wave_18", "wave_19", "wave_20", "wave_21", "wave_22", "wave_23",
    "wave_24", "wave_25", "wave_26", "wave_27", "wave_28", "wave_29", "wave_30", "wave_31",
];

/// The controls, then the drawn waveform.
const GENERATOR: [Param; GENERATOR_CONTROLS.len() + TABLE_PARAMS] = {
    let empty = switch(
        "",
        "",
        0.0,
        (0.0, TABLE_MAX),
        "Four points of the drawn waveform, each from 0 to 4095, as the digits of a number to base 4096.",
    );
    let mut all = [empty; GENERATOR_CONTROLS.len() + TABLE_PARAMS];
    let mut i = 0;
    while i < all.len() {
        if i < GENERATOR_CONTROLS.len() {
            all[i] = GENERATOR_CONTROLS[i];
        } else {
            all[i].name = TABLE_NAMES[i - GENERATOR_CONTROLS.len()];
        }
        i += 1;
    }
    all
};

pub const MODELS: &[ModelSpec] = &[
    ModelSpec {
        name: "ground",
        about: "The point all voltages are measured from: 0 V.",
        terminals: &[t("gnd", "Ground.")],
        params: &[],
        states: &[],
        presets: &[],
        build: ground,
    },
    ModelSpec {
        name: "battery",
        about: "A voltage with internal resistance, so it sags under load.",
        terminals: POLES,
        params: &[
            fixed("voltage", "V", 9.0, ANY, "Voltage without load."),
            fixed("internal_resistance", "Ω", 1.5, (1e-4, 1e6), "Internal resistance."),
        ],
        states: &[],
        presets: &[
            preset(
                "9 V block",
                "Alkaline 6LR61.",
                &[("voltage", 9.0), ("internal_resistance", 1.7)],
            ),
            preset("AA", "Alkaline LR6.", &[("voltage", 1.55), ("internal_resistance", 0.15)]),
            preset("AAA", "Alkaline LR03.", &[("voltage", 1.55), ("internal_resistance", 0.25)]),
            preset(
                "coin cell",
                "Lithium CR2032.",
                &[("voltage", 3.1), ("internal_resistance", 15.0)],
            ),
            preset(
                "lithium-ion 18650",
                "Charged cell.",
                &[("voltage", 4.0), ("internal_resistance", 0.04)],
            ),
            preset(
                "12 V lead-acid",
                "Small sealed battery.",
                &[("voltage", 12.7), ("internal_resistance", 0.02)],
            ),
        ],
        build: battery,
    },
    ModelSpec {
        name: "voltage_source",
        about: "An ideal voltage, whatever current that takes.",
        terminals: POLES,
        params: &[
            knob("voltage", "V", 5.0, ANY, "Voltage."),
            fixed("resistance", "Ω", 1e-3, (1e-6, 1e9), "Series resistance."),
        ],
        states: &[],
        presets: &[],
        build: voltage_source,
    },
    ModelSpec {
        name: "current_source",
        about: "An ideal current, whatever voltage that takes.",
        terminals: &[t("from", "Current enters here."), t("to", "Current leaves here.")],
        params: &[knob("current", "A", 1e-3, ANY, "Current.")],
        states: &[],
        presets: &[],
        build: current_source,
    },
    ModelSpec {
        name: "bench_supply",
        about: "One channel of a lab power supply: holds its voltage until the current limit is reached, then holds the current.",
        terminals: POLES,
        params: &[
            knob("voltage", "V", 5.0, (0.0, 1e4), "Voltage setting."),
            knob("current_limit", "A", 1.0, (0.0, 1e3), "Current setting."),
            switch("on", "", 1.0, FLAG, "Output switch."),
            switch(
                "ocp",
                "",
                0.0,
                FLAG,
                "Over-current protection: switch off at the limit instead of holding it.",
            ),
            fixed("output_resistance", "Ω", 5e-3, (1e-6, 1e3), "Residual output resistance."),
            fixed(
                "output_capacitance",
                "F",
                100e-6,
                (0.0, 1.0),
                "Output capacitor. Its charge escapes the current limit.",
            ),
            fixed("bleed", "Ω", 4.7e3, (1.0, 1e12), "Discharge path across the output."),
        ],
        states: &[
            st("constant_current", "", "0 while holding voltage, 1 while holding current."),
            st("tripped", "", "1 after the over-current protection has switched off."),
        ],
        presets: &[],
        build: bench_supply,
    },
    ModelSpec {
        name: "function_generator",
        about: "Produces test signals of a chosen shape, frequency and size.",
        terminals: &[t("out", "Signal."), t("ref", "Signal return.")],
        params: &GENERATOR,
        states: &[st("frequency", "Hz", "Frequency at this moment.")],
        presets: &[],
        build: function_generator,
    },
    ModelSpec {
        name: "voltmeter",
        about: "Measures the voltage between two points and hardly loads them.",
        terminals: POLES,
        params: &[fixed("input_resistance", "Ω", 10e6, (1.0, 1e15), "Input resistance.")],
        states: &[st("measured", "V", "Voltage from plus to minus.")],
        presets: &[],
        build: voltmeter,
    },
    ModelSpec {
        name: "ammeter",
        about: "Measures the current through it. Goes in series, never across a supply.",
        terminals: POLES,
        params: &[
            fixed("burden", "Ω", 0.05, (1e-6, 1e6), "Resistance it adds to the circuit."),
            fixed("fuse_rating", "A", 10.0, POS, "Internal fuse. 0 for none."),
        ],
        states: &[st("measured", "A", "Current from plus to minus.")],
        presets: &[],
        build: ammeter,
    },
    ModelSpec {
        name: "scope_input",
        about: "An oscilloscope channel with its probe, including the load it puts on the circuit.",
        terminals: &[t("tip", "Probe tip."), t("ref", "Probe ground clip.")],
        params: &[
            fixed("attenuation", "", 10.0, (1.0, 1000.0), "Probe division: 1 or 10."),
            fixed(
                "compensation",
                "",
                0.5,
                FLAG,
                "Probe trimmer. 0.5 is correct, less rounds edges, more overshoots.",
            ),
            fixed("coupling", "", 0.0, (0.0, 2.0), "0 DC, 1 AC, 2 ground."),
            fixed("input_resistance", "Ω", 1e6, (1.0, 1e12), "Resistance of the scope input."),
            fixed("input_capacitance", "F", 13e-12, (0.0, 1e-6), "Capacitance of the scope input."),
            fixed("cable_capacitance", "F", 60e-12, (0.0, 1e-6), "Capacitance of the probe cable."),
        ],
        states: &[st(
            "measured",
            "V",
            "Voltage at the scope's amplifier, after coupling and still divided by the probe.",
        )],
        presets: &[],
        build: scope_input,
    },
];

fn ground(b: &mut Builder) {
    let p = b.pin(0);
    b.r(p, Nd::GND, 1e-6);
}

fn battery(b: &mut Builder) {
    let (p, m) = (b.pin(0), b.pin(1));
    let (r, param) = (b.p("internal_resistance"), b.live("voltage"));
    b.v(p, m, r, Wave::Level { param, scale: 1.0 });
    // Shorted small batteries get hot over minutes.
    b.heat_path(1.0, 10.0, 8.0, 300.0, 120.0);
}

fn voltage_source(b: &mut Builder) {
    let (p, m) = (b.pin(0), b.pin(1));
    let (r, param) = (b.p("resistance"), b.live("voltage"));
    b.v(p, m, r, Wave::Level { param, scale: 1.0 });
    b.heat_path(0.0, 1.0, 0.0, 1.0, 0.0);
}

fn current_source(b: &mut Builder) {
    let (p, m) = (b.pin(0), b.pin(1));
    let param = b.live("current");
    b.i(p, m, Wave::Level { param, scale: 1.0 });
}

fn bench_supply(b: &mut Builder) {
    let (p, m) = (b.pin(0), b.pin(1));
    let tripped = b.aux(1);
    // Current delivered to the plus terminal by the regulator.
    let i = b.quantity();
    let supply = Supply {
        r_out: b.p("output_resistance"),
        i_sink: 1e-3,
        voltage: b.slot("voltage"),
        limit: b.slot("current_limit"),
        on: b.slot("on"),
    };
    b.nonlinear(supply, 1.0, [(p, m), (i, Nd::GND)], [(m, p), (i, Nd::GND)], [false, false]);
    b.prefer_reference(m);
    let c = b.p("output_capacitance");
    let inner = b.behind(p, 0.02);
    b.c(inner, m, c);
    let bleed = b.p("bleed");
    b.r(p, m, bleed);
    let (limit, on, ocp) = (b.live("current_limit"), b.live("on"), b.live("ocp"));
    let branch = i.u as usize;
    b.latch(move |x, ctl, aux| {
        let next = if ctl[on] < 0.5 || ctl[ocp] < 0.5 {
            0.0
        } else if x[branch] >= 0.995 * ctl[limit] {
            1.0
        } else {
            aux[tripped]
        };
        std::mem::replace(&mut aux[tripped], next) != next
    });
    b.state("constant_current", move |v| {
        let on = v.s.ctl[on] > 0.5 && v.s.aux[tripped] < 0.5;
        f64::from(u8::from(on && v.s.x[branch] >= 0.99 * v.s.ctl[limit]))
    });
    b.state("tripped", move |v| v.s.aux[tripped]);
    b.heat_path(0.1, 1.0, 1.0, 60.0, 0.0);
}

fn function_generator(b: &mut Builder) {
    let (p, m) = (b.pin(0), b.pin(1));
    let g = Generator {
        shape: b.live("shape"),
        frequency: b.live("frequency"),
        amplitude: b.live("amplitude"),
        offset: b.live("offset"),
        duty: b.live("duty"),
        phase: b.live("phase"),
        rise_time: b.live("rise_time"),
        on: b.live("on"),
        sweep: b.live("sweep"),
        sweep_stop: b.live("sweep_stop"),
        sweep_time: b.live("sweep_time"),
        seed: b.live("seed"),
        modulation: b.live("modulation"),
        mod_shape: b.live("mod_shape"),
        mod_frequency: b.live("mod_frequency"),
        mod_depth: b.live("mod_depth"),
        deviation: b.live("deviation"),
        burst: b.live("burst"),
        burst_cycles: b.live("burst_cycles"),
        burst_period: b.live("burst_period"),
        burst_trigger: b.live("burst_trigger"),
        table: b.live(TABLE_NAMES[0]),
        aux: b.aux(Generator::STATES),
    };
    let meter = g.clone();
    let r = b.p("output_resistance");
    b.v(p, m, r, Wave::Generator(g));
    b.state("frequency", move |v| meter.frequency_at(&v.s.ctl, &v.s.aux, 0.0));
    b.heat_path(1.0, 1.0, 5.0, 60.0, 0.0);
}

fn voltmeter(b: &mut Builder) {
    let (p, m) = (b.pin(0), b.pin(1));
    let r = b.p("input_resistance");
    b.r(p, m, r);
    b.state("measured", move |v| v.v(p, m));
}

fn ammeter(b: &mut Builder) {
    let (p, m) = (b.pin(0), b.pin(1));
    let (r, max, d) = (b.p("burden"), b.p("fuse_rating"), b.device_index());
    b.r(p, m, r);
    b.state("measured", move |v| v.v(p, m) / r);
    b.fuse_rating(max, 1.0, move |v| v.terminal_current(d, 0).abs());
    b.heat_path(1.0, 1.0, 5.0, 60.0, 0.0);
}

fn scope_input(b: &mut Builder) {
    let (tip, m) = (b.pin(0), b.pin(1));
    let n = b.p("attenuation");
    let (r, c) = (b.p("input_resistance"), b.p("input_capacitance") + b.p("cable_capacitance"));
    let amp = if n > 1.0 {
        let amp = b.node();
        b.r(tip, amp, r * (n - 1.0));
        // Right compensation makes both dividers divide by the same amount.
        let tip_c = c / (n - 1.0);
        let trim = b.p("compensation");
        b.c(tip, amp, tip_c * (0.5 + trim));
        amp
    } else {
        // A small resistance stands for the cable's.
        b.behind(tip, 50.0)
    };
    b.c(amp, m, c);
    match b.p("coupling").round() as i32 {
        1 => {
            let after = b.node();
            b.c(amp, after, 22e-9);
            b.r(after, m, r);
            b.state("measured", move |v| v.v(after, m));
        }
        2 => {
            b.r(amp, m, r);
            b.state("measured", |_| 0.0);
        }
        _ => {
            b.r(amp, m, r);
            b.state("measured", move |v| v.v(amp, m));
        }
    }
    b.rating(Cause::OverVoltage, 400.0, move |v| v.v(amp, m).abs());
}
