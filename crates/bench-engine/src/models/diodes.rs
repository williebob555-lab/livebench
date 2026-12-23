//! Diodes of all kinds.

use crate::circuit::{Builder, Cause, Nd, Unit};
use crate::devices::semiconductors::{Diode, Graded};
use crate::noise::shot;
use crate::spec::*;

const POS: (f64, f64) = (0.0, 1e12);
const CURRENT: (f64, f64) = (1e-30, 1.0);

const ENDS: &[Terminal] =
    &[t("anode", "Current enters here."), t("cathode", "Current leaves here, marked with a band.")];

const P_IS: Param =
    fixed("is", "A", 2.5e-9, CURRENT, "Saturation current. Sets the forward voltage.")
        .varies(Spread::Relative(0.5));
const P_N: Param = fixed("n", "", 1.75, (0.5, 10.0), "Emission coefficient. Sets the steepness.");
const P_RS: Param = fixed("rs", "Ω", 0.57, POS, "Series resistance.");
const P_CJ: Param = fixed("cj", "F", 4e-12, (0.0, 1e-3), "Junction capacitance at 0 V.");
const P_VJ: Param = fixed("vj", "V", 0.75, (0.1, 5.0), "Junction potential.");
const P_M: Param = fixed("m", "", 0.333, (0.01, 0.95), "Grading coefficient.");
const P_TT: Param = fixed("tt", "s", 12e-9, (0.0, 1.0), "Transit time. Sets reverse recovery.");
const P_EG: Param = fixed("eg", "eV", 1.11, (0.1, 5.0), "Band gap.");
const P_XTI: Param =
    fixed("xti", "", 3.0, (0.0, 10.0), "Temperature exponent of the saturation current.");
const P_IMAX: Param =
    fixed("max_current", "A", 0.3, POS, "Rated forward current. 0 for unlimited.");
const P_RTH: Param = fixed("thermal_resistance", "K/W", 350.0, (0.01, 1e5), "Junction to ambient.");
const P_TMAX: Param =
    fixed("max_temperature", "°C", 175.0, (0.0, 1e3), "Junction temperature it survives.");

pub const MODELS: &[ModelSpec] = &[
    ModelSpec {
        name: "diode",
        about: "Lets current through in one direction only.",
        terminals: ENDS,
        params: &[
            P_IS,
            P_N,
            P_RS,
            fixed("bv", "V", 100.0, POS, "Reverse voltage at which it breaks down. 0 for never."),
            P_CJ,
            P_VJ,
            P_M,
            P_TT,
            P_EG,
            P_XTI,
            P_IMAX,
            P_RTH,
            P_TMAX,
        ],
        states: &[],
        presets: &[
            preset(
                "1N4148",
                "Fast small-signal diode.",
                &[
                    ("is", 2.52e-9),
                    ("n", 1.752),
                    ("rs", 0.568),
                    ("bv", 110.0),
                    ("cj", 4e-12),
                    ("vj", 0.75),
                    ("m", 0.333),
                    ("tt", 20e-9),
                    ("max_current", 0.3),
                    ("thermal_resistance", 350.0),
                ],
            ),
            preset(
                "1N4001",
                "1 A rectifier, 50 V.",
                &[
                    ("is", 14.11e-9),
                    ("n", 1.984),
                    ("rs", 33.9e-3),
                    ("bv", 75.0),
                    ("cj", 25.9e-12),
                    ("vj", 0.325),
                    ("m", 0.44),
                    ("tt", 5.7e-6),
                    ("max_current", 1.0),
                    ("thermal_resistance", 65.0),
                ],
            ),
            preset(
                "1N4007",
                "1 A rectifier, 1000 V.",
                &[
                    ("is", 7.03e-9),
                    ("n", 1.8),
                    ("rs", 34.2e-3),
                    ("bv", 1100.0),
                    ("cj", 10e-12),
                    ("vj", 0.7),
                    ("m", 0.5),
                    ("tt", 4e-6),
                    ("max_current", 1.0),
                    ("thermal_resistance", 65.0),
                ],
            ),
            preset(
                "1N5404",
                "3 A rectifier, 400 V.",
                &[
                    ("is", 26e-9),
                    ("n", 1.9),
                    ("rs", 14e-3),
                    ("bv", 440.0),
                    ("cj", 50e-12),
                    ("vj", 0.5),
                    ("m", 0.45),
                    ("tt", 5e-6),
                    ("max_current", 3.0),
                    ("thermal_resistance", 30.0),
                ],
            ),
            preset(
                "1N5819",
                "1 A Schottky, 40 V. Low forward voltage.",
                &[
                    ("is", 31.7e-6),
                    ("n", 1.373),
                    ("rs", 51e-3),
                    ("bv", 45.0),
                    ("cj", 110e-12),
                    ("vj", 0.35),
                    ("m", 0.35),
                    ("tt", 0.0),
                    ("eg", 0.69),
                    ("xti", 2.0),
                    ("max_current", 1.0),
                    ("thermal_resistance", 80.0),
                    ("max_temperature", 125.0),
                ],
            ),
            preset(
                "BAT85",
                "Small-signal Schottky.",
                &[
                    ("is", 211.7e-9),
                    ("n", 1.016),
                    ("rs", 2.326),
                    ("bv", 33.0),
                    ("cj", 11.2e-12),
                    ("vj", 0.2),
                    ("m", 0.32),
                    ("tt", 0.0),
                    ("eg", 0.69),
                    ("xti", 2.0),
                    ("max_current", 0.2),
                    ("thermal_resistance", 320.0),
                    ("max_temperature", 125.0),
                ],
            ),
            preset(
                "1N34A",
                "Germanium point contact. Soft clipping in fuzz and overdrive.",
                &[
                    ("is", 200e-9),
                    ("n", 2.19),
                    ("rs", 7.0),
                    ("bv", 75.0),
                    ("cj", 0.5e-12),
                    ("vj", 0.1),
                    ("m", 0.27),
                    ("tt", 144e-9),
                    ("eg", 0.67),
                    ("max_current", 0.05),
                    ("thermal_resistance", 600.0),
                    ("max_temperature", 90.0),
                ],
            ),
            preset(
                "1N5399",
                "1.5 A rectifier, 1000 V.",
                &[
                    ("is", 7.03e-09),
                    ("n", 1.8),
                    ("rs", 0.034),
                    ("bv", 1100.0),
                    ("cj", 5.2e-11),
                    ("vj", 0.7),
                    ("m", 0.5),
                    ("tt", 4e-06),
                    ("max_current", 1.5),
                    ("thermal_resistance", 50.0),
                    ("max_temperature", 150.0),
                ],
            ),
            preset(
                "1N5408",
                "3 A rectifier, 1000 V.",
                &[
                    ("is", 2.6e-08),
                    ("n", 1.9),
                    ("rs", 0.014),
                    ("bv", 1100.0),
                    ("cj", 6.7e-11),
                    ("vj", 0.5),
                    ("m", 0.45),
                    ("tt", 5e-06),
                    ("max_current", 3.0),
                    ("thermal_resistance", 20.0),
                    ("max_temperature", 150.0),
                ],
            ),
            preset(
                "FR107",
                "1 A fast rectifier, 1000 V. For switching supplies.",
                &[
                    ("is", 1e-09),
                    ("n", 1.9),
                    ("rs", 0.06),
                    ("bv", 1100.0),
                    ("cj", 3.9e-11),
                    ("vj", 0.7),
                    ("m", 0.5),
                    ("tt", 9e-07),
                    ("max_current", 1.0),
                    ("thermal_resistance", 55.0),
                    ("max_temperature", 175.0),
                ],
            ),
            preset(
                "FR207",
                "2 A fast rectifier, 1000 V. For switching supplies.",
                &[
                    ("is", 2e-09),
                    ("n", 1.9),
                    ("rs", 0.035),
                    ("bv", 1100.0),
                    ("cj", 5.2e-11),
                    ("vj", 0.7),
                    ("m", 0.5),
                    ("tt", 9e-07),
                    ("max_current", 2.0),
                    ("thermal_resistance", 40.0),
                    ("max_temperature", 125.0),
                ],
            ),
            preset(
                "1N5822",
                "3 A Schottky, 40 V. Low forward voltage.",
                &[
                    ("is", 4e-06),
                    ("n", 1.05),
                    ("rs", 0.035),
                    ("bv", 44.0),
                    ("cj", 5e-10),
                    ("vj", 0.4),
                    ("m", 0.45),
                    ("tt", 0.0),
                    ("max_current", 3.0),
                    ("thermal_resistance", 40.0),
                    ("eg", 0.69),
                    ("xti", 2.0),
                    ("max_temperature", 125.0),
                ],
            ),
        ],
        build: diode,
    },
    ModelSpec {
        name: "zener",
        about: "A diode that conducts backwards at a precise voltage. A simple voltage reference.",
        terminals: ENDS,
        params: &[
            fixed("voltage", "V", 5.1, (1.0, 1e3), "Zener voltage at the test current.")
                .varies(Spread::Percent("tolerance")),
            tolerance(5.0),
            fixed(
                "test_current",
                "A",
                5e-3,
                (1e-6, 10.0),
                "Current at which the voltage is specified.",
            ),
            fixed("impedance", "Ω", 7.0, (0.01, 1e5), "Dynamic resistance at the test current."),
            fixed("is", "A", 1e-14, CURRENT, "Forward saturation current."),
            P_CJ,
            P_VJ,
            P_M,
            fixed("thermal_resistance", "K/W", 300.0, (0.01, 1e5), "Junction to ambient."),
            P_TMAX,
        ],
        states: &[],
        presets: &[
            preset(
                "BZX55C2V7",
                "2.7 V, 0.5 W.",
                &[("voltage", 2.7), ("impedance", 85.0), ("cj", 3e-10)],
            ),
            preset(
                "BZX55C3V0",
                "3 V, 0.5 W.",
                &[("voltage", 3.0), ("impedance", 85.0), ("cj", 2.7e-10)],
            ),
            preset(
                "BZX55C3V3",
                "3.3 V, 0.5 W.",
                &[("voltage", 3.3), ("impedance", 85.0), ("cj", 250e-12)],
            ),
            preset(
                "BZX55C3V6",
                "3.6 V, 0.5 W.",
                &[("voltage", 3.6), ("impedance", 85.0), ("cj", 2.35e-10)],
            ),
            preset(
                "BZX55C3V9",
                "3.9 V, 0.5 W.",
                &[("voltage", 3.9), ("impedance", 85.0), ("cj", 2.15e-10)],
            ),
            preset(
                "BZX55C4V3",
                "4.3 V, 0.5 W.",
                &[("voltage", 4.3), ("impedance", 80.0), ("cj", 1.95e-10)],
            ),
            preset(
                "BZX55C4V7",
                "4.7 V, 0.5 W.",
                &[("voltage", 4.7), ("impedance", 60.0), ("cj", 180e-12)],
            ),
            preset(
                "BZX55C5V1",
                "5.1 V, 0.5 W.",
                &[("voltage", 5.1), ("impedance", 35.0), ("cj", 150e-12)],
            ),
            preset(
                "BZX55C5V6",
                "5.6 V, 0.5 W.",
                &[("voltage", 5.6), ("impedance", 30.0), ("cj", 1.4e-10)],
            ),
            preset(
                "BZX55C6V2",
                "6.2 V, 0.5 W.",
                &[("voltage", 6.2), ("impedance", 10.0), ("cj", 1.3e-10)],
            ),
            preset(
                "BZX55C6V8",
                "6.8 V, 0.5 W.",
                &[("voltage", 6.8), ("impedance", 8.0), ("cj", 1.2e-10)],
            ),
            preset(
                "BZX55C7V5",
                "7.5 V, 0.5 W.",
                &[("voltage", 7.5), ("impedance", 7.0), ("cj", 1.1e-10)],
            ),
            preset(
                "BZX55C8V2",
                "8.2 V, 0.5 W.",
                &[("voltage", 8.2), ("impedance", 7.0), ("cj", 1e-10)],
            ),
            preset(
                "BZX55C9V1",
                "9.1 V, 0.5 W.",
                &[("voltage", 9.1), ("impedance", 10.0), ("cj", 90e-12)],
            ),
            preset(
                "BZX55C10",
                "10 V, 0.5 W.",
                &[("voltage", 10.0), ("impedance", 15.0), ("cj", 8.5e-11)],
            ),
            preset(
                "BZX55C11",
                "11 V, 0.5 W.",
                &[("voltage", 11.0), ("impedance", 20.0), ("cj", 7.5e-11)],
            ),
            preset(
                "BZX55C12",
                "12 V, 0.5 W.",
                &[("voltage", 12.0), ("impedance", 20.0), ("cj", 70e-12)],
            ),
            preset(
                "BZX55C13",
                "13 V, 0.5 W.",
                &[("voltage", 13.0), ("impedance", 26.0), ("cj", 6.5e-11)],
            ),
            preset(
                "BZX55C15",
                "15 V, 0.5 W.",
                &[("voltage", 15.0), ("impedance", 30.0), ("cj", 6e-11)],
            ),
            preset(
                "BZX55C16",
                "16 V, 0.5 W.",
                &[("voltage", 16.0), ("impedance", 40.0), ("cj", 5.6e-11)],
            ),
            preset(
                "BZX55C18",
                "18 V, 0.5 W.",
                &[("voltage", 18.0), ("impedance", 50.0), ("cj", 5.2e-11)],
            ),
            preset(
                "BZX55C20",
                "20 V, 0.5 W.",
                &[("voltage", 20.0), ("impedance", 55.0), ("cj", 4.8e-11)],
            ),
            preset(
                "BZX55C22",
                "22 V, 0.5 W.",
                &[("voltage", 22.0), ("impedance", 55.0), ("cj", 4.5e-11)],
            ),
            preset(
                "BZX55C24",
                "24 V, 0.5 W.",
                &[("voltage", 24.0), ("impedance", 80.0), ("cj", 4.3e-11)],
            ),
            preset(
                "BZX55C27",
                "27 V, 0.5 W.",
                &[("voltage", 27.0), ("impedance", 80.0), ("cj", 4e-11)],
            ),
            preset(
                "BZX55C30",
                "30 V, 0.5 W.",
                &[("voltage", 30.0), ("impedance", 80.0), ("cj", 3.7e-11)],
            ),
            preset(
                "BZX55C33",
                "33 V, 0.5 W.",
                &[("voltage", 33.0), ("impedance", 80.0), ("cj", 3.5e-11)],
            ),
            preset(
                "1N4742A",
                "12 V, 1 W.",
                &[
                    ("voltage", 12.0),
                    ("test_current", 21e-3),
                    ("impedance", 9.0),
                    ("cj", 150e-12),
                    ("thermal_resistance", 100.0),
                ],
            ),
        ],
        build: zener,
    },
    ModelSpec {
        name: "led",
        about: "A diode that shines. Needs something to limit its current.",
        terminals: ENDS,
        params: &[
            fixed("forward_voltage", "V", 2.0, (0.5, 10.0), "Voltage at the rated current.")
                .varies(Spread::Relative(0.06)),
            fixed("rated_current", "A", 20e-3, (1e-4, 10.0), "Current for full brightness."),
            fixed("n", "", 2.0, (1.0, 10.0), "Emission coefficient. Sets the steepness."),
            fixed("rs", "Ω", 5.0, POS, "Series resistance."),
            fixed("max_reverse", "V", 5.0, POS, "Reverse voltage it tolerates."),
            fixed("thermal_resistance", "K/W", 350.0, (0.01, 1e5), "Junction to ambient."),
            fixed("max_temperature", "°C", 110.0, (0.0, 1e3), "Junction temperature it survives."),
        ],
        states: &[st(
            "brightness",
            "",
            "Light output, 1 at the rated current. Follows fast changes.",
        )],
        presets: &[
            preset(
                "red",
                "5 mm red.",
                &[
                    ("forward_voltage", 1.85),
                    ("n", 1.9),
                    ("rs", 4.0),
                    ("max_reverse", 6.0),
                    ("max_temperature", 100.0),
                ],
            ),
            preset(
                "yellow",
                "5 mm yellow.",
                &[
                    ("forward_voltage", 2.0),
                    ("n", 2.0),
                    ("rs", 6.0),
                    ("max_reverse", 6.0),
                    ("max_temperature", 100.0),
                ],
            ),
            preset(
                "green",
                "5 mm green.",
                &[
                    ("forward_voltage", 2.1),
                    ("n", 2.1),
                    ("rs", 7.0),
                    ("max_reverse", 6.0),
                    ("max_temperature", 100.0),
                ],
            ),
            preset("blue", "5 mm blue.", &[("forward_voltage", 3.1), ("n", 3.0), ("rs", 9.0)]),
            preset("white", "5 mm white.", &[("forward_voltage", 3.1), ("n", 3.0), ("rs", 9.0)]),
            preset(
                "infrared",
                "940 nm emitter.",
                &[("forward_voltage", 1.25), ("rated_current", 50e-3), ("n", 1.6), ("rs", 1.5)],
            ),
        ],
        build: led,
    },
];

fn junction(b: &mut Builder, d: Diode, a: Nd, k: Nd) -> Unit {
    let u = b.nonlinear(d, 1.0, [(a, k)], [(a, k)], [true]);
    b.noise(a, k, 0.0, move |v| shot(v.s.cur[u.cur]));
    u
}

fn diode(b: &mut Builder) {
    let (a, k) = (b.pin(0), b.pin(1));
    let rs = b.p("rs");
    let inner = b.behind(a, rs);
    let bv = b.p("bv");
    let d = Diode {
        is: b.p("is"),
        n: b.p("n"),
        bv: if bv > 0.0 { bv } else { f64::INFINITY },
        ibv: 1e-6,
        nbv: 1.0,
        junction: Graded::new(b.p("cj"), b.p("vj"), b.p("m")),
        tt: b.p("tt"),
        eg: b.p("eg"),
        xti: b.p("xti"),
    };
    junction(b, d, inner, k);
    let index = b.device_index();
    let max = b.p("max_current");
    // Rated current is a limit for the average; surges far above it are normal.
    b.surge_rating(Cause::OverCurrent, max, 30.0, move |v| v.terminal_current(index, 0).abs());
    let (r, t_max) = (b.p("thermal_resistance"), b.p("max_temperature"));
    b.heat_path(0.3 * r, 0.02, 0.7 * r, 8.0, t_max);
    b.fails_short(0, 1, 0.1);
}

fn zener(b: &mut Builder) {
    let (a, k) = (b.pin(0), b.pin(1));
    let (v, i, z) = (b.p("voltage"), b.p("test_current"), b.p("impedance"));
    let forward = Diode {
        is: b.p("is"),
        n: 1.1,
        bv: f64::INFINITY,
        ibv: i,
        nbv: 1.0,
        junction: Graded::new(b.p("cj"), b.p("vj"), b.p("m")),
        tt: 0.0,
        eg: 1.11,
        xti: 3.0,
    };
    let inner = b.behind(a, 0.8);
    junction(b, forward.clone(), inner, k);
    // The breakdown has a path of its own, because its resistance does not count forwards. Split
    // that between a soft knee and a series resistor.
    const VT: f64 = 0.025865;
    let nbv = (0.55 * z * i / VT).clamp(1.0, 20.0);
    let rs = (z - nbv * VT / i).max(0.1 * z);
    let breakdown =
        Diode { is: 1e-30, bv: v - rs * i, nbv, junction: Graded::new(0.0, 0.75, 0.33), ..forward };
    let inner = b.behind(a, rs);
    junction(b, breakdown, inner, k);
    let (r, t_max) = (b.p("thermal_resistance"), b.p("max_temperature"));
    b.heat_path(0.3 * r, 0.02, 0.7 * r, 8.0, t_max);
    b.fails_short(0, 1, 0.1);
}

/// What sets the colour and brightness of an LED.
pub(super) struct Glow {
    pub forward_voltage: f64,
    pub rated_current: f64,
    pub n: f64,
    pub rs: f64,
}

/// A junction that shines. `name` is the state that tells how brightly.
pub(super) fn light(b: &mut Builder, glow: Glow, a: Nd, k: Nd, name: &str) {
    let Glow { forward_voltage: vf, rated_current: i, n, rs } = glow;
    let inner = b.behind(a, rs);
    const VT: f64 = 0.025865;
    let d = Diode {
        is: i * (-(vf - rs * i).max(0.1) / (n * VT)).exp(),
        n,
        bv: f64::INFINITY,
        ibv: 1e-6,
        nbv: 1.0,
        junction: Graded::new(30e-12, 0.8 * vf, 0.4),
        tt: 50e-9,
        eg: 1.0 + 0.5 * vf,
        xti: 3.0,
    };
    let u = junction(b, d, inner, k);
    // Current that only charges the junction gives no light.
    b.state(name, move |v| ((v.s.cur[u.cur] - v.s.iq[u.q]) / i).max(0.0));
}

fn led(b: &mut Builder) {
    let (a, k) = (b.pin(0), b.pin(1));
    let i = b.p("rated_current");
    let glow = Glow {
        forward_voltage: b.p("forward_voltage"),
        rated_current: i,
        n: b.p("n"),
        rs: b.p("rs"),
    };
    light(b, glow, a, k, "brightness");
    let reverse = b.p("max_reverse");
    b.surge_rating(Cause::ReverseVoltage, reverse, 2.0, move |v| v.v(k, a));
    let index = b.device_index();
    b.surge_rating(Cause::OverCurrent, i, 25.0, move |v| v.terminal_current(index, 0).abs());
    let (r, t_max) = (b.p("thermal_resistance"), b.p("max_temperature"));
    b.heat_path(0.5 * r, 0.05, 0.5 * r, 5.0, t_max);
}
