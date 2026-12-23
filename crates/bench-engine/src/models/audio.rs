//! Transducers and the ports that connect a circuit to real sound.

use crate::circuit::{Builder, Cause, Nd};
use crate::devices::semiconductors::{Graded, Jfet};
use crate::noise::thermal;
use crate::spec::*;
use crate::wave::Wave;
use std::f64::consts::TAU;

const POS: (f64, f64) = (0.0, 1e12);
const PAIR: &[Terminal] = &[t("plus", "Positive terminal."), t("minus", "Negative terminal.")];
/// Pressure of a loud voice close to a microphone, about 94 dB: 1 pascal.
const P_GAIN: Param = knob("level", "", 1.0, (0.0, 1e3), "Size of the incoming signal.");

pub const MODELS: &[ModelSpec] = &[
    ModelSpec {
        name: "audio_input",
        about: "Brings sound from a file or your computer into the circuit as a line-level voltage.",
        terminals: &[t("out", "Signal."), t("ref", "Signal return.")],
        params: &[
            P_GAIN,
            fixed("full_scale", "V", 1.0, (0.0, 1e3), "Peak voltage of a full-scale sample."),
            fixed("output_resistance", "Ω", 100.0, (1e-6, 1e6), "Output resistance."),
        ],
        states: &[],
        presets: &[],
        build: audio_input,
    },
    ModelSpec {
        name: "audio_output",
        about: "Sends the voltage at this point to your computer's speakers.",
        terminals: &[t("in", "Signal."), t("ref", "Signal return.")],
        params: &[
            P_GAIN,
            fixed("full_scale", "V", 1.0, (1e-6, 1e6), "Peak voltage that plays at full volume."),
            fixed("input_resistance", "Ω", 10e3, (0.1, 1e9), "Load it puts on the circuit."),
        ],
        states: &[],
        presets: &[],
        build: audio_output,
    },
    ModelSpec {
        name: "speaker",
        about: "A coil in a magnet moves a cone. The moving cone pushes back as voltage, so its impedance varies with frequency.",
        terminals: PAIR,
        params: &[
            fixed("re", "Ω", 6.4, (0.1, 1e4), "Resistance of the voice coil."),
            fixed("le", "H", 0.5e-3, (0.0, 1.0), "Inductance of the voice coil."),
            fixed("bl", "T·m", 7.0, (0.01, 1e3), "Force per ampere."),
            fixed("mms", "kg", 0.015, (1e-7, 10.0), "Moving mass, including air."),
            fixed("fs", "Hz", 50.0, (1.0, 1e5), "Free-air resonance.")
                .varies(Spread::Relative(0.15)),
            fixed("qms", "", 3.5, (0.1, 100.0), "Mechanical damping. Higher rings longer."),
            fixed("sd", "m²", 0.022, (1e-6, 1.0), "Cone area."),
            fixed("xmax", "m", 4e-3, (1e-6, 0.1), "Cone travel before it is overdriven."),
            fixed("power_rating", "W", 40.0, (1e-3, 1e5), "Heat the voice coil can shed."),
            P_GAIN,
        ],
        states: &[
            st("displacement", "m", "Position of the cone. Positive is outwards."),
            st("velocity", "m/s", "Speed of the cone."),
            st("pressure", "Pa", "Sound pressure one metre in front."),
        ],
        presets: &[
            preset(
                "6.5 inch woofer",
                "Bass-midrange driver, 8 Ω.",
                &[
                    ("re", 6.4),
                    ("le", 0.5e-3),
                    ("bl", 7.0),
                    ("mms", 0.015),
                    ("fs", 50.0),
                    ("qms", 3.5),
                    ("sd", 0.0133),
                    ("xmax", 4e-3),
                    ("power_rating", 40.0),
                ],
            ),
            preset(
                "12 inch guitar",
                "Guitar speaker, 8 Ω.",
                &[
                    ("re", 6.6),
                    ("le", 0.6e-3),
                    ("bl", 14.0),
                    ("mms", 0.03),
                    ("fs", 75.0),
                    ("qms", 6.0),
                    ("sd", 0.053),
                    ("xmax", 1.5e-3),
                    ("power_rating", 60.0),
                ],
            ),
            preset(
                "3 inch full range",
                "Small radio speaker, 8 Ω.",
                &[
                    ("re", 7.2),
                    ("le", 0.15e-3),
                    ("bl", 3.2),
                    ("mms", 0.0022),
                    ("fs", 140.0),
                    ("qms", 4.0),
                    ("sd", 0.0032),
                    ("xmax", 1.5e-3),
                    ("power_rating", 5.0),
                ],
            ),
            preset(
                "1 inch tweeter",
                "Dome tweeter for the high notes, 8 Ω. Bass destroys it.",
                &[
                    ("re", 6.4),
                    ("le", 0.05e-3),
                    ("bl", 2.5),
                    ("mms", 0.0004),
                    ("fs", 900.0),
                    ("qms", 2.0),
                    ("sd", 0.0007),
                    ("xmax", 0.5e-3),
                    ("power_rating", 20.0),
                ],
            ),
            preset(
                "small 0.5 W",
                "The small round speaker of electronics kits, 8 Ω.",
                &[
                    ("re", 7.4),
                    ("le", 0.07e-3),
                    ("bl", 1.3),
                    ("mms", 0.0008),
                    ("fs", 350.0),
                    ("qms", 5.0),
                    ("sd", 0.0012),
                    ("xmax", 0.7e-3),
                    ("power_rating", 0.5),
                ],
            ),
            preset(
                "headphone 32 ohm",
                "One earpiece of a pair of headphones.",
                &[
                    ("re", 31.0),
                    ("le", 0.08e-3),
                    ("bl", 1.6),
                    ("mms", 0.0002),
                    ("fs", 90.0),
                    ("qms", 2.0),
                    ("sd", 0.0009),
                    ("xmax", 0.5e-3),
                    ("power_rating", 0.1),
                ],
            ),
        ],
        build: speaker,
    },
    ModelSpec {
        name: "electret_microphone",
        about: "A charged membrane driving a built-in transistor. Needs a resistor to a positive supply.",
        terminals: &[t("out", "Output and supply."), t("gnd", "Ground, connected to the case.")],
        params: &[
            P_GAIN,
            fixed("sensitivity", "V", 0.02, (0.0, 1.0), "Capsule voltage for a full-scale sound.")
                .varies(Spread::Relative(0.4)),
            fixed("current", "A", 0.3e-3, (1e-6, 0.01), "Current it draws."),
            fixed("max_voltage", "V", 10.0, POS, "Rated supply voltage. 0 for unlimited."),
        ],
        states: &[],
        presets: &[],
        build: electret,
    },
    ModelSpec {
        name: "dynamic_microphone",
        about: "A tiny speaker in reverse: sound moves a coil in a magnet. Needs no supply.",
        terminals: PAIR,
        params: &[
            P_GAIN,
            fixed("sensitivity", "V", 0.01, (0.0, 1.0), "Peak voltage for a full-scale sound."),
            fixed("resistance", "Ω", 200.0, (0.1, 1e5), "Resistance of the coil."),
            fixed("inductance", "H", 0.5e-3, (0.0, 1.0), "Inductance of the coil."),
        ],
        states: &[],
        presets: &[],
        build: dynamic_microphone,
    },
    ModelSpec {
        name: "guitar_pickup",
        about: "Thousands of turns around magnets under the strings. Its inductance and the cable's capacitance shape the tone.",
        terminals: PAIR,
        params: &[
            P_GAIN,
            fixed("sensitivity", "V", 0.3, (0.0, 10.0), "Peak voltage for a full-scale signal."),
            fixed("inductance", "H", 2.5, (1e-3, 100.0), "Inductance of the coil."),
            fixed("resistance", "Ω", 6e3, (1.0, 1e6), "Resistance of the coil."),
            fixed("capacitance", "F", 110e-12, (0.0, 1e-6), "Capacitance of the coil."),
            fixed(
                "eddy_loss",
                "Ω",
                500e3,
                (1.0, 1e12),
                "Losses in magnets and cover, as a parallel resistance.",
            ),
        ],
        states: &[],
        presets: &[
            preset(
                "single coil",
                "Bright, with a clear resonance.",
                &[
                    ("sensitivity", 0.2),
                    ("inductance", 2.4),
                    ("resistance", 5.8e3),
                    ("capacitance", 100e-12),
                    ("eddy_loss", 600e3),
                ],
            ),
            preset(
                "humbucker",
                "Louder and darker, and cancels hum.",
                &[
                    ("sensitivity", 0.4),
                    ("inductance", 4.6),
                    ("resistance", 8e3),
                    ("capacitance", 130e-12),
                    ("eddy_loss", 300e3),
                ],
            ),
        ],
        build: pickup,
    },
];

fn port(b: &mut Builder, scale: f64) -> Wave {
    Wave::Port { port: b.input_port(), gain: b.live("level"), scale }
}

fn audio_input(b: &mut Builder) {
    let (p, m) = (b.pin(0), b.pin(1));
    let (r, scale) = (b.p("output_resistance"), b.p("full_scale"));
    let wave = port(b, scale);
    b.v(p, m, r, wave);
    b.heat_path(1.0, 1.0, 1.0, 10.0, 0.0);
}

fn audio_output(b: &mut Builder) {
    let (p, m) = (b.pin(0), b.pin(1));
    let r = b.p("input_resistance");
    b.r(p, m, r);
    let (level, scale) = (b.live("level"), 1.0 / b.p("full_scale"));
    b.output_port(move |v| v.v(p, m) * v.s.ctl[level] * scale);
    b.heat_path(1.0, 1.0, 1.0, 10.0, 0.0);
}

fn speaker(b: &mut Builder) {
    let (p, m) = (b.pin(0), b.pin(1));
    let (re, le, bl, mms) = (b.p("re"), b.p("le"), b.p("bl"), b.p("mms"));
    let (fs, qms, sd) = (b.p("fs"), b.p("qms"), b.p("sd"));
    // The mechanics seen from the electrical side: mass acts as a capacitor,
    // the suspension as an inductor and its friction as a resistor. Voltage
    // across them is cone speed times `bl`, flux is displacement times `bl`.
    let w = TAU * fs;
    let compliance = 1.0 / (w * w * mms);
    let friction = w * mms / qms;
    let x = b.node();
    let motion = b.node();
    b.l(p, x, le, 1e-3);
    let d = b.device_index();
    let copper = 3.9e-3;
    b.g_var(x, motion, move |v| 1.0 / (re * (1.0 + copper * (v.s.tj[d] - 25.0)).max(0.5)));
    b.abstracted(|b| b.r(motion, m, bl * bl / friction));
    let mass = b.capacitance(motion, m, mms / (bl * bl));
    let spring = b.l(motion, m, compliance * bl * bl, 0.0);
    b.state("displacement", move |v| v.s.q[spring.q] / bl);
    b.state("velocity", move |v| v.v(motion, m) / bl);
    const AIR: f64 = 1.2;
    let pressure = move |v: &crate::circuit::View| {
        let acceleration = v.s.iq[mass] * bl / mms;
        AIR * sd * acceleration / TAU
    };
    b.state("pressure", pressure);
    let level = b.live("level");
    // 94 dB (1 Pa) plays at a fifth of full volume, leaving room for peaks.
    b.output_port(move |v| 0.2 * pressure(v) * v.s.ctl[level]);
    let xmax = b.p("xmax");
    b.rating(Cause::OverTravel, 1.8 * xmax, move |v| (v.s.q[spring.q] / bl).abs());
    let r = 155.0 / b.p("power_rating");
    b.heat_path(0.6 * r, 2.0, 0.4 * r, 200.0, 180.0);
}

fn electret(b: &mut Builder) {
    let (out, gnd) = (b.pin(0), b.pin(1));
    let i = b.p("current");
    const VTO: f64 = -0.6;
    let jfet = Jfet {
        vto: VTO,
        beta: i / (VTO * VTO),
        lambda: 5e-3,
        is: 1e-14,
        gs: Graded::new(3e-12, 0.8, 0.5),
        gd: Graded::new(1e-12, 0.8, 0.5),
    };
    let gate = b.node();
    let scale = b.p("sensitivity");
    let wave = port(b, scale);
    b.v(gate, gnd, 1e6, wave);
    b.nonlinear(
        jfet.clone(),
        1.0,
        [(gate, gnd), (gate, out)],
        [(out, gnd), (gate, gnd), (gate, out)],
        [true; 3],
    );
    // A capsule's own noise, about 60 dB below a loud voice, is mostly that of
    // the resistor that biases its gate. Seen at the output it is `gm` times it.
    let d = b.device_index();
    b.noise(out, gnd, 100.0, move |v| {
        let gm = jfet.conductance(v.v(gate, gnd), v.v(gate, out)).0;
        thermal(1e6, v.s.tc[d]) * gm * gm
    });
    let max = b.p("max_voltage");
    b.rating(Cause::OverVoltage, max, move |v| v.v(out, gnd));
    b.rating(Cause::ReverseVoltage, 1.0, move |v| v.v(gnd, out));
    b.heat_path(100.0, 0.05, 300.0, 5.0, 125.0);
}

fn dynamic_microphone(b: &mut Builder) {
    let (p, m) = (b.pin(0), b.pin(1));
    let (r, l, scale) = (b.p("resistance"), b.p("inductance"), b.p("sensitivity"));
    let x = b.node();
    let wave = port(b, scale);
    b.v(x, m, 1e-3, wave);
    b.l(p, x, l, r);
    b.heat_path(50.0, 0.1, 150.0, 10.0, 125.0);
}

fn pickup(b: &mut Builder) {
    let (p, m) = (b.pin(0), b.pin(1));
    let (r, l, scale) = (b.p("resistance"), b.p("inductance"), b.p("sensitivity"));
    let x: Nd = b.node();
    let wave = port(b, scale);
    b.v(x, m, 1e-3, wave);
    b.l(p, x, l, r);
    let (c, loss) = (b.p("capacitance"), b.p("eddy_loss"));
    b.c(p, m, c);
    b.r(p, m, loss);
    b.heat_path(50.0, 0.1, 150.0, 10.0, 125.0);
}
