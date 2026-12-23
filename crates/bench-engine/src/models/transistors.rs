//! Bipolar transistors, JFETs and MOSFETs.

use crate::circuit::{Builder, Cause, Nd};
use crate::devices::semiconductors::{Bjt, Diode, Graded, Jfet, Mosfet};
use crate::noise::thermal;
use crate::spec::*;

const POS: (f64, f64) = (0.0, 1e12);
const CURRENT: (f64, f64) = (0.0, 1.0);

const BJT_PINS: &[Terminal] = &[
    t("collector", "Carries the large, controlled current."),
    t("base", "The small current here controls the large one."),
    t("emitter", "Where both currents leave (NPN) or enter (PNP)."),
];
const FET_PINS: &[Terminal] = &[
    t("drain", "Carries the controlled current."),
    t("gate", "The voltage here controls the current. Takes almost no current itself."),
    t("source", "The reference for the gate voltage."),
];

const REGION: &[StateInfo] = &[st(
    "region",
    "",
    "What the transistor is doing: 0 off, 1 amplifying, 2 fully on, 3 reversed.",
)];

const P_RJC: Param =
    fixed("junction_to_case", "K/W", 80.0, (0.001, 1e4), "Heat path from the chip to the case.");
const P_RCA: Param = fixed(
    "case_to_ambient",
    "K/W",
    120.0,
    (0.001, 1e4),
    "Heat path from the case to the air. A heat sink lowers it.",
);
const P_TMAX: Param =
    fixed("max_temperature", "°C", 150.0, (0.0, 1e3), "Junction temperature it survives.");

const BJT_PARAMS: &[Param] = &[
    fixed("is", "A", 1e-14, (1e-30, 1.0), "Saturation current. Sets the base-emitter voltage.")
        .varies(Spread::Relative(0.4)),
    fixed("bf", "", 200.0, (0.1, 1e5), "Current gain (beta, hFE).").varies(Spread::Relative(0.6)),
    fixed("nf", "", 1.0, (0.5, 5.0), "Forward emission coefficient."),
    fixed("vaf", "V", 100.0, (0.1, 1e9), "Early voltage. Sets the output resistance."),
    fixed("ikf", "A", 0.1, (1e-9, 1e9), "Collector current where the gain starts to fall."),
    fixed("ise", "A", 0.0, CURRENT, "Base leakage. Lowers the gain at small currents."),
    fixed("ne", "", 1.5, (0.5, 10.0), "Emission coefficient of the base leakage."),
    fixed("br", "", 4.0, (0.01, 1e5), "Current gain with collector and emitter swapped."),
    fixed("var", "V", 1e9, (0.1, 1e9), "Reverse Early voltage."),
    fixed("ikr", "A", 1e9, (1e-9, 1e9), "Reverse high-current corner."),
    fixed("isc", "A", 0.0, CURRENT, "Base-collector leakage."),
    fixed("nc", "", 2.0, (0.5, 10.0), "Emission coefficient of the base-collector leakage."),
    fixed("rb", "Ω", 10.0, POS, "Base resistance."),
    fixed("re", "Ω", 0.0, POS, "Emitter resistance."),
    fixed("rc", "Ω", 1.0, POS, "Collector resistance."),
    fixed("cje", "F", 8e-12, (0.0, 1e-3), "Base-emitter capacitance at 0 V."),
    fixed("vje", "V", 0.75, (0.1, 5.0), "Base-emitter junction potential."),
    fixed("mje", "", 0.33, (0.01, 0.95), "Base-emitter grading coefficient."),
    fixed(
        "cjc",
        "F",
        4e-12,
        (0.0, 1e-3),
        "Base-collector capacitance at 0 V. The Miller effect multiplies it.",
    ),
    fixed("vjc", "V", 0.75, (0.1, 5.0), "Base-collector junction potential."),
    fixed("mjc", "", 0.33, (0.01, 0.95), "Base-collector grading coefficient."),
    fixed("tf", "s", 0.4e-9, (0.0, 1.0), "Forward transit time. Sets the speed limit."),
    fixed("tr", "s", 100e-9, (0.0, 1.0), "Reverse transit time. Delays leaving saturation."),
    fixed("eg", "eV", 1.11, (0.1, 5.0), "Band gap: 1.11 silicon, 0.67 germanium."),
    fixed("xti", "", 3.0, (0.0, 10.0), "Temperature exponent of the saturation current."),
    fixed("xtb", "", 1.5, (-5.0, 10.0), "Temperature exponent of the gain."),
    fixed("max_vce", "V", 40.0, POS, "Rated collector-emitter voltage. 0 for unlimited."),
    fixed("max_vbe_reverse", "V", 6.0, POS, "Rated reverse base-emitter voltage. 0 for unlimited."),
    fixed("max_current", "A", 0.2, POS, "Rated collector current. 0 for unlimited."),
    fixed(
        "noise_corner",
        "Hz",
        1e3,
        (0.0, 1e7),
        "Below this frequency the noise of its base current rises as 1/f.",
    ),
    P_RJC,
    P_RCA,
    P_TMAX,
];

const FET_REGION: &[StateInfo] = REGION;

const JFET_PARAMS: &[Param] = &[
    fixed("vto", "V", -2.0, (-100.0, 0.0), "Gate voltage that shuts it off (pinch-off).")
        .varies(Spread::Relative(0.5)),
    fixed("beta", "A/V²", 1e-3, (1e-9, 1e3), "Transconductance coefficient.")
        .varies(Spread::Relative(0.2)),
    fixed(
        "lambda",
        "1/V",
        5e-3,
        (0.0, 1.0),
        "Channel-length modulation. Sets the output resistance.",
    ),
    fixed("is", "A", 1e-14, (1e-30, 1.0), "Gate junction saturation current."),
    fixed("cgs", "F", 4e-12, (0.0, 1e-3), "Gate-source capacitance at 0 V."),
    fixed("cgd", "F", 3e-12, (0.0, 1e-3), "Gate-drain capacitance at 0 V."),
    fixed("pb", "V", 0.8, (0.1, 5.0), "Gate junction potential."),
    fixed("rd", "Ω", 10.0, POS, "Drain resistance."),
    fixed("rs", "Ω", 10.0, POS, "Source resistance."),
    fixed("max_vds", "V", 25.0, POS, "Rated drain-source voltage. 0 for unlimited."),
    fixed("noise_corner", "Hz", 100.0, (0.0, 1e7), "Below this frequency its noise rises as 1/f."),
    P_RJC,
    P_RCA,
    P_TMAX,
];

const MOS_PARAMS: &[Param] = &[
    fixed("vto", "V", 2.0, (-20.0, 20.0), "Gate voltage where it starts to conduct (threshold).")
        .varies(Spread::Relative(0.3)),
    fixed("kp", "A/V²", 0.2, (1e-9, 1e4), "Transconductance coefficient.")
        .varies(Spread::Relative(0.2)),
    fixed("lambda", "1/V", 5e-3, (0.0, 1.0), "Channel-length modulation."),
    fixed("ksub", "V", 0.05, (1e-3, 1.0), "Width of the soft turn-on below the threshold."),
    fixed("rd", "Ω", 0.5, POS, "Drain resistance."),
    fixed("rs", "Ω", 0.1, POS, "Source resistance."),
    fixed("rg", "Ω", 5.0, POS, "Gate resistance."),
    fixed("cgs", "F", 40e-12, (0.0, 1e-3), "Gate-source capacitance."),
    fixed("cgd_max", "F", 40e-12, (0.0, 1e-3), "Gate-drain capacitance when fully on."),
    fixed("cgd_min", "F", 4e-12, (0.0, 1e-3), "Gate-drain capacitance at high drain voltage."),
    fixed("body_is", "A", 1e-12, (1e-30, 1.0), "Body diode saturation current."),
    fixed("body_cj", "F", 40e-12, (0.0, 1e-3), "Body diode capacitance at 0 V."),
    fixed("body_rs", "Ω", 0.1, POS, "Body diode series resistance."),
    fixed("max_vds", "V", 60.0, POS, "Rated drain-source voltage. 0 for unlimited."),
    fixed(
        "max_vgs",
        "V",
        20.0,
        POS,
        "Rated gate voltage. Beyond it the gate oxide is punctured. 0 for unlimited.",
    ),
    fixed("max_current", "A", 0.3, POS, "Rated drain current. 0 for unlimited."),
    fixed("noise_corner", "Hz", 2e4, (0.0, 1e7), "Below this frequency its noise rises as 1/f."),
    P_RJC,
    P_RCA,
    P_TMAX,
];

pub const MODELS: &[ModelSpec] = &[
    ModelSpec {
        name: "npn",
        about: "A small current into the base lets a large one flow from collector to emitter.",
        terminals: BJT_PINS,
        params: BJT_PARAMS,
        states: REGION,
        presets: &[
            preset(
                "2N3904",
                "General-purpose small signal.",
                &[
                    ("is", 6.734e-15),
                    ("bf", 416.4),
                    ("vaf", 74.03),
                    ("ikf", 66.78e-3),
                    ("ise", 6.734e-15),
                    ("ne", 1.259),
                    ("br", 0.7371),
                    ("rb", 10.0),
                    ("rc", 1.0),
                    ("cje", 4.493e-12),
                    ("vje", 0.75),
                    ("mje", 0.2593),
                    ("cjc", 3.638e-12),
                    ("vjc", 0.75),
                    ("mjc", 0.3085),
                    ("tf", 301.2e-12),
                    ("tr", 239.5e-9),
                    ("max_vce", 40.0),
                    ("max_current", 0.2),
                ],
            ),
            preset(
                "2N2222",
                "General-purpose, up to 0.6 A.",
                &[
                    ("is", 14.34e-15),
                    ("bf", 255.9),
                    ("vaf", 74.03),
                    ("ikf", 0.2847),
                    ("ise", 14.34e-15),
                    ("ne", 1.307),
                    ("br", 6.092),
                    ("rb", 10.0),
                    ("rc", 1.0),
                    ("cje", 22.01e-12),
                    ("vje", 0.75),
                    ("mje", 0.377),
                    ("cjc", 7.306e-12),
                    ("vjc", 0.75),
                    ("mjc", 0.3416),
                    ("tf", 411.1e-12),
                    ("tr", 46.91e-9),
                    ("max_vce", 40.0),
                    ("max_current", 0.6),
                ],
            ),
            preset(
                "BC547B",
                "Low-noise small signal, European standard.",
                &[
                    ("is", 2.39e-14),
                    ("bf", 294.3),
                    ("nf", 1.008),
                    ("vaf", 63.2),
                    ("ikf", 0.1357),
                    ("ise", 3.545e-15),
                    ("ne", 1.541),
                    ("br", 7.946),
                    ("ikr", 0.1144),
                    ("isc", 6.272e-14),
                    ("nc", 1.243),
                    ("var", 25.9),
                    ("rb", 60.0),
                    ("re", 0.4683),
                    ("rc", 0.85),
                    ("cje", 1.358e-11),
                    ("vje", 0.65),
                    ("mje", 0.3279),
                    ("cjc", 3.728e-12),
                    ("vjc", 0.3997),
                    ("mjc", 0.2955),
                    ("tf", 4.391e-10),
                    ("tr", 0.0),
                    ("max_vce", 45.0),
                    ("max_current", 0.1),
                    ("noise_corner", 100.0),
                ],
            ),
            preset(
                "2N5088",
                "High gain, low noise. Common in audio preamps and fuzz.",
                &[
                    ("is", 5.911e-15),
                    ("bf", 1122.0),
                    ("vaf", 62.37),
                    ("ikf", 14.92e-3),
                    ("ise", 5.911e-15),
                    ("ne", 1.394),
                    ("br", 1.271),
                    ("rb", 10.0),
                    ("rc", 1.61),
                    ("cje", 4.973e-12),
                    ("vje", 0.75),
                    ("mje", 0.4146),
                    ("cjc", 4.017e-12),
                    ("vjc", 0.75),
                    ("mjc", 0.3174),
                    ("tf", 821.7e-12),
                    ("tr", 4.673e-9),
                    ("max_vce", 30.0),
                    ("max_current", 0.05),
                ],
            ),
            preset(
                "BD139",
                "1.5 A driver transistor.",
                &[
                    ("is", 1e-13),
                    ("bf", 160.0),
                    ("vaf", 220.0),
                    ("ikf", 1.0),
                    ("ise", 2e-13),
                    ("ne", 1.6),
                    ("br", 10.0),
                    ("rb", 5.0),
                    ("rc", 0.1),
                    ("cje", 100e-12),
                    ("cjc", 25e-12),
                    ("tf", 0.8e-9),
                    ("tr", 500e-9),
                    ("max_vce", 80.0),
                    ("max_current", 1.5),
                    ("junction_to_case", 10.0),
                    ("case_to_ambient", 90.0),
                ],
            ),
            preset(
                "TIP31C",
                "3 A power transistor.",
                &[
                    ("is", 1.8e-12),
                    ("bf", 100.0),
                    ("vaf", 100.0),
                    ("ikf", 1.8),
                    ("ise", 5e-12),
                    ("ne", 1.6),
                    ("br", 5.0),
                    ("rb", 1.0),
                    ("rc", 0.08),
                    ("cje", 230e-12),
                    ("cjc", 120e-12),
                    ("tf", 45e-9),
                    ("tr", 1e-6),
                    ("max_vce", 100.0),
                    ("max_current", 3.0),
                    ("junction_to_case", 3.1),
                    ("case_to_ambient", 59.0),
                ],
            ),
            preset(
                "2N3055",
                "15 A power transistor. Classic power amplifier output.",
                &[
                    ("is", 4.66e-12),
                    ("bf", 110.0),
                    ("vaf", 100.0),
                    ("ikf", 4.0),
                    ("ise", 1.339e-11),
                    ("ne", 1.53),
                    ("br", 2.949),
                    ("rb", 0.5),
                    ("rc", 0.04),
                    ("cje", 580e-12),
                    ("cjc", 210e-12),
                    ("tf", 80e-9),
                    ("tr", 2e-6),
                    ("max_vce", 60.0),
                    ("max_vbe_reverse", 7.0),
                    ("max_current", 15.0),
                    ("junction_to_case", 1.5),
                    ("case_to_ambient", 35.0),
                    ("max_temperature", 200.0),
                ],
            ),
            preset(
                "2N5551",
                "High voltage, 160 V.",
                &[
                    ("is", 2.511e-15),
                    ("bf", 242.6),
                    ("vaf", 100.0),
                    ("ikf", 0.3458),
                    ("ise", 2.511e-15),
                    ("ne", 1.249),
                    ("br", 3.197),
                    ("rb", 10.0),
                    ("rc", 1.0),
                    ("cje", 1.879e-11),
                    ("cjc", 4.883e-12),
                    ("tf", 5.6e-10),
                    ("tr", 1.202e-09),
                    ("max_vce", 160.0),
                    ("max_vbe_reverse", 6.0),
                    ("max_current", 0.6),
                    ("mje", 0.3416),
                    ("mjc", 0.3047),
                ],
            ),
            preset(
                "S9014",
                "Low-noise small signal, for preamplifiers.",
                &[
                    ("is", 5.2e-14),
                    ("bf", 300.0),
                    ("vaf", 100.0),
                    ("ikf", 0.2),
                    ("ise", 2e-14),
                    ("ne", 1.5),
                    ("br", 6.0),
                    ("rb", 40.0),
                    ("rc", 1.0),
                    ("cje", 1.2e-11),
                    ("cjc", 5.3e-12),
                    ("tf", 5.5e-10),
                    ("tr", 5e-08),
                    ("max_vce", 45.0),
                    ("max_vbe_reverse", 5.0),
                    ("max_current", 0.1),
                    ("noise_corner", 100.0),
                    ("case_to_ambient", 195.0),
                ],
            ),
            preset(
                "S9018",
                "Very fast, for radio up to 1 GHz.",
                &[
                    ("is", 3e-15),
                    ("bf", 110.0),
                    ("vaf", 60.0),
                    ("ikf", 0.06),
                    ("ise", 5e-15),
                    ("ne", 1.6),
                    ("br", 2.0),
                    ("rb", 25.0),
                    ("rc", 3.0),
                    ("cje", 2e-12),
                    ("cjc", 2.5e-12),
                    ("tf", 1.25e-10),
                    ("tr", 1e-08),
                    ("max_vce", 15.0),
                    ("max_vbe_reverse", 5.0),
                    ("max_current", 0.05),
                    ("mjc", 0.25),
                    ("case_to_ambient", 195.0),
                ],
            ),
            preset(
                "S8050",
                "Up to 1.5 A, for small loudspeaker amplifiers. As the SS8050; some makers' S8050 allows only 0.5 A.",
                &[
                    ("is", 8.2e-14),
                    ("bf", 200.0),
                    ("vaf", 80.0),
                    ("ikf", 1.2),
                    ("ise", 5e-14),
                    ("ne", 1.5),
                    ("br", 10.0),
                    ("rb", 5.0),
                    ("rc", 0.3),
                    ("cje", 6e-11),
                    ("cjc", 2.17e-11),
                    ("tf", 8e-10),
                    ("tr", 8e-08),
                    ("max_vce", 25.0),
                    ("max_vbe_reverse", 6.0),
                    ("max_current", 1.5),
                    ("junction_to_case", 45.0),
                    ("case_to_ambient", 80.0),
                ],
            ),
            preset(
                "C945",
                "General-purpose audio, Japanese standard 2SC945.",
                &[
                    ("is", 3e-14),
                    ("bf", 280.0),
                    ("vaf", 90.0),
                    ("ikf", 0.2),
                    ("ise", 1.5e-14),
                    ("ne", 1.5),
                    ("br", 5.0),
                    ("rb", 30.0),
                    ("rc", 1.2),
                    ("cje", 1.2e-11),
                    ("cjc", 7.2e-12),
                    ("tf", 6e-10),
                    ("tr", 8e-08),
                    ("max_vce", 50.0),
                    ("max_vbe_reverse", 5.0),
                    ("max_current", 0.15),
                    ("case_to_ambient", 195.0),
                ],
            ),
            preset(
                "C1815",
                "General-purpose audio, Japanese standard 2SC1815.",
                &[
                    ("is", 2e-14),
                    ("bf", 300.0),
                    ("vaf", 100.0),
                    ("ikf", 0.25),
                    ("ise", 1e-14),
                    ("ne", 1.5),
                    ("br", 5.0),
                    ("rb", 18.0),
                    ("rc", 1.0),
                    ("cje", 8e-12),
                    ("cjc", 4.8e-12),
                    ("tf", 5e-10),
                    ("tr", 8e-08),
                    ("max_vce", 50.0),
                    ("max_vbe_reverse", 5.0),
                    ("max_current", 0.15),
                    ("noise_corner", 100.0),
                    ("max_temperature", 125.0),
                    ("case_to_ambient", 170.0),
                ],
            ),
            preset(
                "TIP41C",
                "6 A power transistor.",
                &[
                    ("is", 3e-12),
                    ("bf", 110.0),
                    ("vaf", 100.0),
                    ("ikf", 3.0),
                    ("ise", 8e-12),
                    ("ne", 1.6),
                    ("br", 5.0),
                    ("rb", 0.6),
                    ("rc", 0.05),
                    ("cje", 4e-10),
                    ("cjc", 2.2e-10),
                    ("tf", 4.5e-08),
                    ("tr", 1e-06),
                    ("max_vce", 100.0),
                    ("max_vbe_reverse", 5.0),
                    ("max_current", 6.0),
                    ("junction_to_case", 1.67),
                    ("case_to_ambient", 60.6),
                ],
            ),
            preset(
                "D882",
                "3 A medium power, fast. Japanese standard 2SD882.",
                &[
                    ("is", 4e-13),
                    ("bf", 200.0),
                    ("vaf", 80.0),
                    ("ikf", 3.5),
                    ("ise", 4e-13),
                    ("ne", 1.5),
                    ("br", 10.0),
                    ("rb", 1.5),
                    ("rc", 0.13),
                    ("cje", 2.5e-10),
                    ("cjc", 1.08e-10),
                    ("tf", 1.68e-09),
                    ("tr", 3e-07),
                    ("max_vce", 30.0),
                    ("max_vbe_reverse", 5.0),
                    ("max_current", 3.0),
                    ("junction_to_case", 10.0),
                    ("case_to_ambient", 112.5),
                ],
            ),
        ],
        build: npn,
    },
    ModelSpec {
        name: "pnp",
        about: "The mirror image of an NPN: current drawn out of the base lets current flow from emitter to collector.",
        terminals: BJT_PINS,
        params: BJT_PARAMS,
        states: REGION,
        presets: &[
            preset(
                "2N3906",
                "General-purpose small signal. Partner of the 2N3904.",
                &[
                    ("is", 1.41e-15),
                    ("bf", 180.7),
                    ("vaf", 18.7),
                    ("ikf", 80e-3),
                    ("ise", 0.0),
                    ("ne", 1.5),
                    ("br", 4.977),
                    ("rb", 10.0),
                    ("rc", 2.5),
                    ("cje", 8.063e-12),
                    ("vje", 0.75),
                    ("mje", 0.3677),
                    ("cjc", 9.728e-12),
                    ("vjc", 0.75),
                    ("mjc", 0.5776),
                    ("tf", 179.3e-12),
                    ("tr", 33.42e-9),
                    ("max_vce", 40.0),
                    ("max_vbe_reverse", 5.0),
                    ("max_current", 0.2),
                ],
            ),
            preset(
                "2N2907",
                "General-purpose, up to 0.6 A. Partner of the 2N2222.",
                &[
                    ("is", 650.6e-18),
                    ("bf", 231.7),
                    ("vaf", 115.7),
                    ("ikf", 1.079),
                    ("ise", 54.81e-15),
                    ("ne", 1.829),
                    ("br", 3.563),
                    ("rb", 10.0),
                    ("rc", 0.715),
                    ("cje", 19.82e-12),
                    ("vje", 0.75),
                    ("mje", 0.3357),
                    ("cjc", 14.76e-12),
                    ("vjc", 0.75),
                    ("mjc", 0.5383),
                    ("tf", 603.7e-12),
                    ("tr", 111.3e-9),
                    ("max_vce", 60.0),
                    ("max_vbe_reverse", 5.0),
                    ("max_current", 0.6),
                ],
            ),
            preset(
                "BC557B",
                "Low-noise small signal. Partner of the BC547.",
                &[
                    ("is", 3.834e-14),
                    ("bf", 344.4),
                    ("nf", 1.008),
                    ("vaf", 21.11),
                    ("ikf", 0.08039),
                    ("ise", 1.219e-14),
                    ("ne", 1.528),
                    ("br", 14.84),
                    ("ikr", 0.047),
                    ("isc", 2.852e-13),
                    ("nc", 1.28),
                    ("var", 32.02),
                    ("rb", 50.0),
                    ("re", 0.6202),
                    ("rc", 0.5713),
                    ("cje", 1.23e-11),
                    ("vje", 0.6106),
                    ("mje", 0.378),
                    ("cjc", 1.084e-11),
                    ("vjc", 0.1022),
                    ("mjc", 0.3563),
                    ("tf", 5.595e-10),
                    ("tr", 0.0),
                    ("max_vce", 45.0),
                    ("max_vbe_reverse", 5.0),
                    ("max_current", 0.1),
                    ("noise_corner", 100.0),
                ],
            ),
            preset(
                "BD140",
                "1.5 A driver transistor. Partner of the BD139.",
                &[
                    ("is", 1e-13),
                    ("bf", 160.0),
                    ("vaf", 120.0),
                    ("ikf", 1.0),
                    ("ise", 2e-13),
                    ("ne", 1.6),
                    ("br", 10.0),
                    ("rb", 5.0),
                    ("rc", 0.1),
                    ("cje", 110e-12),
                    ("cjc", 35e-12),
                    ("tf", 1e-9),
                    ("tr", 500e-9),
                    ("max_vce", 80.0),
                    ("max_vbe_reverse", 5.0),
                    ("max_current", 1.5),
                    ("junction_to_case", 10.0),
                    ("case_to_ambient", 90.0),
                ],
            ),
            preset(
                "TIP32C",
                "3 A power transistor. Partner of the TIP31.",
                &[
                    ("is", 1.8e-12),
                    ("bf", 90.0),
                    ("vaf", 80.0),
                    ("ikf", 1.6),
                    ("ise", 5e-12),
                    ("ne", 1.6),
                    ("br", 5.0),
                    ("rb", 1.0),
                    ("rc", 0.1),
                    ("cje", 250e-12),
                    ("cjc", 160e-12),
                    ("tf", 45e-9),
                    ("tr", 1e-6),
                    ("max_vce", 100.0),
                    ("max_vbe_reverse", 5.0),
                    ("max_current", 3.0),
                    ("junction_to_case", 3.1),
                    ("case_to_ambient", 59.0),
                ],
            ),
            preset(
                "MJ2955",
                "15 A power transistor. Partner of the 2N3055.",
                &[
                    ("is", 4.66e-12),
                    ("bf", 100.0),
                    ("vaf", 80.0),
                    ("ikf", 4.0),
                    ("ise", 1.3e-11),
                    ("ne", 1.53),
                    ("br", 3.0),
                    ("rb", 0.5),
                    ("rc", 0.05),
                    ("cje", 600e-12),
                    ("cjc", 300e-12),
                    ("tf", 80e-9),
                    ("tr", 2e-6),
                    ("max_vce", 60.0),
                    ("max_vbe_reverse", 7.0),
                    ("max_current", 15.0),
                    ("junction_to_case", 1.5),
                    ("case_to_ambient", 35.0),
                    ("max_temperature", 200.0),
                ],
            ),
            preset(
                "AC128",
                "Germanium. The sound of early fuzz pedals; leaky and sensitive to heat.",
                &[
                    ("is", 2e-6),
                    ("bf", 90.0),
                    ("vaf", 50.0),
                    ("ikf", 0.5),
                    ("ise", 1e-6),
                    ("ne", 1.7),
                    ("br", 10.0),
                    ("rb", 25.0),
                    ("rc", 0.5),
                    ("cje", 100e-12),
                    ("vje", 0.3),
                    ("cjc", 100e-12),
                    ("vjc", 0.3),
                    ("mjc", 0.4),
                    ("tf", 100e-9),
                    ("tr", 2e-6),
                    ("eg", 0.67),
                    ("max_vce", 32.0),
                    ("max_vbe_reverse", 10.0),
                    ("max_current", 1.0),
                    ("junction_to_case", 40.0),
                    ("case_to_ambient", 250.0),
                    ("max_temperature", 90.0),
                    ("noise_corner", 1e4),
                ],
            ),
            preset(
                "2N5401",
                "High voltage, 150 V. Partner of the 2N5551.",
                &[
                    ("is", 2.148e-14),
                    ("bf", 132.1),
                    ("vaf", 100.0),
                    ("ikf", 0.1848),
                    ("ise", 2.148e-14),
                    ("ne", 1.375),
                    ("br", 3.661),
                    ("rb", 10.0),
                    ("rc", 1.6),
                    ("cje", 7.339e-11),
                    ("cjc", 1.763e-11),
                    ("tf", 6.419e-10),
                    ("tr", 1.476e-09),
                    ("max_vce", 150.0),
                    ("max_vbe_reverse", 5.0),
                    ("max_current", 0.6),
                    ("mje", 0.3777),
                    ("mjc", 0.5312),
                ],
            ),
            preset(
                "2N5087",
                "High gain, low noise. For the first stage of a preamplifier.",
                &[
                    ("is", 6.734e-15),
                    ("bf", 400.0),
                    ("vaf", 45.7),
                    ("ikf", 0.1962),
                    ("ise", 6.734e-15),
                    ("ne", 1.741),
                    ("br", 2.683),
                    ("rb", 10.0),
                    ("rc", 1.67),
                    ("cje", 7.5e-12),
                    ("cjc", 6.2e-12),
                    ("tf", 4.678e-10),
                    ("tr", 1.01e-08),
                    ("max_vce", 50.0),
                    ("max_vbe_reverse", 3.0),
                    ("max_current", 0.05),
                    ("mje", 0.2861),
                    ("mjc", 0.301),
                    ("noise_corner", 100.0),
                ],
            ),
            preset(
                "S9015",
                "Low-noise small signal. Partner of the S9014.",
                &[
                    ("is", 2.4e-14),
                    ("bf", 300.0),
                    ("vaf", 50.0),
                    ("ikf", 0.15),
                    ("ise", 1e-14),
                    ("ne", 1.5),
                    ("br", 6.0),
                    ("rb", 40.0),
                    ("rc", 1.2),
                    ("cje", 1.4e-11),
                    ("cjc", 1.08e-11),
                    ("tf", 7.8e-10),
                    ("tr", 6e-08),
                    ("max_vce", 45.0),
                    ("max_vbe_reverse", 5.0),
                    ("max_current", 0.1),
                    ("noise_corner", 100.0),
                    ("case_to_ambient", 195.0),
                ],
            ),
            preset(
                "S8550",
                "Up to 1.5 A. Partner of the S8050, and as the SS8550; some makers' S8550 allows only 0.5 A.",
                &[
                    ("is", 8.2e-14),
                    ("bf", 180.0),
                    ("vaf", 40.0),
                    ("ikf", 1.2),
                    ("ise", 5e-14),
                    ("ne", 1.5),
                    ("br", 10.0),
                    ("rb", 5.0),
                    ("rc", 0.3),
                    ("cje", 7e-11),
                    ("cjc", 3.6e-11),
                    ("tf", 7.5e-10),
                    ("tr", 8e-08),
                    ("max_vce", 25.0),
                    ("max_vbe_reverse", 6.0),
                    ("max_current", 1.5),
                    ("junction_to_case", 45.0),
                    ("case_to_ambient", 80.0),
                ],
            ),
            preset(
                "TIP42C",
                "6 A power transistor. Partner of the TIP41.",
                &[
                    ("is", 3e-12),
                    ("bf", 100.0),
                    ("vaf", 80.0),
                    ("ikf", 2.6),
                    ("ise", 8e-12),
                    ("ne", 1.6),
                    ("br", 5.0),
                    ("rb", 0.6),
                    ("rc", 0.06),
                    ("cje", 4.3e-10),
                    ("cjc", 3e-10),
                    ("tf", 4.5e-08),
                    ("tr", 1e-06),
                    ("max_vce", 100.0),
                    ("max_vbe_reverse", 5.0),
                    ("max_current", 6.0),
                    ("junction_to_case", 1.67),
                    ("case_to_ambient", 60.6),
                ],
            ),
            preset(
                "B772",
                "3 A medium power, fast. Partner of the D882, Japanese standard 2SB772.",
                &[
                    ("is", 4e-13),
                    ("bf", 200.0),
                    ("vaf", 50.0),
                    ("ikf", 3.0),
                    ("ise", 4e-13),
                    ("ne", 1.5),
                    ("br", 10.0),
                    ("rb", 1.5),
                    ("rc", 0.12),
                    ("cje", 2.8e-10),
                    ("cjc", 1.32e-10),
                    ("tf", 1.9e-09),
                    ("tr", 3e-07),
                    ("max_vce", 30.0),
                    ("max_vbe_reverse", 5.0),
                    ("max_current", 3.0),
                    ("junction_to_case", 10.0),
                    ("case_to_ambient", 112.5),
                ],
            ),
        ],
        build: pnp,
    },
    ModelSpec {
        name: "njfet",
        about: "Conducts until a negative gate voltage pinches it off. Gentle on weak signals.",
        terminals: FET_PINS,
        params: JFET_PARAMS,
        states: FET_REGION,
        presets: &[
            preset(
                "2N5457",
                "General-purpose audio JFET.",
                &[
                    ("vto", -1.8),
                    ("beta", 1.125e-3),
                    ("lambda", 2.3e-3),
                    ("is", 33.57e-15),
                    ("cgs", 4.627e-12),
                    ("cgd", 2.8e-12),
                    ("max_vds", 25.0),
                ],
            ),
            preset(
                "J201",
                "Low pinch-off. Common in guitar preamps.",
                &[
                    ("vto", -0.65),
                    ("beta", 1.4e-3),
                    ("lambda", 4e-3),
                    ("is", 114.5e-15),
                    ("cgs", 3.9e-12),
                    ("cgd", 4.6e-12),
                    ("max_vds", 40.0),
                ],
            ),
            preset(
                "2N3819",
                "General-purpose.",
                &[
                    ("vto", -3.0),
                    ("beta", 1.304e-3),
                    ("lambda", 2.25e-3),
                    ("is", 33.57e-15),
                    ("rd", 1.0),
                    ("rs", 1.0),
                    ("cgs", 2.414e-12),
                    ("cgd", 1.6e-12),
                    ("max_vds", 25.0),
                ],
            ),
            preset(
                "J111",
                "Low on-resistance. Used as an audio switch.",
                &[
                    ("vto", -6.0),
                    ("beta", 3e-3),
                    ("lambda", 5e-3),
                    ("is", 100e-15),
                    ("rd", 5.0),
                    ("rs", 5.0),
                    ("cgs", 10e-12),
                    ("cgd", 10e-12),
                    ("max_vds", 35.0),
                ],
            ),
        ],
        build: njfet,
    },
    ModelSpec {
        name: "pjfet",
        about: "The mirror image of an N-channel JFET.",
        terminals: FET_PINS,
        params: JFET_PARAMS,
        states: FET_REGION,
        presets: &[
            preset(
                "2N5460",
                "General-purpose.",
                &[
                    ("vto", -2.2),
                    ("beta", 0.7e-3),
                    ("lambda", 10e-3),
                    ("cgs", 6e-12),
                    ("cgd", 3e-12),
                    ("max_vds", 40.0),
                ],
            ),
            preset(
                "J175",
                "Low on-resistance. Used as an audio switch.",
                &[
                    ("vto", -4.0),
                    ("beta", 1.5e-3),
                    ("lambda", 10e-3),
                    ("cgs", 11e-12),
                    ("cgd", 10e-12),
                    ("max_vds", 30.0),
                ],
            ),
        ],
        build: pjfet,
    },
    ModelSpec {
        name: "nmos",
        about: "A voltage on the gate opens a channel from drain to source.",
        terminals: FET_PINS,
        params: MOS_PARAMS,
        states: FET_REGION,
        presets: &[
            preset(
                "2N7000",
                "Small switch, 60 V.",
                &[
                    ("vto", 2.0),
                    ("kp", 0.3),
                    ("rd", 1.0),
                    ("rs", 0.2),
                    ("rg", 20.0),
                    ("cgs", 22e-12),
                    ("cgd_max", 50e-12),
                    ("cgd_min", 3e-12),
                    ("body_cj", 40e-12),
                    ("max_vds", 60.0),
                    ("max_current", 0.2),
                ],
            ),
            preset(
                "BS170",
                "Small switch, 60 V, 0.5 A. Common in guitar pedals.",
                &[
                    ("vto", 1.9),
                    ("kp", 0.32),
                    ("rd", 0.9),
                    ("rs", 0.2),
                    ("rg", 20.0),
                    ("cgs", 24e-12),
                    ("cgd_max", 60e-12),
                    ("cgd_min", 5e-12),
                    ("body_cj", 40e-12),
                    ("max_vds", 60.0),
                    ("max_current", 0.5),
                ],
            ),
            preset(
                "IRF540N",
                "33 A power MOSFET.",
                &[
                    ("vto", 3.6),
                    ("kp", 35.0),
                    ("lambda", 3e-3),
                    ("ksub", 0.1),
                    ("rd", 25e-3),
                    ("rs", 9e-3),
                    ("rg", 2.0),
                    ("cgs", 1.9e-9),
                    ("cgd_max", 1.5e-9),
                    ("cgd_min", 40e-12),
                    ("body_is", 2e-12),
                    ("body_cj", 1e-9),
                    ("body_rs", 5e-3),
                    ("max_vds", 100.0),
                    ("max_current", 33.0),
                    ("junction_to_case", 1.15),
                    ("case_to_ambient", 61.0),
                    ("max_temperature", 175.0),
                ],
            ),
            preset(
                "IRLZ44N",
                "Fully on at a 5 V gate voltage.",
                &[
                    ("vto", 1.9),
                    ("kp", 80.0),
                    ("lambda", 3e-3),
                    ("ksub", 0.08),
                    ("rd", 10e-3),
                    ("rs", 6e-3),
                    ("rg", 2.0),
                    ("cgs", 1.6e-9),
                    ("cgd_max", 1.8e-9),
                    ("cgd_min", 100e-12),
                    ("body_is", 5e-12),
                    ("body_cj", 1.2e-9),
                    ("body_rs", 4e-3),
                    ("max_vds", 55.0),
                    ("max_vgs", 16.0),
                    ("max_current", 47.0),
                    ("junction_to_case", 1.4),
                    ("case_to_ambient", 61.0),
                    ("max_temperature", 175.0),
                ],
            ),
        ],
        build: nmos,
    },
    ModelSpec {
        name: "pmos",
        about: "The mirror image of an N-channel MOSFET: conducts when the gate is below the source.",
        terminals: FET_PINS,
        params: MOS_PARAMS,
        states: FET_REGION,
        presets: &[
            preset(
                "BS250",
                "Small switch, 45 V. `vto` is given as a positive number.",
                &[
                    ("vto", 2.5),
                    ("kp", 0.12),
                    ("rd", 4.0),
                    ("rs", 0.5),
                    ("rg", 20.0),
                    ("cgs", 40e-12),
                    ("cgd_max", 60e-12),
                    ("cgd_min", 6e-12),
                    ("max_vds", 45.0),
                    ("max_current", 0.25),
                ],
            ),
            preset(
                "IRF9540N",
                "23 A power MOSFET. Partner of the IRF540N.",
                &[
                    ("vto", 3.5),
                    ("kp", 16.0),
                    ("lambda", 5e-3),
                    ("ksub", 0.1),
                    ("rd", 60e-3),
                    ("rs", 15e-3),
                    ("rg", 2.0),
                    ("cgs", 1.2e-9),
                    ("cgd_max", 1.4e-9),
                    ("cgd_min", 80e-12),
                    ("body_is", 2e-12),
                    ("body_cj", 1e-9),
                    ("body_rs", 10e-3),
                    ("max_vds", 100.0),
                    ("max_current", 23.0),
                    ("junction_to_case", 1.1),
                    ("case_to_ambient", 61.0),
                    ("max_temperature", 175.0),
                ],
            ),
        ],
        build: pmos,
    },
];

fn package(b: &mut Builder) {
    let (jc, ca, t_max) = (b.p("junction_to_case"), b.p("case_to_ambient"), b.p("max_temperature"));
    // Chips settle in milliseconds; cases take seconds, more so on heat sinks.
    let tau_j = if jc < 5.0 { 0.02 } else { 0.005 };
    let tau_c = (600.0 / ca).clamp(4.0, 200.0);
    b.heat_path(jc, tau_j, ca, tau_c, t_max);
}

fn npn(b: &mut Builder) {
    bjt(b, 1.0);
}
fn pnp(b: &mut Builder) {
    bjt(b, -1.0);
}

fn bjt(b: &mut Builder, sign: f64) {
    let (c, bs, e) = (b.pin(0), b.pin(1), b.pin(2));
    let (rb, re, rc) = (b.p("rb"), b.p("re"), b.p("rc"));
    let (ci, bi, ei) = (b.behind(c, rc), b.behind(bs, rb), b.behind(e, re));
    let q = Bjt {
        is: b.p("is"),
        bf: b.p("bf"),
        nf: b.p("nf"),
        per_vaf: 1.0 / b.p("vaf"),
        per_ikf: 1.0 / b.p("ikf"),
        ise: b.p("ise"),
        ne: b.p("ne"),
        br: b.p("br"),
        nr: 1.0,
        per_var: 1.0 / b.p("var"),
        per_ikr: 1.0 / b.p("ikr"),
        isc: b.p("isc"),
        nc: b.p("nc"),
        be: Graded::new(b.p("cje"), b.p("vje"), b.p("mje")),
        bc: Graded::new(b.p("cjc"), b.p("vjc"), b.p("mjc")),
        tf: b.p("tf"),
        tr: b.p("tr"),
        eg: b.p("eg"),
        xti: b.p("xti"),
        xtb: b.p("xtb"),
    };
    let u = b.transistor(q, sign, ci, bi, ei);
    let corner = b.p("noise_corner");
    b.transistor_noise(u, ci, bi, ei, corner);
    let d = b.device_index();
    b.state("region", move |v| {
        let ic = (sign * v.terminal_current(d, 0)).abs();
        let (vbe, vbc) = (sign * v.v(bi, ei), sign * v.v(bi, ci));
        // On when it carries current; saturated once the collector junction
        // starts conducting too.
        if ic < 1e-7 {
            0.0
        } else if vbe < vbc {
            3.0
        } else if vbc > 0.7 * vbe {
            2.0
        } else {
            1.0
        }
    });
    let (vce, veb, ic) = (b.p("max_vce"), b.p("max_vbe_reverse"), b.p("max_current"));
    b.rating(Cause::OverVoltage, vce, move |v| sign * v.v(c, e));
    b.rating(Cause::ReverseVoltage, veb, move |v| sign * v.v(e, bs));
    b.surge_rating(Cause::OverCurrent, ic, 2.0, move |v| v.terminal_current(d, 0).abs());
    package(b);
    b.fails_short(0, 2, 0.5);
}

fn njfet(b: &mut Builder) {
    jfet(b, 1.0);
}
fn pjfet(b: &mut Builder) {
    jfet(b, -1.0);
}

fn channel_region(vov: f64, vds: f64) -> f64 {
    if vov <= 0.0 {
        0.0
    } else if vds < 0.0 {
        3.0
    } else if vds < vov {
        2.0
    } else {
        1.0
    }
}

fn jfet(b: &mut Builder, sign: f64) {
    let (d, g, s) = (b.pin(0), b.pin(1), b.pin(2));
    let (rd, rs) = (b.p("rd"), b.p("rs"));
    let (di, si) = (b.behind(d, rd), b.behind(s, rs));
    let vto = b.p("vto");
    let j = Jfet {
        vto,
        beta: b.p("beta"),
        lambda: b.p("lambda"),
        is: b.p("is"),
        gs: Graded::new(b.p("cgs"), b.p("pb"), 0.5),
        gd: Graded::new(b.p("cgd"), b.p("pb"), 0.5),
    };
    let (corner, noisy, index) = (b.p("noise_corner"), j.clone(), b.device_index());
    b.nonlinear(j, sign, [(g, si), (g, di)], [(di, si), (g, si), (g, di)], [true; 3]);
    b.noise(di, si, corner, move |v| {
        thermal(noisy.conductance(sign * v.v(g, si), sign * v.v(g, di)).1, v.s.tj[index])
    });
    b.state("region", move |v| channel_region(sign * v.v(g, si) - vto, sign * v.v(di, si)));
    let max = b.p("max_vds");
    b.rating(Cause::OverVoltage, max, move |v| (v.v(d, s)).abs());
    package(b);
    b.fails_short(0, 2, 5.0);
}

fn nmos(b: &mut Builder) {
    mosfet(b, 1.0);
}
fn pmos(b: &mut Builder) {
    mosfet(b, -1.0);
}

fn mosfet(b: &mut Builder, sign: f64) {
    let (d, g, s) = (b.pin(0), b.pin(1), b.pin(2));
    let (rd, rs, rg) = (b.p("rd"), b.p("rs"), b.p("rg"));
    let (di, gi, si) = (b.behind(d, rd), b.behind(g, rg), b.behind(s, rs));
    let vto = b.p("vto");
    let m = Mosfet {
        vto,
        kp: b.p("kp"),
        lambda: b.p("lambda"),
        ksub: b.p("ksub"),
        cgs: b.p("cgs"),
        cgd_max: b.p("cgd_max"),
        cgd_min: b.p("cgd_min"),
        cgd_a: 1.0,
        vto_tc: -4e-3,
    };
    let noisy = m.clone();
    b.nonlinear(
        m,
        sign,
        [(gi, si), (di, si)],
        [(di, si), (gi, si), (gi, di)],
        [true, false, false],
    );
    let (corner, index) = (b.p("noise_corner"), b.device_index());
    b.noise(di, si, corner, move |v| {
        thermal(noisy.noise_conductance(sign * v.v(gi, si), sign * v.v(di, si)), v.s.tj[index])
    });
    let body = Diode {
        is: b.p("body_is"),
        n: 1.0,
        bv: f64::INFINITY,
        ibv: 1e-6,
        nbv: 1.0,
        junction: Graded::new(b.p("body_cj"), 0.8, 0.45),
        tt: 100e-9,
        eg: 1.11,
        xti: 3.0,
    };
    let rb = b.p("body_rs");
    let bi: Nd = b.behind(s, rb);
    b.nonlinear(body, sign, [(bi, d)], [(bi, d)], [true]);
    b.state("region", move |v| channel_region(sign * v.v(gi, si) - vto, sign * v.v(di, si)));
    let (vds, vgs, id, index) =
        (b.p("max_vds"), b.p("max_vgs"), b.p("max_current"), b.device_index());
    b.rating(Cause::OverVoltage, vds, move |v| sign * v.v(d, s));
    b.rating(Cause::OverVoltage, vgs, move |v| v.v(g, s).abs());
    b.surge_rating(Cause::OverCurrent, id, 4.0, move |v| v.terminal_current(index, 0).abs());
    package(b);
    b.fails_short(0, 2, 0.1);
    b.fails_short(1, 2, 10.0);
}
