//! Integrated circuits: op-amps, regulators, the 555 and the LM386.

use crate::circuit::{Builder, Cause, Nd};
use crate::devices::blocks::{InputBias, OpAmp, Regulator};
use crate::devices::semiconductors::{Bjt, Graded};
use crate::spec::*;
use crate::wave::Wave;
use std::f64::consts::TAU;

pub(super) const POS: (f64, f64) = (0.0, 1e12);

const REG_PARAMS: &[Param] = &[
    fixed("voltage", "V", 5.0, (0.5, 1e3), "Voltage it holds between output and common terminal.")
        .varies(Spread::Relative(0.04)),
    fixed("dropout", "V", 2.0, (0.01, 10.0), "Input must exceed the output by this much."),
    fixed("current_limit", "A", 1.5, (1e-3, 1e3), "Current at which it protects itself."),
    fixed("output_resistance", "Ω", 0.015, (1e-6, 10.0), "Residual output resistance."),
    fixed("bias_current", "A", 5e-3, (0.0, 1.0), "Current out of the common terminal."),
    fixed(
        "ripple_rejection",
        "dB",
        73.0,
        (0.0, 200.0),
        "How much smaller a change of the input is at the output.",
    ),
    fixed("max_input", "V", 35.0, POS, "Rated input voltage. 0 for unlimited."),
    fixed("junction_to_case", "K/W", 5.0, (0.001, 1e4), "Heat path from the chip to the case."),
    fixed(
        "case_to_ambient",
        "K/W",
        60.0,
        (0.001, 1e4),
        "Heat path from the case to the air. A heat sink lowers it.",
    ),
];
type Value = (&'static str, f64);
/// What the 78L family has in common.
const SMALL: (Value, Value, Value, Value, Value) = (
    ("dropout", 1.7),
    ("current_limit", 0.15),
    ("max_input", 30.0),
    ("junction_to_case", 74.0),
    ("case_to_ambient", 70.0),
);
const REG_PINS: &[Terminal] = &[
    t("in", "Unregulated input."),
    t("common", "Ground, or the adjust terminal of an adjustable part."),
    t("out", "Regulated output."),
];

pub(super) const OPAMP_ENDS: &[Terminal] = &[
    t("in+", "Non-inverting input."),
    t("in-", "Inverting input."),
    t("out", "Output."),
    t("v+", "Positive supply."),
    t("v-", "Negative supply."),
];

const OPAMP_PARAMS: &[Param] = &[
    fixed("gain", "", 200e3, (1.0, 1e9), "Gain without feedback at low frequencies."),
    fixed("gain_bandwidth", "Hz", 3e6, (1.0, 1e10), "Frequency at which the gain has fallen to 1."),
    fixed("slew_rate", "V/s", 13e6, (1.0, 1e12), "Fastest change of the output."),
    fixed("offset", "V", 0.0, (-0.1, 0.1), "Input offset voltage.")
        .varies(Spread::Within("max_offset")),
    fixed(
        "max_offset",
        "V",
        5e-3,
        (0.0, 0.1),
        "Largest offset it leaves the factory with. Counts when tolerances are on.",
    ),
    fixed("input_resistance", "Ω", 1e12, (1.0, 1e15), "Resistance between the inputs."),
    fixed("input_capacitance", "F", 3e-12, (0.0, 1e-9), "Capacitance between the inputs."),
    fixed("bias_current", "A", 30e-12, (-1e-3, 1e-3), "Current into each input."),
    fixed(
        "headroom_high",
        "V",
        1.5,
        (0.0, 10.0),
        "How close the output gets to the positive supply.",
    ),
    fixed(
        "headroom_low",
        "V",
        1.5,
        (0.0, 10.0),
        "How close the output gets to the negative supply.",
    ),
    fixed("output_resistance", "Ω", 100.0, (0.01, 1e5), "Output resistance without feedback."),
    fixed(
        "max_output_current",
        "A",
        0.03,
        (1e-6, 100.0),
        "Current at which the output protects itself.",
    ),
    fixed("supply_current", "A", 1.4e-3, (1e-9, 1.0), "Current it takes for itself."),
    fixed(
        "noise_voltage",
        "V/√Hz",
        18e-9,
        (0.0, 1e-3),
        "Noise at its input, as a voltage. Sets the hiss with low source resistances.",
    ),
    fixed(
        "noise_current",
        "A/√Hz",
        0.01e-12,
        (0.0, 1e-6),
        "Noise current of each input. Sets the hiss with high source resistances.",
    ),
    fixed("noise_corner", "Hz", 100.0, (0.0, 1e7), "Below this frequency its noise rises as 1/f."),
    fixed("min_supply", "V", 5.0, (0.5, 100.0), "Total supply voltage it needs."),
    fixed("max_supply", "V", 36.0, POS, "Total supply voltage it survives. 0 for unlimited."),
    fixed("thermal_resistance", "K/W", 110.0, (0.1, 1e4), "Junction to ambient."),
];

const TL072: Preset = preset(
    "TL072",
    "JFET inputs, low noise. A standard for audio.",
    &[
        ("gain", 200e3),
        ("gain_bandwidth", 3e6),
        ("slew_rate", 13e6),
        ("bias_current", 65e-12),
        ("input_resistance", 1e12),
        ("max_output_current", 0.03),
        ("supply_current", 1.4e-3),
        ("noise_voltage", 1.8e-8),
        ("noise_current", 1e-14),
        ("noise_corner", 200.0),
        ("max_offset", 10e-3),
    ],
);

const NE5532: Preset = preset(
    "NE5532",
    "Low noise, drives 600 Ω. Found in mixing desks.",
    &[
        ("gain", 100e3),
        ("gain_bandwidth", 10e6),
        ("slew_rate", 9e6),
        ("bias_current", 200e-9),
        ("input_resistance", 300e3),
        ("output_resistance", 30.0),
        ("max_output_current", 0.038),
        ("supply_current", 4e-3),
        ("max_supply", 44.0),
        ("noise_voltage", 5e-9),
        ("noise_current", 7e-13),
        ("noise_corner", 50.0),
        ("max_offset", 4e-3),
    ],
);

const LM741: Preset = preset(
    "LM741",
    "The classic. Slow and noisy by today's standards.",
    &[
        ("gain", 200e3),
        ("gain_bandwidth", 1e6),
        ("slew_rate", 0.5e6),
        ("bias_current", 80e-9),
        ("input_resistance", 2e6),
        ("output_resistance", 75.0),
        ("max_output_current", 0.025),
        ("supply_current", 1.7e-3),
        ("min_supply", 10.0),
        ("noise_voltage", 2.2e-8),
        ("noise_current", 5e-13),
        ("noise_corner", 200.0),
        ("max_offset", 6e-3),
    ],
);

const LM358: Preset = preset(
    "LM358",
    "Works from a single supply, output reaches the negative rail.",
    &[
        ("gain", 100e3),
        ("gain_bandwidth", 0.7e6),
        ("slew_rate", 0.3e6),
        ("bias_current", -20e-9),
        ("input_resistance", 2e6),
        ("headroom_low", 0.02),
        ("output_resistance", 100.0),
        ("max_output_current", 0.03),
        ("supply_current", 0.35e-3),
        ("min_supply", 3.0),
        ("max_supply", 32.0),
        ("noise_voltage", 4e-8),
        ("noise_current", 2e-13),
        ("noise_corner", 20.0),
        ("max_offset", 7e-3),
    ],
);

const RC4558: Preset = preset(
    "RC4558",
    "The op-amp of the Tube Screamer.",
    &[
        ("gain", 200e3),
        ("gain_bandwidth", 3e6),
        ("slew_rate", 1.7e6),
        ("bias_current", 150e-9),
        ("input_resistance", 5e6),
        ("output_resistance", 75.0),
        ("max_output_current", 0.03),
        ("supply_current", 1.8e-3),
        ("noise_voltage", 7e-9),
        ("noise_current", 1.5e-13),
        ("noise_corner", 30.0),
        ("max_offset", 6e-3),
    ],
);

const OPA2134: Preset = preset(
    "OPA2134",
    "Low distortion, for high-quality audio.",
    &[
        ("gain", 1e6),
        ("gain_bandwidth", 8e6),
        ("slew_rate", 20e6),
        ("bias_current", 5e-12),
        ("input_resistance", 1e13),
        ("headroom_high", 1.0),
        ("headroom_low", 1.0),
        ("output_resistance", 10.0),
        ("max_output_current", 0.04),
        ("supply_current", 4e-3),
        ("noise_voltage", 8e-9),
        ("noise_current", 3e-15),
        ("noise_corner", 50.0),
        ("max_offset", 2e-3),
    ],
);

const MCP6002: Preset = preset(
    "MCP6002",
    "Output reaches both rails. For 1.8 to 6 V.",
    &[
        ("gain", 400e3),
        ("gain_bandwidth", 1e6),
        ("slew_rate", 0.6e6),
        ("bias_current", 1e-12),
        ("input_resistance", 1e13),
        ("headroom_high", 0.02),
        ("headroom_low", 0.02),
        ("max_output_current", 0.023),
        ("supply_current", 0.1e-3),
        ("min_supply", 1.8),
        ("max_supply", 7.0),
        ("noise_voltage", 2.8e-8),
        ("noise_current", 6e-16),
        ("noise_corner", 500.0),
        ("max_offset", 4.5e-3),
    ],
);

const LM3886: Preset = preset(
    "LM3886",
    "68 W power amplifier. Needs a heat sink and a gain of at least 10.",
    &[
        ("gain", 560e3),
        ("gain_bandwidth", 8e6),
        ("slew_rate", 19e6),
        ("bias_current", 200e-9),
        ("input_resistance", 1e6),
        ("headroom_high", 1.6),
        ("headroom_low", 2.5),
        ("output_resistance", 0.5),
        ("max_output_current", 11.5),
        ("supply_current", 50e-3),
        ("min_supply", 20.0),
        ("max_supply", 94.0),
        ("thermal_resistance", 4.0),
        ("noise_voltage", 1.7e-8),
        ("noise_current", 5e-13),
        ("noise_corner", 50.0),
        ("max_offset", 10e-3),
    ],
);

const TDA2030: Preset = preset(
    "TDA2030",
    "14 W power amplifier. Needs a heat sink.",
    &[
        ("gain", 30e3),
        ("gain_bandwidth", 5e6),
        ("slew_rate", 8e6),
        ("bias_current", 200e-9),
        ("input_resistance", 5e6),
        ("headroom_high", 2.0),
        ("headroom_low", 2.0),
        ("output_resistance", 0.8),
        ("max_output_current", 3.5),
        ("supply_current", 40e-3),
        ("min_supply", 12.0),
        ("max_supply", 36.0),
        ("thermal_resistance", 8.0),
        ("noise_voltage", 2e-8),
        ("noise_current", 5.4e-13),
        ("noise_corner", 50.0),
        ("max_offset", 20e-3),
    ],
);

const LM324: Preset = preset(
    "LM324",
    "Four in one chip. Works from a single supply, output reaches the negative rail.",
    &[
        ("gain", 100e3),
        ("gain_bandwidth", 1.2e6),
        ("slew_rate", 0.5e6),
        ("bias_current", -20e-9),
        ("input_resistance", 2e6),
        ("headroom_low", 0.02),
        ("output_resistance", 100.0),
        ("max_output_current", 0.03),
        ("supply_current", 0.175e-3),
        ("min_supply", 3.0),
        ("max_supply", 32.0),
        ("noise_voltage", 3.5e-8),
        ("noise_current", 2e-13),
        ("noise_corner", 20.0),
        ("max_offset", 7e-3),
    ],
);

const TL074: Preset = preset(
    "TL074",
    "Four in one chip. JFET inputs, low noise.",
    &[
        ("gain", 200e3),
        ("gain_bandwidth", 3e6),
        ("slew_rate", 13e6),
        ("bias_current", 65e-12),
        ("input_resistance", 1e12),
        ("max_output_current", 0.03),
        ("supply_current", 1.4e-3),
        ("noise_voltage", 1.8e-8),
        ("noise_current", 1e-14),
        ("noise_corner", 200.0),
        ("max_offset", 10e-3),
    ],
);

const JRC4558: Preset = preset(
    "JRC4558",
    "The Japanese 4558, as in the first Tube Screamers.",
    &[
        ("gain", 200e3),
        ("gain_bandwidth", 3e6),
        ("slew_rate", 1e6),
        ("bias_current", 25e-9),
        ("input_resistance", 5e6),
        ("output_resistance", 75.0),
        ("max_output_current", 0.03),
        ("supply_current", 1.8e-3),
        ("noise_voltage", 7e-9),
        ("noise_current", 1.5e-13),
        ("noise_corner", 30.0),
        ("max_offset", 6e-3),
    ],
);

pub const MODELS: &[ModelSpec] = &[
    ModelSpec {
        name: "opamp",
        about: "Amplifies the tiny difference between its inputs enormously. Feedback turns that into precision.",
        terminals: OPAMP_ENDS,
        params: OPAMP_PARAMS,
        states: &[
            st("clipping", "", "1 while the output is stuck at a supply rail."),
            st("current_limiting", "", "Output current as a fraction of its maximum."),
        ],
        presets: &[
            TL072, TL074, NE5532, LM741, LM358, LM324, RC4558, JRC4558, OPA2134, MCP6002, LM3886,
            TDA2030,
        ],
        build: opamp,
    },
    ModelSpec {
        name: "opamp_dual",
        about: "Two op-amps in one chip with shared supply pins, in the order of its eight legs.",
        terminals: &[
            t("out_a", "Output of amplifier A."),
            t("in-_a", "Inverting input of amplifier A."),
            t("in+_a", "Non-inverting input of amplifier A."),
            t("v-", "Negative supply."),
            t("in+_b", "Non-inverting input of amplifier B."),
            t("in-_b", "Inverting input of amplifier B."),
            t("out_b", "Output of amplifier B."),
            t("v+", "Positive supply."),
        ],
        params: OPAMP_PARAMS,
        states: &[
            st("clipping_a", "", "1 while output A is stuck at a supply rail."),
            st("current_limiting_a", "", "Current of output A as a fraction of its maximum."),
            st("clipping_b", "", "1 while output B is stuck at a supply rail."),
            st("current_limiting_b", "", "Current of output B as a fraction of its maximum."),
        ],
        presets: &[TL072, NE5532, LM358, RC4558, JRC4558, OPA2134, MCP6002],
        build: opamp_dual,
    },
    ModelSpec {
        name: "opamp_quad",
        about: "Four op-amps in one chip with shared supply pins, in the order of its fourteen legs.",
        terminals: &[
            t("out_a", "Output of amplifier A."),
            t("in-_a", "Inverting input of amplifier A."),
            t("in+_a", "Non-inverting input of amplifier A."),
            t("v+", "Positive supply."),
            t("in+_b", "Non-inverting input of amplifier B."),
            t("in-_b", "Inverting input of amplifier B."),
            t("out_b", "Output of amplifier B."),
            t("out_c", "Output of amplifier C."),
            t("in-_c", "Inverting input of amplifier C."),
            t("in+_c", "Non-inverting input of amplifier C."),
            t("v-", "Negative supply."),
            t("in+_d", "Non-inverting input of amplifier D."),
            t("in-_d", "Inverting input of amplifier D."),
            t("out_d", "Output of amplifier D."),
        ],
        params: OPAMP_PARAMS,
        states: &[
            st("clipping_a", "", "1 while output A is stuck at a supply rail."),
            st("current_limiting_a", "", "Current of output A as a fraction of its maximum."),
            st("clipping_b", "", "1 while output B is stuck at a supply rail."),
            st("current_limiting_b", "", "Current of output B as a fraction of its maximum."),
            st("clipping_c", "", "1 while output C is stuck at a supply rail."),
            st("current_limiting_c", "", "Current of output C as a fraction of its maximum."),
            st("clipping_d", "", "1 while output D is stuck at a supply rail."),
            st("current_limiting_d", "", "Current of output D as a fraction of its maximum."),
        ],
        presets: &[LM324, TL074],
        build: opamp_quad,
    },
    ModelSpec {
        name: "regulator",
        about: "Turns a higher, wavering voltage into a steady lower one.",
        terminals: REG_PINS,
        params: REG_PARAMS,
        states: &[st("dropout", "", "1 while the input is too low to regulate.")],
        presets: &[
            preset("7805", "5 V.", &[("voltage", 5.0)]),
            preset("7809", "9 V.", &[("voltage", 9.0)]),
            preset(
                "78L05",
                "5 V, up to 100 mA. As small as a transistor.",
                &[
                    ("voltage", 5.0),
                    ("bias_current", 3.8e-3),
                    ("ripple_rejection", 49.0),
                    ("output_resistance", 0.15),
                    SMALL.0,
                    SMALL.1,
                    SMALL.2,
                    SMALL.3,
                    SMALL.4,
                ],
            ),
            preset(
                "78L09",
                "9 V, up to 100 mA. As small as a transistor.",
                &[
                    ("voltage", 9.0),
                    ("bias_current", 4.1e-3),
                    ("ripple_rejection", 44.0),
                    ("output_resistance", 0.19),
                    SMALL.0,
                    SMALL.1,
                    SMALL.2,
                    SMALL.3,
                    SMALL.4,
                ],
            ),
            preset("7812", "12 V.", &[("voltage", 12.0)]),
            preset("7815", "15 V.", &[("voltage", 15.0)]),
            preset(
                "LM317",
                "Adjustable: holds 1.25 V between out and adjust.",
                &[
                    ("voltage", 1.25),
                    ("bias_current", 50e-6),
                    ("ripple_rejection", 65.0),
                    ("max_input", 40.0),
                ],
            ),
        ],
        build: regulator_positive,
    },
    ModelSpec {
        name: "regulator_negative",
        about: "Regulator for negative supplies. Its input and output are below the common terminal.",
        terminals: REG_PINS,
        params: REG_PARAMS,
        states: &[st("dropout", "", "1 while the input is not negative enough to regulate.")],
        presets: &[
            preset("7905", "-5 V.", &[("voltage", 5.0), ("ripple_rejection", 60.0)]),
            preset("7912", "-12 V.", &[("voltage", 12.0), ("ripple_rejection", 60.0)]),
            preset("7915", "-15 V.", &[("voltage", 15.0), ("ripple_rejection", 60.0)]),
            preset(
                "LM337",
                "Adjustable: holds 1.25 V between adjust and out.",
                &[
                    ("voltage", 1.25),
                    ("bias_current", 65e-6),
                    ("ripple_rejection", 60.0),
                    ("max_input", 40.0),
                ],
            ),
        ],
        build: regulator_negative,
    },
    ModelSpec {
        name: "timer_555",
        about: "Two comparators and a memory. Makes pulses, blinks and tones.",
        terminals: &[
            t("gnd", "Ground."),
            t("trigger", "Starts the output when it falls below a third of the supply."),
            t("out", "Output."),
            t("reset", "Holds the output low when pulled low."),
            t("control", "Upper threshold, normally two thirds of the supply."),
            t("threshold", "Ends the output when it rises above `control`."),
            t("discharge", "Connected to ground while the output is low."),
            t("vcc", "Supply."),
        ],
        params: &[
            fixed("max_supply", "V", 16.0, POS, "Supply voltage it survives. 0 for unlimited."),
            fixed("supply_current", "A", 3e-3, (0.0, 1.0), "Current it takes for itself at 5 V."),
            fixed("thermal_resistance", "K/W", 100.0, (0.1, 1e4), "Junction to ambient."),
        ],
        states: &[st("output_high", "", "1 while the output is high.")],
        presets: &[],
        build: timer_555,
    },
    ModelSpec {
        name: "lm386",
        about: "Complete small loudspeaker amplifier, simulated down to its 14 transistors.",
        terminals: &[
            t("gain1", "Gain. A capacitor to `gain8` raises it from 20 to 200."),
            t("in-", "Inverting input."),
            t("in+", "Non-inverting input."),
            t("gnd", "Ground."),
            t("out", "Output. Rests at half the supply, so couple it with a capacitor."),
            t("vs", "Supply, 4 to 12 V."),
            t("bypass", "Supply noise filter."),
            t("gain8", "Gain, see `gain1`."),
        ],
        params: &[
            fixed("max_supply", "V", 15.0, POS, "Supply voltage it survives. 0 for unlimited."),
            fixed("thermal_resistance", "K/W", 107.0, (0.1, 1e4), "Junction to ambient."),
        ],
        states: &[],
        presets: &[],
        build: lm386,
    },
];

fn opamp(b: &mut Builder) {
    let pins = [0, 1, 2, 3, 4].map(|i| b.pin(i));
    amplifier(b, pins, ["clipping", "current_limiting"]);
    amplifier_package(b, pins[3], pins[4]);
}
fn opamp_dual(b: &mut Builder) {
    let (vp, vn) = (b.pin(7), b.pin(3));
    for (pins, names) in [
        ([2, 1, 0], ["clipping_a", "current_limiting_a"]),
        ([4, 5, 6], ["clipping_b", "current_limiting_b"]),
    ] {
        let [inp, inn, out] = pins.map(|i| b.pin(i));
        amplifier(b, [inp, inn, out, vp, vn], names);
    }
    amplifier_package(b, vp, vn);
}
fn opamp_quad(b: &mut Builder) {
    let (vp, vn) = (b.pin(3), b.pin(10));
    for (pins, names) in [
        ([2, 1, 0], ["clipping_a", "current_limiting_a"]),
        ([4, 5, 6], ["clipping_b", "current_limiting_b"]),
        ([9, 8, 7], ["clipping_c", "current_limiting_c"]),
        ([11, 12, 13], ["clipping_d", "current_limiting_d"]),
    ] {
        let [inp, inn, out] = pins.map(|i| b.pin(i));
        amplifier(b, [inp, inn, out, vp, vn], names);
    }
    amplifier_package(b, vp, vn);
}

/// Lets a steady current flow into two inputs of a chip while it has a supply.
pub(super) fn input_bias(b: &mut Builder, inputs: [(Nd, f64); 2], vp: Nd, vn: Nd) {
    if inputs.iter().any(|(_, amps)| *amps != 0.0) {
        let [(p, _), (q, _)] = inputs;
        b.nonlinear(
            InputBias(inputs.map(|(_, amps)| amps)),
            1.0,
            [(p, vn), (q, vn), (vp, vn)],
            inputs.map(|(pin, amps)| if amps > 0.0 { (pin, vn) } else { (vp, pin) }),
            [true; 2],
        );
    }
}

/// One amplifier between its supplies. `names` are those of its states.
fn amplifier(b: &mut Builder, [inp, inn, out, vp, vn]: [Nd; 5], names: [&str; 2]) {
    let (gain, gbw, slew) = (b.p("gain"), b.p("gain_bandwidth"), b.p("slew_rate"));
    let r_out = b.p("output_resistance");
    const CC: f64 = 20e-12;
    let gm = TAU * gbw * CC;
    let (high, low) = (b.p("headroom_high"), b.p("headroom_low"));
    let i_max = b.p("max_output_current");
    let eq = OpAmp {
        gm,
        i_max: slew * CC,
        cc: CC,
        g_load: gm / gain,
        offset: b.p("offset"),
        headroom_high: high,
        headroom_low: low,
        r_out,
        i_short: i_max,
        i_quiescent: b.p("supply_current"),
        v_min: 0.5 * b.p("min_supply"),
    };
    let g = b.node();
    let u = b.nonlinear(
        eq,
        1.0,
        [(inp, inn), (g, vn), (out, vn), (vp, vn)],
        [(vn, g), (g, vn), (vp, out), (out, vn), (vp, vn)],
        [false, false, true, true, true],
    );
    let (en, i_n, corner) = (b.p("noise_voltage"), b.p("noise_current"), b.p("noise_corner"));
    // Noise voltage at the input is a noise current after the input stage.
    b.noise(vn, g, corner, move |_| (gm * en).powi(2));
    for input in [inp, inn] {
        if i_n > 0.0 {
            b.noise(input, vn, corner, move |_| i_n * i_n);
        }
    }
    let (ri, ci, ib) = (b.p("input_resistance"), b.p("input_capacitance"), b.p("bias_current"));
    b.r(inp, inn, ri);
    b.c(inp, inn, ci);
    input_bias(b, [(inp, ib), (inn, ib)], vp, vn);
    // The gain node settles just short of its limits, by up to 50 mV.
    b.state(names[0], move |v| {
        let (x, span) = (v.v(g, vn), v.v(vp, vn));
        f64::from(u8::from(span > 1.0 && (x > span - high - 0.05 || x < low + 0.05)))
    });
    b.state(names[1], move |v| (v.s.cur[u.cur + 2] - v.s.cur[u.cur + 3]).abs() / i_max);
}

/// What the amplifiers in one chip share.
fn amplifier_package(b: &mut Builder, vp: Nd, vn: Nd) {
    let max = b.p("max_supply");
    b.rating(Cause::OverVoltage, max, move |v| v.v(vp, vn));
    // Supply connected backwards: the substrate diode conducts and burns out.
    b.rating(Cause::ReverseVoltage, 0.7, move |v| v.v(vn, vp));
    let r = b.p("thermal_resistance");
    b.heat_path(0.3 * r, 0.02, 0.7 * r, if r < 20.0 { 100.0 } else { 8.0 }, 150.0);
}

fn regulator_positive(b: &mut Builder) {
    regulator(b, 1.0);
}
fn regulator_negative(b: &mut Builder) {
    regulator(b, -1.0);
}

fn regulator(b: &mut Builder, sign: f64) {
    let (vin, com, out) = (b.pin(0), b.pin(1), b.pin(2));
    let i = b.quantity();
    let dropout = b.p("dropout");
    let eq = Regulator {
        v_ref: b.p("voltage"),
        dropout,
        i_limit: b.p("current_limit"),
        r_out: b.p("output_resistance"),
        i_bias: b.p("bias_current"),
        feedthrough: 10f64.powf(-b.p("ripple_rejection") / 20.0),
        t_shutdown: 150.0,
    };
    b.nonlinear(
        eq,
        sign,
        [(vin, out), (out, com), (i, Nd::GND)],
        [(vin, out), (vin, com), (i, Nd::GND)],
        [true, true, false],
    );
    // Gives the output a defined, stable high-frequency behaviour.
    b.c(out, com, 10e-9);
    // Holds the output while nothing else does.
    b.r(out, com, 100e3);
    b.state("dropout", move |v| {
        f64::from(u8::from(sign * v.v(vin, com) > 1.0 && sign * v.v(vin, out) < dropout + 0.02))
    });
    let max = b.p("max_input");
    b.rating(Cause::OverVoltage, max, move |v| sign * v.v(vin, com));
    b.rating(Cause::ReverseVoltage, 0.7, move |v| sign * v.v(com, vin));
    let (jc, ca) = (b.p("junction_to_case"), b.p("case_to_ambient"));
    b.heat_path(jc, 0.02, ca, (600.0 / ca).clamp(4.0, 200.0), 200.0);
    b.fails_short(0, 2, 0.5);
}

fn timer_555(b: &mut Builder) {
    let (gnd, trig, out, reset) = (b.pin(0), b.pin(1), b.pin(2), b.pin(3));
    let (ctrl, thresh, dis, vcc) = (b.pin(4), b.pin(5), b.pin(6), b.pin(7));
    let third = b.node();
    b.r(vcc, ctrl, 5e3);
    b.r(ctrl, third, 5e3);
    b.r(third, gnd, 5e3);
    for p in [trig, thresh] {
        b.r(p, gnd, 20e6);
    }
    b.r(reset, gnd, 1e6);
    let high = b.aux(1);
    let at = [gnd, trig, reset, ctrl, thresh, third, vcc].map(|n| n.u as usize);
    b.latch(move |x, _, aux| {
        let [g, tr, rs, c, th, third, vcc] = at.map(|i| x[i]);
        let next = if rs - g < 0.7 || vcc - g < 2.0 {
            0.0
        } else if tr < third {
            1.0
        } else if th > c {
            0.0
        } else {
            aux[high]
        };
        std::mem::replace(&mut aux[high], next) != next
    });
    let on = move |v: &crate::circuit::View| v.s.aux[high] > 0.5;
    // Output high sits a diode drop or two below the supply.
    let top = b.node();
    b.v(vcc, top, 1.0, Wave::Const(1.2));
    b.r(top, gnd, 1e6);
    b.g_var(top, out, move |v| if on(v) { 0.1 } else { 1e-9 });
    b.g_var(out, gnd, move |v| if on(v) { 1e-9 } else { 0.1 });
    b.g_var(dis, gnd, move |v| if on(v) { 1e-9 } else { 0.1 });
    let iq = b.p("supply_current");
    b.r(vcc, gnd, 5.0 / iq.max(1e-9));
    b.state("output_high", move |v| v.s.aux[high]);
    let max = b.p("max_supply");
    b.rating(Cause::OverVoltage, max, move |v| v.v(vcc, gnd));
    b.rating(Cause::ReverseVoltage, 0.7, move |v| v.v(gnd, vcc));
    let r = b.p("thermal_resistance");
    b.heat_path(0.3 * r, 0.02, 0.7 * r, 8.0, 150.0);
}

/// Junction temperatures inside one chip are shared, as in the real part.
fn lm386(b: &mut Builder) {
    let (g1, inn, inp, gnd) = (b.pin(0), b.pin(1), b.pin(2), b.pin(3));
    let (out, vs, byp, g8) = (b.pin(4), b.pin(5), b.pin(6), b.pin(7));
    let transistor =
        |b: &mut Builder, sign: f64, area: f64, bf: f64, c: Nd, base: Nd, e: Nd, noisy: bool| {
            let q = Bjt {
                is: 1e-14 * area,
                bf,
                nf: 1.0,
                per_vaf: 1.0 / 100.0,
                per_ikf: 1.0 / (0.05 * area),
                ise: 0.0,
                ne: 1.5,
                br: 4.0,
                nr: 1.0,
                per_var: 1.0 / 1e9,
                per_ikr: 1.0 / 1e9,
                isc: 0.0,
                nc: 2.0,
                be: Graded::new(1e-12 * area.sqrt(), 0.75, 0.33),
                bc: Graded::new(1e-12 * area.sqrt(), 0.75, 0.33),
                tf: if sign > 0.0 { 0.4e-9 } else { 20e-9 },
                tr: 10e-9,
                eg: 1.11,
                xti: 3.0,
                xtb: 1.5,
            };
            let u = b.transistor(q, sign, c, base, e);
            // What comes after the input stage adds nothing one could hear.
            if noisy {
                b.transistor_noise(u, c, base, e, 1e3);
            }
        };
    let (npn, pnp) = (400.0, 200.0);
    let (n1, n2, n3, n4, n5) = (b.node(), b.node(), b.node(), b.node(), b.node());
    transistor(b, -1.0, 1.0, pnp, gnd, inn, n1, true);
    b.r(inn, gnd, 50e3);
    transistor(b, -1.0, 1.0, pnp, gnd, inp, n2, true);
    b.r(inp, gnd, 50e3);
    // Differential pair with its gain-setting and feedback resistors.
    transistor(b, -1.0, 1.0, pnp, n3, n1, n5, true);
    transistor(b, -1.0, 1.0, pnp, n4, n2, g1, true);
    b.r(vs, byp, 15e3);
    b.r(byp, n5, 15e3);
    b.r(n5, g8, 150.0);
    b.r(g8, g1, 1.35e3);
    b.r(g1, out, 15e3);
    transistor(b, 1.0, 1.0, npn, n3, n3, gnd, true);
    transistor(b, 1.0, 1.0, npn, n4, n3, gnd, true);
    // Voltage gain stage with its compensation, and current source load.
    let (n17, n2b, n10, n9, n18) = (b.node(), b.node(), b.node(), b.node(), b.node());
    transistor(b, 1.0, 1.0, npn, n17, n4, gnd, false);
    b.c(n4, n17, 15e-12);
    // The bias current of about 1.5 mA is set by a resistor, so it
    // fades with the supply voltage.
    b.r(n2b, gnd, 5.6e3);
    transistor(b, -1.0, 1.0, pnp, n10, n2b, vs, false);
    transistor(b, -1.0, 1.0, pnp, n2b, n2b, vs, false);
    // Quasi-complementary output stage.
    transistor(b, -1.0, 1.0, pnp, n18, n17, out, false);
    transistor(b, 1.0, 100.0, npn, n10, n10, n9, false);
    transistor(b, 1.0, 100.0, npn, n9, n9, n17, false);
    transistor(b, 1.0, 100.0, npn, vs, n10, out, false);
    transistor(b, 1.0, 100.0, npn, out, n18, gnd, false);
    let max = b.p("max_supply");
    b.rating(Cause::OverVoltage, max, move |v| v.v(vs, gnd));
    b.rating(Cause::ReverseVoltage, 0.7, move |v| v.v(gnd, vs));
    let r = b.p("thermal_resistance");
    b.heat_path(0.3 * r, 0.02, 0.7 * r, 8.0, 150.0);
}
