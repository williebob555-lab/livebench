//! Vacuum tubes.

use crate::circuit::{Builder, Cause};
use crate::devices::tubes::{Koren, Pentode, Triode};
use crate::noise::{shot, thermal};
use crate::spec::*;

/// Temperature, in °C, for which the noise formulas of tubes are given.
const ROOM: f64 = 27.0;
const POS: (f64, f64) = (0.0, 1e12);
const CAP: (f64, f64) = (0.0, 1e-9);

const P_MU: Param =
    fixed("mu", "", 100.0, (1.0, 1e3), "Amplification factor.").varies(Spread::Relative(0.1));
const P_EX: Param = fixed("ex", "", 1.4, (0.5, 3.0), "Exponent of the current law.");
const P_KG1: Param = fixed("kg1", "", 1060.0, (1.0, 1e6), "Inverse of the plate current scale.")
    .varies(Spread::Relative(0.2));
const P_KP: Param = fixed("kp", "", 600.0, (1.0, 1e5), "Behaviour near cutoff.");
const P_KVB: Param = fixed("kvb", "V", 300.0, (0.1, 1e5), "Behaviour at low plate voltage.");
const P_CGK: Param = fixed("cgk", "F", 2.3e-12, CAP, "Grid-cathode capacitance.");
const P_CGP: Param =
    fixed("cgp", "F", 2.4e-12, CAP, "Grid-plate capacitance. The Miller effect multiplies it.");
const P_CPK: Param = fixed("cpk", "F", 0.9e-12, CAP, "Plate-cathode capacitance.");
const P_PMAX: Param = fixed("max_plate_power", "W", 1.2, POS, "Plate dissipation it is rated for.");
const P_VMAX: Param =
    fixed("max_plate_voltage", "V", 330.0, POS, "Rated plate voltage. 0 for unlimited.");

const P_CORNER: Param =
    fixed("noise_corner", "Hz", 3e3, (0.0, 1e7), "Below this frequency its noise rises as 1/f.");

pub const MODELS: &[ModelSpec] = &[
    ModelSpec {
        name: "triode",
        about: "Electrons boil off the cathode; the grid's voltage decides how many reach the plate.",
        terminals: &[
            t("plate", "Collects the electrons. High positive voltage."),
            t("grid", "Controls the current. Normally negative to the cathode."),
            t("cathode", "Emits the electrons."),
        ],
        params: &[P_MU, P_EX, P_KG1, P_KP, P_KVB, P_CGK, P_CGP, P_CPK, P_PMAX, P_VMAX, P_CORNER],
        states: &[st("grid_current", "A", "Current drawn by the grid once it turns positive.")],
        presets: &[
            preset(
                "12AX7",
                "High gain (ECC83). The guitar preamp tube.",
                &[
                    ("mu", 100.0),
                    ("ex", 1.4),
                    ("kg1", 1060.0),
                    ("kp", 600.0),
                    ("kvb", 300.0),
                    ("cgk", 2.3e-12),
                    ("cgp", 2.4e-12),
                    ("cpk", 0.9e-12),
                    ("max_plate_power", 1.2),
                    ("max_plate_voltage", 330.0),
                ],
            ),
            preset(
                "12AU7",
                "Medium gain (ECC82). Drivers and buffers.",
                &[
                    ("mu", 21.5),
                    ("ex", 1.3),
                    ("kg1", 1180.0),
                    ("kp", 84.0),
                    ("kvb", 300.0),
                    ("cgk", 2.3e-12),
                    ("cgp", 2.2e-12),
                    ("cpk", 1.0e-12),
                    ("max_plate_power", 2.75),
                    ("max_plate_voltage", 330.0),
                ],
            ),
            preset(
                "12AT7",
                "ECC81. Phase inverters and reverb drivers.",
                &[
                    ("mu", 60.0),
                    ("ex", 1.35),
                    ("kg1", 460.0),
                    ("kp", 300.0),
                    ("kvb", 300.0),
                    ("cgk", 2.7e-12),
                    ("cgp", 2.2e-12),
                    ("cpk", 1.0e-12),
                    ("max_plate_power", 2.5),
                    ("max_plate_voltage", 330.0),
                ],
            ),
            preset(
                "6DJ8",
                "ECC88. Low noise at low voltage.",
                &[
                    ("mu", 28.0),
                    ("ex", 1.3),
                    ("kg1", 330.0),
                    ("kp", 320.0),
                    ("kvb", 300.0),
                    ("cgk", 3.3e-12),
                    ("cgp", 1.4e-12),
                    ("cpk", 1.8e-12),
                    ("max_plate_power", 1.8),
                    ("max_plate_voltage", 130.0),
                ],
            ),
        ],
        build: triode,
    },
    ModelSpec {
        name: "pentode",
        about: "A power tube. A second, positive grid keeps the current steady while the plate voltage swings.",
        terminals: &[
            t("plate", "Collects the electrons. High positive voltage."),
            t("screen", "Second grid, held at a steady positive voltage."),
            t("grid", "Controls the current. Negative to the cathode."),
            t("cathode", "Emits the electrons."),
        ],
        params: &[
            P_MU,
            P_EX,
            P_KG1,
            fixed("kg2", "", 4500.0, (1.0, 1e6), "Inverse of the screen current scale."),
            P_KP,
            P_KVB,
            P_CGK,
            P_CGP,
            P_CPK,
            P_PMAX,
            P_VMAX,
            P_CORNER,
        ],
        states: &[
            st("grid_current", "A", "Current drawn by the grid once it turns positive."),
            st("screen_current", "A", "Current drawn by the screen."),
        ],
        presets: &[
            preset(
                "EL34",
                "25 W. British power amplifiers.",
                &[
                    ("mu", 11.0),
                    ("ex", 1.35),
                    ("kg1", 650.0),
                    ("kg2", 4200.0),
                    ("kp", 60.0),
                    ("kvb", 24.0),
                    ("cgk", 15e-12),
                    ("cgp", 1.0e-12),
                    ("cpk", 8e-12),
                    ("max_plate_power", 25.0),
                    ("max_plate_voltage", 800.0),
                ],
            ),
            preset(
                "6L6GC",
                "30 W. American power amplifiers.",
                &[
                    ("mu", 8.7),
                    ("ex", 1.35),
                    ("kg1", 1460.0),
                    ("kg2", 4500.0),
                    ("kp", 48.0),
                    ("kvb", 12.0),
                    ("cgk", 10e-12),
                    ("cgp", 0.6e-12),
                    ("cpk", 6.5e-12),
                    ("max_plate_power", 30.0),
                    ("max_plate_voltage", 500.0),
                ],
            ),
            preset(
                "6V6GT",
                "12 W. Small American amplifiers.",
                &[
                    ("mu", 10.7),
                    ("ex", 1.31),
                    ("kg1", 1672.0),
                    ("kg2", 4500.0),
                    ("kp", 41.16),
                    ("kvb", 12.7),
                    ("cgk", 9e-12),
                    ("cgp", 0.7e-12),
                    ("cpk", 7.5e-12),
                    ("max_plate_power", 14.0),
                    ("max_plate_voltage", 350.0),
                ],
            ),
            preset(
                "EL84",
                "12 W. Chime of small British amplifiers.",
                &[
                    ("mu", 21.29),
                    ("ex", 1.24),
                    ("kg1", 401.7),
                    ("kg2", 4500.0),
                    ("kp", 111.04),
                    ("kvb", 17.9),
                    ("cgk", 10.8e-12),
                    ("cgp", 0.5e-12),
                    ("cpk", 6.5e-12),
                    ("max_plate_power", 12.0),
                    ("max_plate_voltage", 300.0),
                ],
            ),
        ],
        build: pentode,
    },
];

fn koren(b: &Builder) -> Koren {
    Koren {
        mu: b.p("mu"),
        ex: b.p("ex"),
        kg1: b.p("kg1"),
        kp: b.p("kp"),
        kvb: b.p("kvb"),
        vct: 0.0,
        grid_k: 6e-4,
        grid_on: 0.0,
    }
}

/// Tubes glow and stay whole for a while: the plate takes its time to heat up.
fn envelope(b: &mut Builder) {
    let p = b.p("max_plate_power");
    if p > 0.0 {
        // A plate reaches about 300 °C at its rating and gives in near 450 °C.
        b.heat_path(0.0, 1.0, 275.0 / p, 15.0, 450.0);
    }
}

fn triode(b: &mut Builder) {
    let (p, g, k) = (b.pin(0), b.pin(1), b.pin(2));
    let eq = Triode(koren(b));
    let corner = b.p("noise_corner");
    let noisy = eq.clone();
    // Shot noise, tamed by the cloud of electrons around the cathode. Seen from
    // the grid it equals a resistor of 2.5 / gm.
    b.noise(p, k, corner, move |v| {
        thermal(2.5 * noisy.transconductance(v.v(g, k), v.v(p, k)), ROOM)
    });
    let u = b.nonlinear(eq, 1.0, [(g, k), (p, k)], [(p, k), (g, k)], [true, true]);
    let (gk, gp, pk) = (b.p("cgk"), b.p("cgp"), b.p("cpk"));
    b.c(g, k, gk);
    b.c(g, p, gp);
    b.c(p, k, pk);
    b.state("grid_current", move |v| v.s.cur[u.cur + 1]);
    let max = b.p("max_plate_voltage");
    b.rating(Cause::OverVoltage, 1.5 * max, move |v| v.v(p, k));
    envelope(b);
}

fn pentode(b: &mut Builder) {
    let (p, s, g, k) = (b.pin(0), b.pin(1), b.pin(2), b.pin(3));
    let eq = Pentode { koren: koren(b), kg2: b.p("kg2") };
    let corner = b.p("noise_corner");
    let noisy = eq.clone();
    let u = b.nonlinear(
        eq,
        1.0,
        [(g, k), (s, k), (p, k)],
        [(p, k), (s, k), (g, k)],
        [true, true, true],
    );
    // As in a triode, plus partition noise: chance decides whether an electron
    // ends up on the plate or on the screen.
    b.noise(p, k, corner, move |v| {
        let gm = noisy.transconductance(v.v(g, k), v.v(s, k), v.v(p, k));
        let (plate, screen) = (v.s.cur[u.cur].max(0.0), v.s.cur[u.cur + 1].max(0.0));
        thermal(2.5 * gm, ROOM) + shot(plate * screen / (plate + screen).max(1e-12))
    });
    let (gk, gp, pk) = (b.p("cgk"), b.p("cgp"), b.p("cpk"));
    b.c(g, k, gk);
    b.c(g, p, gp);
    b.c(p, k, pk);
    b.state("grid_current", move |v| v.s.cur[u.cur + 2]);
    b.state("screen_current", move |v| v.s.cur[u.cur + 1]);
    let max = b.p("max_plate_voltage");
    b.rating(Cause::OverVoltage, 1.5 * max, move |v| v.v(p, k));
    envelope(b);
}
