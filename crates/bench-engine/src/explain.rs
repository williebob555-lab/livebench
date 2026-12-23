//! Plain-language explanations of why a part failed.

use crate::circuit::Cause;
use crate::state::Failure;
use serde::Serialize;

/// What happened, why, and what to do about it.
#[derive(Clone, Debug, PartialEq, Serialize)]
pub struct Explanation {
    pub what: String,
    pub why: String,
    pub remedy: String,
}

/// Formats a value with an engineering prefix and three digits.
pub(crate) fn quantity(v: f64, unit: &str) -> String {
    if v == 0.0 || !v.is_finite() {
        return format!("{v} {unit}");
    }
    let e = (v.abs().log10() / 3.0 + 1e-9).floor().clamp(-5.0, 3.0) as i32;
    let prefix = ["f", "p", "n", "µ", "m", "", "k", "M", "G"][(e + 5) as usize];
    let x = v / 1000f64.powi(e);
    let digits = if x.abs() >= 99.95 {
        0
    } else if x.abs() >= 9.995 {
        1
    } else {
        2
    };
    format!("{x:.digits$} {prefix}{unit}")
}

impl Failure {
    fn why_beyond(&self, where_it_was: &str, unit: &str) -> String {
        let [value, rated, limit] = [self.value, self.rated, self.limit].map(|v| quantity(v, unit));
        if self.rated < self.limit {
            format!(
                "{value} {where_it_was}. It is rated for {rated}, and more than about {limit} \
                 destroys it at once."
            )
        } else {
            format!("{value} {where_it_was}, and it is made for {limit} at most.")
        }
    }

    pub fn explain(&self) -> Explanation {
        let d = &self.device;
        let heat = quantity(self.power.max(0.0), "W");
        match self.cause {
            Cause::Overheated => Explanation {
                what: format!("{d} burned out."),
                why: format!(
                    "It was turning {heat} into heat, faster than it could give it off. Inside, \
                     it reached {:.0} °C, and it survives {:.0} °C.",
                    self.value, self.limit
                ),
                remedy: "Lower the current through it or the voltage across it, or use a part \
                         rated for more power. Power transistors and regulators can also be \
                         given a heat sink."
                    .into(),
            },
            Cause::OverVoltage => Explanation {
                what: format!("{d} broke down."),
                why: format!(
                    "It had {} across it, and is made for {} at most. Its insulation gave way.",
                    quantity(self.value, "V"),
                    quantity(self.limit, "V")
                ),
                remedy: "Use a part with a higher voltage rating, or find out where the voltage \
                         comes from. Coils that are switched off make surprisingly high ones."
                    .into(),
            },
            Cause::ReverseVoltage => Explanation {
                what: format!("{d} was connected backwards."),
                why: self.why_beyond("was across it the wrong way round", "V"),
                remedy: "Check which terminal is positive and turn the part around.".into(),
            },
            Cause::OverCurrent => Explanation {
                what: format!("{d} carried too much current."),
                why: self.why_beyond("flowed through it", "A"),
                remedy: "Look for a short circuit or a load with too little resistance, or limit \
                         the current with a resistor."
                    .into(),
            },
            Cause::OverTravel => Explanation {
                what: format!("{d} was driven too far."),
                why: format!(
                    "Its cone moved {}, and it can travel {}. The coil hit the back of the \
                     magnet or tore loose.",
                    quantity(self.value, "m"),
                    quantity(self.limit, "m")
                ),
                remedy: "Turn the level down, keep deep bass away from small speakers, and make \
                         sure no steady voltage reaches it."
                    .into(),
            },
            Cause::OverDrive => Explanation {
                what: format!("{d} cracked."),
                why: format!(
                    "Its quartz swung with {} of power, and it is made for {}.",
                    quantity(self.value, "W"),
                    quantity(self.rated, "W")
                ),
                remedy: "Put a resistor between the output that drives it and the crystal. The \
                         slower the crystal, the larger the resistor."
                    .into(),
            },
            Cause::Blown => Explanation {
                what: format!("{d} blew, as it should."),
                why: format!(
                    "{} flowed through it, and it is rated for {}. Its wire melted before \
                     something more valuable did.",
                    quantity(self.value, "A"),
                    quantity(self.limit, "A")
                ),
                remedy: "Find out what drew that much current before putting in a new one.".into(),
            },
        }
    }
}

#[cfg(test)]
mod tests {
    use super::quantity;

    #[test]
    fn quantities_read_well() {
        for (v, want) in [
            (0.02, "20.0 mA"),
            (1.0, "1.00 A"),
            (-0.9996, "-1000 mA"),
            (1000.0, "1.00 kA"),
            (3.3e-6, "3.30 µA"),
            (0.0, "0 A"),
        ] {
            assert_eq!(quantity(v, "A"), want);
        }
    }
}
