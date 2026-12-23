//! Resistors, capacitors, inductors, transformers, switches and the like.

use crate::circuit::{Builder, Cause, Nd, View};
use crate::devices::blocks::{Core, SaturatingFlux};
use crate::spec::*;

const ANY_R: (f64, f64) = (1e-3, 1e12);
const POS: (f64, f64) = (0.0, 1e12);

const PASSIVE_AB: &[Terminal] = &[t("a", "One end."), t("b", "The other end.")];

pub const MODELS: &[ModelSpec] = &[
    ModelSpec {
        name: "resistor",
        about: "Turns voltage into a proportional current, and the rest into heat.",
        terminals: PASSIVE_AB,
        params: &[
            knob("resistance", "Ω", 1e3, ANY_R, "Resistance.").varies(Spread::Percent("tolerance")),
            tolerance(5.0),
            fixed("power_rating", "W", 0.25, (1e-3, 1e5), "Heat it can shed continuously."),
            fixed("max_temperature", "°C", 155.0, (0.0, 3000.0), "Body temperature it survives."),
        ],
        states: &[],
        presets: &[],
        build: resistor,
    },
    ModelSpec {
        name: "potentiometer",
        about: "A resistor with a movable tap. Turns a voltage into any fraction of itself.",
        terminals: &[
            t("a", "Start of the track (fully anticlockwise)."),
            t("wiper", "The moving contact."),
            t("b", "End of the track (fully clockwise)."),
        ],
        params: &[
            fixed("resistance", "Ω", 10e3, ANY_R, "End-to-end resistance.")
                .varies(Spread::Percent("tolerance")),
            tolerance(20.0),
            knob("position", "", 0.5, (0.0, 1.0), "Shaft position, 0 to 1."),
            switch(
                "taper",
                "",
                0.0,
                (0.0, 2.0),
                "0 linear, 1 audio (logarithmic), 2 reverse audio.",
            ),
            fixed("power_rating", "W", 0.2, (1e-3, 1e4), "Heat it can shed continuously."),
        ],
        states: &[],
        presets: &[],
        build: potentiometer,
    },
    ModelSpec {
        name: "photoresistor",
        about: "Resistance falls as more light reaches it.",
        terminals: PASSIVE_AB,
        params: &[
            knob(
                "light",
                "",
                0.5,
                (0.0, 1.0),
                "Light level from 0, which is 0.01 lux, to 1, which is 1000 lux.",
            ),
            fixed("dark_resistance", "Ω", 1e6, ANY_R, "Resistance in the dark.")
                .varies(Spread::Relative(0.5)),
            fixed(
                "bright_resistance",
                "Ω",
                500.0,
                ANY_R,
                "Resistance at 1000 lux, like a bright office.",
            )
            .varies(Spread::Relative(0.3)),
            fixed(
                "gamma",
                "",
                0.6,
                (0.1, 2.0),
                "How strongly it reacts: the resistance falls by 10 to this power for ten times the light.",
            ),
            fixed("max_voltage", "V", 150.0, POS, "Rated voltage. 0 for unlimited."),
            fixed("power_rating", "W", 0.1, (1e-3, 1e4), "Heat it can shed continuously."),
        ],
        states: &[st("illuminance", "lx", "Light that reaches it.")],
        presets: &[
            preset(
                "GL5506",
                "2 to 5 kΩ at 10 lux, like a dim room.",
                &[
                    ("bright_resistance", 221.0),
                    ("dark_resistance", 200000.0),
                    ("gamma", 0.6),
                    ("power_rating", 0.1),
                ],
            ),
            preset(
                "GL5516",
                "5 to 10 kΩ at 10 lux, like a dim room.",
                &[
                    ("bright_resistance", 750.0),
                    ("dark_resistance", 500000.0),
                    ("gamma", 0.5),
                    ("power_rating", 0.09),
                ],
            ),
            preset(
                "GL5528",
                "10 to 20 kΩ at 10 lux, like a dim room.",
                &[
                    ("bright_resistance", 946.0),
                    ("dark_resistance", 1000000.0),
                    ("gamma", 0.6),
                    ("power_rating", 0.1),
                ],
            ),
            preset(
                "GL5537",
                "20 to 30 kΩ at 10 lux, like a dim room.",
                &[
                    ("bright_resistance", 1577.0),
                    ("dark_resistance", 2000000.0),
                    ("gamma", 0.6),
                    ("power_rating", 0.1),
                ],
            ),
            preset(
                "GL5539",
                "50 to 100 kΩ at 10 lux, like a dim room.",
                &[
                    ("bright_resistance", 1884.0),
                    ("dark_resistance", 5000000.0),
                    ("gamma", 0.8),
                    ("power_rating", 0.1),
                ],
            ),
            preset(
                "GL5549",
                "100 to 200 kΩ at 10 lux, like a dim room.",
                &[
                    ("bright_resistance", 2377.0),
                    ("dark_resistance", 10000000.0),
                    ("gamma", 0.9),
                    ("power_rating", 0.1),
                ],
            ),
        ],
        build: photoresistor,
    },
    ModelSpec {
        name: "capacitor",
        about: "Stores charge. Blocks steady voltage and passes changes.",
        terminals: PASSIVE_AB,
        params: &[
            fixed("capacitance", "F", 100e-9, (0.0, 1e3), "Capacitance.")
                .varies(Spread::Percent("tolerance")),
            tolerance(10.0),
            fixed("esr", "Ω", 0.02, POS, "Series resistance of leads and foils."),
            fixed("leakage", "Ω", 1e10, (1.0, 1e15), "Resistance of the insulation."),
            fixed("max_voltage", "V", 63.0, POS, "Rated voltage. 0 for unlimited."),
        ],
        states: &[st("voltage", "V", "Voltage across the capacitor itself.")],
        presets: &[],
        build: capacitor,
    },
    ModelSpec {
        name: "electrolytic_capacitor",
        about: "A large capacitor that must be connected the right way round.",
        terminals: &[
            t("plus", "Positive lead."),
            t("minus", "Negative lead, marked with a stripe."),
        ],
        params: &[
            fixed("capacitance", "F", 100e-6, (0.0, 1e3), "Capacitance.")
                .varies(Spread::Percent("tolerance")),
            tolerance(20.0),
            fixed("esr", "Ω", 0.2, POS, "Series resistance of the electrolyte."),
            fixed(
                "leakage_time",
                "s",
                1000.0,
                (1e-3, 1e12),
                "Time in which it loses most of its charge on its own. Any size leaks in proportion.",
            ),
            fixed("max_voltage", "V", 25.0, POS, "Rated voltage. 0 for unlimited."),
            fixed("max_reverse", "V", 1.0, POS, "Reverse voltage it tolerates."),
        ],
        states: &[st("voltage", "V", "Voltage across the capacitor itself.")],
        presets: &[],
        build: electrolytic,
    },
    ModelSpec {
        name: "crystal",
        about: "A slice of quartz that swings at one exact frequency. Sets the pace of clocks.",
        terminals: PASSIVE_AB,
        params: &[
            fixed("frequency", "Hz", 10e6, (1e3, 60e6), "Frequency printed on it.")
                .varies(Spread::Percent("tolerance")),
            fixed(
                "load_capacitance",
                "F",
                20e-12,
                (0.0, 1e-9),
                "Capacitance across it at which it swings at the printed frequency.",
            ),
            fixed("series_resistance", "Ω", 50.0, (0.1, 1e7), "Losses while it swings (ESR)."),
            fixed(
                "motional_capacitance",
                "F",
                18e-15,
                (1e-18, 1e-12),
                "Springiness of the quartz, as a capacitor in series.",
            ),
            fixed("shunt_capacitance", "F", 5e-12, POS, "Capacitance of its electrodes and pins."),
            fixed(
                "max_drive",
                "W",
                0.5e-3,
                POS,
                "Power it can take while swinging. 0 for unlimited.",
            ),
            fixed("tolerance", "%", 0.003, (0.0, 1.0), "How far it may be off its frequency."),
        ],
        states: &[
            st("swing", "A", "Amplitude of the current that moves with the quartz."),
            st("drive", "W", "Power that the swinging quartz turns into heat."),
        ],
        presets: &[
            preset(
                "32.768 kHz",
                "For clocks: halved 15 times it gives exactly one second. A tiny fork that breaks if driven hard.",
                &[
                    ("frequency", 32768.0),
                    ("load_capacitance", 12.5e-12),
                    ("series_resistance", 35e3),
                    ("motional_capacitance", 3.5e-15),
                    ("shunt_capacitance", 1.6e-12),
                    ("max_drive", 1e-6),
                    ("tolerance", 0.002),
                ],
            ),
            preset(
                "4 MHz",
                "For slow microcontrollers.",
                &[("frequency", 4e6), ("series_resistance", 100.0)],
            ),
            preset(
                "8 MHz",
                "For microcontrollers.",
                &[("frequency", 8e6), ("series_resistance", 50.0)],
            ),
            preset(
                "10 MHz",
                "A round frequency, easy to divide down.",
                &[("frequency", 10e6), ("series_resistance", 50.0)],
            ),
            preset(
                "11.0592 MHz",
                "Divides evenly into the usual speeds of serial connections.",
                &[("frequency", 11.0592e6), ("series_resistance", 40.0)],
            ),
            preset(
                "12 MHz",
                "For USB and microcontrollers.",
                &[("frequency", 12e6), ("series_resistance", 40.0)],
            ),
            preset(
                "16 MHz",
                "The one of an Arduino.",
                &[("frequency", 16e6), ("series_resistance", 30.0)],
            ),
            preset(
                "20 MHz",
                "For fast microcontrollers.",
                &[("frequency", 20e6), ("series_resistance", 30.0)],
            ),
            preset(
                "24 MHz",
                "For USB and video.",
                &[("frequency", 24e6), ("series_resistance", 30.0)],
            ),
            preset(
                "48 MHz",
                "For fast digital chips. Many real ones swing at three times their basic frequency, and need a coil to hold them there. This one does not.",
                &[("frequency", 48e6), ("series_resistance", 30.0)],
            ),
        ],
        build: crystal,
    },
    ModelSpec {
        name: "inductor",
        about: "Stores energy in a magnetic field. Resists changes in current.",
        terminals: PASSIVE_AB,
        params: &[
            fixed("inductance", "H", 10e-3, (0.0, 1e4), "Inductance at small currents.")
                .varies(Spread::Percent("tolerance")),
            tolerance(10.0),
            fixed("resistance", "Ω", 1.0, POS, "Resistance of the wire."),
            fixed(
                "saturation_current",
                "A",
                0.0,
                POS,
                "Current that costs 30 % of the inductance. 0 for an air core.",
            ),
            fixed("capacitance", "F", 0.0, (0.0, 1.0), "Capacitance between the turns."),
            fixed(
                "max_current",
                "A",
                0.0,
                POS,
                "Current that brings the wire to its limit. 0 for unlimited.",
            ),
        ],
        states: &[
            st("flux", "Wb", "Flux linkage."),
            st("saturation", "", "How much inductance the core has lost, 0 to 1."),
        ],
        presets: &[],
        build: inductor,
    },
    ModelSpec {
        name: "transformer",
        about: "Couples two windings by magnetism. Changes voltage, current and impedance.",
        terminals: &[
            t("p1", "Primary, dotted end."),
            t("p2", "Primary."),
            t("s1", "Secondary, dotted end."),
            t("s2", "Secondary."),
        ],
        params: TRANSFORMER,
        states: TRANSFORMER_STATES,
        presets: TRANSFORMER_PRESETS,
        build: transformer,
    },
    ModelSpec {
        name: "transformer_center_tapped",
        about: "A transformer with a tap in the middle of its secondary.",
        terminals: &[
            t("p1", "Primary, dotted end."),
            t("p2", "Primary."),
            t("s1", "Secondary, dotted end."),
            t("ct", "Middle of the secondary."),
            t("s2", "Secondary."),
        ],
        params: TRANSFORMER,
        states: TRANSFORMER_STATES,
        presets: &[],
        build: transformer_ct,
    },
    ModelSpec {
        name: "switch_spst",
        about: "Connects or separates two wires. Also serves as a pushbutton.",
        terminals: PASSIVE_AB,
        params: &[
            switch("closed", "", 0.0, (0.0, 1.0), "1 when closed."),
            fixed("resistance", "Ω", 0.01, ANY_R, "Contact resistance."),
            fixed("max_current", "A", 3.0, POS, "Contact rating. 0 for unlimited."),
        ],
        states: &[],
        presets: &[],
        build: switch_spst,
    },
    ModelSpec {
        name: "switch_spdt",
        about: "Connects a common wire to one of two others.",
        terminals: &[
            t("common", "The moving contact."),
            t("a", "Connected in position 0."),
            t("b", "Connected in position 1."),
        ],
        params: &[
            switch("position", "", 0.0, (0.0, 1.0), "0 connects a, 1 connects b."),
            fixed("resistance", "Ω", 0.01, ANY_R, "Contact resistance."),
            fixed("max_current", "A", 3.0, POS, "Contact rating. 0 for unlimited."),
        ],
        states: &[],
        presets: &[],
        build: switch_spdt,
    },
    ModelSpec {
        name: "relay",
        about: "A switch moved by an electromagnet, so one circuit can switch another.",
        terminals: &[
            t("coil1", "Coil."),
            t("coil2", "Coil."),
            t("common", "The moving contact."),
            t("nc", "Connected while the coil is off."),
            t("no", "Connected while the coil is on."),
        ],
        params: &[
            fixed("coil_voltage", "V", 12.0, (0.1, 1e3), "Rated coil voltage."),
            fixed("coil_resistance", "Ω", 360.0, ANY_R, "Coil resistance."),
            fixed(
                "coil_inductance",
                "H",
                0.5,
                (0.0, 1e3),
                "Coil inductance, the reason it needs a flyback diode.",
            ),
            fixed("pull_in", "", 0.7, (0.01, 1.0), "Fraction of rated current that pulls it in."),
            fixed(
                "drop_out",
                "",
                0.2,
                (0.0, 1.0),
                "Fraction of rated current at which it lets go.",
            ),
            fixed("resistance", "Ω", 0.02, ANY_R, "Contact resistance."),
            fixed("max_current", "A", 5.0, POS, "Contact rating. 0 for unlimited."),
        ],
        states: &[st("energized", "", "1 while the armature is pulled in.")],
        presets: &[],
        build: relay,
    },
    ModelSpec {
        name: "fuse",
        about: "A thin wire that melts before anything more valuable does.",
        terminals: PASSIVE_AB,
        params: &[
            fixed("rating", "A", 1.0, (1e-3, 1e4), "Current it carries indefinitely."),
            fixed("slow", "", 0.0, (0.0, 1.0), "1 for a slow-blow fuse that rides out surges."),
        ],
        states: &[],
        presets: &[],
        build: fuse,
    },
    ModelSpec {
        name: "lamp",
        about: "A filament that glows. Its resistance rises about tenfold when hot.",
        terminals: PASSIVE_AB,
        params: &[
            fixed("voltage", "V", 12.0, (0.1, 1e4), "Rated voltage."),
            fixed("power", "W", 1.2, (1e-3, 1e5), "Power at the rated voltage."),
            fixed(
                "warm_up",
                "s",
                0.05,
                (1e-4, 100.0),
                "Roughly how long the filament takes to heat.",
            ),
        ],
        states: &[st("brightness", "", "Light output, 1 at rated voltage.")],
        presets: &[],
        build: lamp,
    },
];

const TRANSFORMER: &[Param] = &[
    fixed("ratio", "", 10.0, (1e-4, 1e4), "Primary turns divided by secondary turns."),
    fixed(
        "primary_inductance",
        "H",
        10.0,
        (1e-6, 1e5),
        "Primary inductance with the secondary open.",
    ),
    fixed("leakage", "", 0.005, (0.0, 0.9), "Fraction of the flux that misses the other winding."),
    fixed("primary_resistance", "Ω", 50.0, POS, "Resistance of the primary wire."),
    fixed("secondary_resistance", "Ω", 0.5, POS, "Resistance of the secondary wire."),
    fixed("core_loss", "Ω", 100e3, ANY_R, "Core loss, as a resistance across the primary."),
    fixed(
        "saturation_flux",
        "Wb",
        0.0,
        POS,
        "Primary flux linkage at which the core saturates. 0 for never.",
    ),
    fixed("power_rating", "W", 10.0, (1e-3, 1e6), "Power it is built for."),
];
const TRANSFORMER_STATES: &[StateInfo] = &[
    st("flux", "Wb", "Flux linkage of the primary."),
    st("saturation", "", "Flux as a fraction of the saturation flux."),
];
const TRANSFORMER_PRESETS: &[Preset] = &[
    preset(
        "mains 230 V to 12 V, 20 VA",
        "Small mains transformer.",
        &[
            ("ratio", 17.0),
            ("primary_inductance", 25.0),
            ("leakage", 0.01),
            ("primary_resistance", 90.0),
            ("secondary_resistance", 0.35),
            ("core_loss", 40e3),
            ("saturation_flux", 1.35),
            ("power_rating", 20.0),
        ],
    ),
    preset(
        "mains 120 V to 12 V, 20 VA",
        "Small mains transformer.",
        &[
            ("ratio", 9.0),
            ("primary_inductance", 7.0),
            ("leakage", 0.01),
            ("primary_resistance", 25.0),
            ("secondary_resistance", 0.35),
            ("core_loss", 11e3),
            ("saturation_flux", 0.6),
            ("power_rating", 20.0),
        ],
    ),
    preset(
        "tube output 5 kΩ to 8 Ω, 5 W",
        "Single-ended output transformer.",
        &[
            ("ratio", 25.0),
            ("primary_inductance", 12.0),
            ("leakage", 0.004),
            ("primary_resistance", 250.0),
            ("secondary_resistance", 0.4),
            ("core_loss", 60e3),
            ("saturation_flux", 1.6),
            ("power_rating", 5.0),
        ],
    ),
    preset(
        "microphone 1:10",
        "Step-up transformer for dynamic microphones.",
        &[
            ("ratio", 0.1),
            ("primary_inductance", 0.8),
            ("leakage", 0.002),
            ("primary_resistance", 40.0),
            ("secondary_resistance", 1200.0),
            ("core_loss", 5e3),
            ("saturation_flux", 0.004),
            ("power_rating", 0.05),
        ],
    ),
];

/// Heat path of a part whose body reaches `t_max` at `watts` in surroundings of `rated_at` °C.
fn body(b: &mut Builder, watts: f64, rated_at: f64, t_max: f64) {
    let r = (t_max - rated_at).max(1.0) / watts;
    // Bigger parts take longer to warm up.
    let tau = 4.0 * (watts / 0.25).powf(0.4);
    b.heat_path(0.15 * r, 0.1 * tau, 0.85 * r, tau, t_max);
}

fn resistor(b: &mut Builder) {
    let (p, q) = (b.pin(0), b.pin(1));
    let r = b.live("resistance");
    b.g_var(p, q, move |v| 1.0 / v.s.ctl[r]);
    let (w, t) = (b.p("power_rating"), b.p("max_temperature"));
    // Data sheets give the power at 70 °C. For the Vishay SFR25, 0.4 W up to 155 °C makes 210 K/W,
    // and it states 200.
    body(b, w, 70.0, t);
}

/// Fraction of the track below the wiper.
fn taper(kind: f64, x: f64) -> f64 {
    // Exponential law that reaches 15 % at half rotation, as audio pots do.
    const BASE: f64 = 32.1;
    let audio = |x: f64| (BASE.powf(x) - 1.0) / (BASE - 1.0);
    match kind.round() as i32 {
        1 => audio(x),
        2 => 1.0 - audio(1.0 - x),
        _ => x,
    }
}

fn potentiometer(b: &mut Builder) {
    let (lo, w, hi) = (b.pin(0), b.pin(1), b.pin(2));
    let r = b.p("resistance");
    let end = (r * 1e-4).max(1e-3);
    let (pos, kind) = (b.live("position"), b.live("taper"));
    b.g_var(lo, w, move |v| 1.0 / (end + r * taper(v.s.ctl[kind], v.s.ctl[pos])));
    b.g_var(w, hi, move |v| 1.0 / (end + r * (1.0 - taper(v.s.ctl[kind], v.s.ctl[pos]))));
    let watts = b.p("power_rating");
    body(b, watts, 25.0, 105.0);
}

fn photoresistor(b: &mut Builder) {
    let (p, q) = (b.pin(0), b.pin(1));
    let (dark, bright) = (b.p("dark_resistance"), b.p("bright_resistance"));
    let light = b.live("light");
    let gamma = b.p("gamma");
    let lux = move |v: &crate::circuit::View| 0.01 * 1e5f64.powf(v.s.ctl[light]);
    b.g_var(p, q, move |v| 1.0 / dark + (lux(v) / 1e3).powf(gamma) / bright);
    b.state("illuminance", lux);
    let max = b.p("max_voltage");
    b.rating(Cause::OverVoltage, max, move |v| v.v(p, q).abs());
    let watts = b.p("power_rating");
    body(b, watts, 25.0, 75.0);
}

/// `leak` is the resistance of the insulation.
fn plates(b: &mut Builder, leak: f64) -> (Nd, Nd) {
    let (p, q) = (b.pin(0), b.pin(1));
    let esr = b.p("esr");
    let inner = b.behind(p, esr);
    let c = b.p("capacitance");
    b.c(inner, q, c);
    b.r(inner, q, leak);
    b.state("voltage", move |v| v.v(inner, q));
    (inner, q)
}

fn capacitor(b: &mut Builder) {
    let leak = b.p("leakage");
    let (p, q) = plates(b, leak);
    let max = b.p("max_voltage");
    b.rating(Cause::OverVoltage, max, move |v| v.v(p, q).abs());
    b.heat_path(5.0, 0.5, 60.0, 10.0, 125.0);
    b.fails_short(0, 1, 1.0);
}

fn crystal(b: &mut Builder) {
    let (p, q) = (b.pin(0), b.pin(1));
    let (c, shunt) = (b.p("motional_capacitance"), b.p("shunt_capacitance"));
    let r = b.p("series_resistance");
    // Together with the load, the quartz swings a little faster than on its own.
    let load = b.p("load_capacitance") + shunt;
    let pull = if load > 0.0 { (1.0 + c / load).sqrt() } else { 1.0 };
    let w = std::f64::consts::TAU * b.p("frequency") / pull;
    let quartz = b.resonator(p, q, 1.0 / (w * w * c), c, r);
    b.c(p, q, shunt);
    b.r(p, q, 1e9);
    let drive = move |v: &View| 0.5 * r * v.swing(quartz).powi(2);
    b.state("swing", move |v| v.swing(quartz));
    b.state("drive", drive);
    // It ages faster beyond its limit, and cracks far beyond it.
    let max = b.p("max_drive");
    b.surge_rating(Cause::OverDrive, max, 20.0, drive);
    b.heat_path(50.0, 0.1, 150.0, 20.0, 125.0);
}

fn electrolytic(b: &mut Builder) {
    let leak = b.p("leakage_time") / b.p("capacitance").max(1e-12);
    let (p, q) = plates(b, leak);
    let (max, reverse) = (b.p("max_voltage"), b.p("max_reverse"));
    b.rating(Cause::OverVoltage, max, move |v| v.v(p, q));
    b.rating(Cause::ReverseVoltage, reverse, move |v| -v.v(p, q));
    b.heat_path(5.0, 2.0, 40.0, 30.0, 105.0);
    b.fails_short(0, 1, 0.5);
}

fn inductor(b: &mut Builder) {
    let (p, q) = (b.pin(0), b.pin(1));
    let (l, r) = (b.p("inductance"), b.p("resistance"));
    let i_sat = b.p("saturation_current");
    let coil = if i_sat > 0.0 {
        const RESIDUAL: f64 = 0.05;
        let coil = b.l(p, q, 0.0, r);
        // `sat` has lost 30 % of its slope at 0.52 of its scale.
        let i_bend = i_sat / 0.52;
        let flux = SaturatingFlux { l, i_bend, residual: RESIDUAL };
        b.nonlinear(flux, 1.0, [(coil.current, Nd::GND)], [(coil.current, Nd::GND)], [false]);
        b.state("flux", move |v| {
            let i = v.v(coil.current, Nd::GND) / i_bend;
            l * i_bend * (i / (1.0 + i * i).sqrt() * (1.0 - RESIDUAL) + i * RESIDUAL)
        });
        b.state("saturation", move |v| {
            let i = v.v(coil.current, Nd::GND) / i_bend;
            (1.0 - (1.0 + i * i).powf(-1.5)) * (1.0 - RESIDUAL)
        });
        coil
    } else {
        let coil = b.l(p, q, l, r);
        b.state("flux", move |v| v.s.q[coil.q]);
        coil
    };
    let c = b.p("capacitance");
    b.c(p, q, c);
    let max = b.p("max_current");
    b.rating(Cause::OverCurrent, max, move |v| v.v(coil.current, Nd::GND).abs());
    let r_ca = if max > 0.0 && r > 0.0 { 80.0 / (max * max * r) } else { 10.0 };
    b.heat_path(0.1 * r_ca, 1.0, 0.9 * r_ca, 20.0, 155.0);
}

/// Windings around one core. Each is two ends, turns relative to the primary,
/// and resistance.
fn windings(b: &mut Builder, list: &[(Nd, Nd, f64, f64)]) {
    let l = b.p("primary_inductance");
    let leak = b.p("leakage") * l / 2.0;
    let flux = b.quantity();
    for &(p, q, turns, r) in list {
        let coil = b.l(p, q, leak * turns * turns, r);
        b.link(coil, flux, turns);
        // Ampere's law, written as a current balance at the flux "node".
        b.gain(flux, Nd::GND, coil.current, Nd::GND, -turns);
    }
    let core_loss = b.p("core_loss");
    b.c(flux, Nd::GND, 1.0 / core_loss);
    let sat = b.p("saturation_flux");
    if sat > 0.0 {
        let core = Core { l_mag: l, flux_sat: sat };
        b.nonlinear(core, 1.0, [(flux, Nd::GND)], [(flux, Nd::GND)], [false]);
        b.state("saturation", move |v| v.v(flux, Nd::GND).abs() / sat);
    } else {
        b.gain(flux, Nd::GND, flux, Nd::GND, 1.0 / l);
    }
    b.state("flux", move |v| v.v(flux, Nd::GND));
    // Built to lose about 15 % of its rating as heat.
    let r = 80.0 / (0.15 * b.p("power_rating"));
    b.heat_path(0.3 * r, 30.0, 0.7 * r, 300.0, 130.0);
}

fn transformer(b: &mut Builder) {
    let (p1, p2, s1, s2) = (b.pin(0), b.pin(1), b.pin(2), b.pin(3));
    let n = 1.0 / b.p("ratio");
    let (rp, rs) = (b.p("primary_resistance"), b.p("secondary_resistance"));
    windings(b, &[(p1, p2, 1.0, rp), (s1, s2, n, rs)]);
}

fn transformer_ct(b: &mut Builder) {
    let (p1, p2, s1, ct, s2) = (b.pin(0), b.pin(1), b.pin(2), b.pin(3), b.pin(4));
    let n = 0.5 / b.p("ratio");
    let (rp, rs) = (b.p("primary_resistance"), 0.5 * b.p("secondary_resistance"));
    windings(b, &[(p1, p2, 1.0, rp), (s1, ct, n, rs), (ct, s2, n, rs)]);
}

const OPEN: f64 = 1e-12;

/// Contacts burn or weld when they carry too much for too long.
fn contacts(b: &mut Builder, terminal: usize) {
    let (max, d) = (b.p("max_current"), b.device_index());
    b.rating(Cause::OverCurrent, max, move |v| v.terminal_current(d, terminal).abs());
}

fn switch_spst(b: &mut Builder) {
    let (p, q) = (b.pin(0), b.pin(1));
    let (closed, r) = (b.live("closed"), b.p("resistance"));
    b.g_var(p, q, move |v| if v.s.ctl[closed] > 0.5 { 1.0 / r } else { OPEN });
    contacts(b, 0);
}

fn switch_spdt(b: &mut Builder) {
    let (com, p, q) = (b.pin(0), b.pin(1), b.pin(2));
    let (pos, r) = (b.live("position"), b.p("resistance"));
    b.g_var(com, p, move |v| if v.s.ctl[pos] < 0.5 { 1.0 / r } else { OPEN });
    b.g_var(com, q, move |v| if v.s.ctl[pos] < 0.5 { OPEN } else { 1.0 / r });
    contacts(b, 0);
}

fn relay(b: &mut Builder) {
    let (c1, c2, com, nc, no) = (b.pin(0), b.pin(1), b.pin(2), b.pin(3), b.pin(4));
    let (l, rc) = (b.p("coil_inductance"), b.p("coil_resistance"));
    let coil = b.l(c1, c2, l, rc);
    let rated = b.p("coil_voltage") / rc;
    let (pull, drop) = (b.p("pull_in") * rated, b.p("drop_out") * rated);
    let on = b.aux(1);
    let branch = coil.current.u as usize;
    b.latch(move |x, _, aux| {
        let i = x[branch].abs();
        let now = if aux[on] > 0.5 { i > drop } else { i > pull };
        let next = f64::from(u8::from(now));
        std::mem::replace(&mut aux[on], next) != next
    });
    let r = b.p("resistance");
    b.g_var(com, nc, move |v| if v.s.aux[on] < 0.5 { 1.0 / r } else { OPEN });
    b.g_var(com, no, move |v| if v.s.aux[on] < 0.5 { OPEN } else { 1.0 / r });
    b.state("energized", move |v| v.s.aux[on]);
    contacts(b, 2);
    let r_th = 60.0 / (rated * rated * rc);
    b.heat_path(0.2 * r_th, 5.0, 0.8 * r_th, 60.0, 155.0);
}

fn fuse(b: &mut Builder) {
    let (p, q) = (b.pin(0), b.pin(1));
    let rating = b.p("rating");
    // Fuses drop roughly 0.1 V at their rated current.
    b.r(p, q, 0.1 / rating);
    let d = b.device_index();
    let tau = if b.p("slow") > 0.5 { 20.0 } else { 1.0 };
    b.fuse_rating(rating, tau, move |v| v.terminal_current(d, 0).abs());
    b.heat_path(10.0, 0.1, 100.0 / rating, 5.0, 0.0);
}

fn lamp(b: &mut Builder) {
    const HOT: f64 = 2700.0;
    const COLD: f64 = 298.0;
    let (p, q) = (b.pin(0), b.pin(1));
    let (volts, watts) = (b.p("voltage"), b.p("power"));
    let r_hot = volts * volts / watts;
    let d = b.device_index();
    // Tungsten's resistance grows slightly faster than its temperature.
    b.g_var(p, q, move |v| {
        let t = v.s.tj[d] + 273.15;
        1.0 / (r_hot * (t / HOT).max(0.05).powf(1.2))
    });
    let capacity = watts * b.p("warm_up") / (HOT - COLD) * 3.0;
    b.filament(watts, HOT, capacity, 2900.0);
    b.state("brightness", move |v| ((v.s.tj[d] + 273.15) / HOT).max(0.0).powi(8));
}
