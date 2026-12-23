//! Measures parts at the test conditions of their data sheets, and draws their curves.
//!
//! Reads `[{"model", "part", "params", "checks"}]` from standard input and prints one result for
//! each. `node scripts/measure-datasheets.mjs` runs it.

use bench_engine::{Config, EngineError, Netlist, Simulation, Start, model};
use serde::{Deserialize, Serialize};
use std::io::Read;

#[derive(Deserialize)]
struct Request {
    model: String,
    part: Option<String>,
    checks: Vec<Check>,
}

#[derive(Deserialize, Clone)]
#[serde(tag = "measure", rename_all = "kebab-case")]
enum Check {
    Forward { current: f64 },
    Zener { current: f64 },
    Leakage { voltage: f64 },
    Gain { vce: f64, ic: f64 },
    Vbe { vce: f64, ic: f64 },
    VceSat { ic: f64, ib: f64 },
    VbeSat { ic: f64, ib: f64 },
    Threshold { id: f64 },
    OnResistance { vgs: f64, id: f64 },
    Regulated { vin: f64, load: f64 },
    Param { param: String, factor: Option<f64> },
}

#[derive(Serialize)]
struct Answer {
    /// In the order of the checks.
    measured: Vec<f64>,
    curves: Vec<Curve>,
}

#[derive(Serialize)]
struct Curve {
    id: &'static str,
    lines: Vec<Line>,
}

#[derive(Serialize)]
struct Line {
    /// The value that is held along this line, if there are several.
    held: Option<f64>,
    points: Vec<(f64, f64)>,
}

type Result<T> = std::result::Result<T, EngineError>;

struct Bench {
    model: String,
    part: Option<String>,
}

impl Bench {
    /// Data sheets measure with short pulses, so that the part stays at 25 °C.
    fn run(&self, nets: &[u32], rest: Netlist) -> Result<Simulation> {
        let config = Config {
            start: Start::Settled,
            fragile: false,
            noise: false,
            heating: false,
            ..Config::default()
        };
        let circuit = rest.with("GND", "ground", &[0], &[]);
        let circuit = match &self.part {
            Some(part) => circuit.with_part("X", &self.model, part, nets, &[]),
            None => circuit.with("X", &self.model, nets, &[]),
        };
        Simulation::new(&circuit, config)
    }

    fn param(&self, name: &str) -> f64 {
        let spec = model(&self.model).expect("a known model");
        let preset = self.part.as_deref().and_then(|part| spec.preset(part));
        preset
            .and_then(|p| p.params.iter().find(|(k, _)| *k == name).map(|(_, v)| *v))
            .or_else(|| spec.params.iter().find(|p| p.name == name).map(|p| p.default))
            .unwrap_or_else(|| panic!("{} has no {name}", self.model))
    }

    /// 1 for the types where current flows in at the collector or drain, -1 for the others.
    fn sign(&self) -> f64 {
        if matches!(self.model.as_str(), "pnp" | "pmos") { -1.0 } else { 1.0 }
    }

    /// Voltage from the first to the second terminal at this current.
    fn drop(&self, current: f64) -> Result<f64> {
        let source = Netlist::new().with("I", "current_source", &[0, 1], &[("current", current)]);
        self.run(&[1, 0], source)?.voltage(1)
    }

    fn driven(&self, vce: f64, ib: f64) -> Result<(f64, f64)> {
        let s = self.sign();
        let sources = Netlist::new()
            .with("V", "voltage_source", &[1, 0], &[("voltage", s * vce)])
            .with("I", "current_source", &[0, 2], &[("current", s * ib)]);
        let sim = self.run(&[1, 2, 0], sources)?;
        Ok((s * sim.current("X", 0)?, s * sim.voltage(2)?))
    }

    /// Base current and base voltage at a collector current.
    fn operate(&self, vce: f64, ic: f64) -> Result<(f64, f64)> {
        let (mut low, mut high) = (ic * 1e-5, ic);
        for _ in 0..50 {
            let ib = f64::sqrt(low * high);
            if self.driven(vce, ib)?.0 < ic { low = ib } else { high = ib }
        }
        Ok((high, self.driven(vce, high)?.1))
    }

    fn saturated(&self, ic: f64, ib: f64) -> Result<(f64, f64)> {
        let s = self.sign();
        let sources = Netlist::new()
            .with("C", "current_source", &[0, 1], &[("current", s * ic)])
            .with("B", "current_source", &[0, 2], &[("current", s * ib)]);
        let sim = self.run(&[1, 2, 0], sources)?;
        Ok((s * sim.voltage(1)?, s * sim.voltage(2)?))
    }

    fn drain(&self, vds: f64, vgs: f64) -> Result<f64> {
        let s = self.sign();
        let sources = Netlist::new()
            .with("D", "voltage_source", &[1, 0], &[("voltage", s * vds), ("resistance", 1e-6)])
            .with("G", "voltage_source", &[2, 0], &[("voltage", s * vgs)]);
        Ok(s * self.run(&[1, 2, 0], sources)?.current("X", 0)?)
    }

    fn output(&self, vin: f64, load: f64) -> Result<f64> {
        let volts = self.param("voltage");
        let s = if self.model == "regulator_negative" { -1.0 } else { 1.0 };
        let around = Netlist::new()
            .with("V", "voltage_source", &[1, 0], &[("voltage", s * vin)])
            .with("R", "resistor", &[2, 0], &[("resistance", volts / load), ("power_rating", 1e5)]);
        Ok(s * self.run(&[1, 0, 2], around)?.voltage(2)?)
    }

    fn check(&self, check: &Check) -> Result<f64> {
        Ok(match *check {
            Check::Forward { current } => self.drop(current)?,
            Check::Zener { current } => -self.drop(-current)?,
            Check::Leakage { voltage } => {
                let source =
                    Netlist::new().with("V", "voltage_source", &[0, 1], &[("voltage", voltage)]);
                self.run(&[1, 0], source)?.current("X", 0)?.abs()
            }
            Check::Gain { vce, ic } => ic / self.operate(vce, ic)?.0,
            Check::Vbe { vce, ic } => self.operate(vce, ic)?.1,
            Check::VceSat { ic, ib } => self.saturated(ic, ib)?.0,
            Check::VbeSat { ic, ib } => self.saturated(ic, ib)?.1,
            Check::Threshold { id } => {
                let (mut low, mut high) = (0.0, 20.0);
                for _ in 0..40 {
                    let v = (low + high) / 2.0;
                    // Gate and drain joined, as in the data sheets.
                    if self.drain(v, v)? < id { low = v } else { high = v }
                }
                high
            }
            Check::OnResistance { vgs, id } => {
                let (mut low, mut high) = (0.0, 20.0);
                for _ in 0..40 {
                    let v = (low + high) / 2.0;
                    if self.drain(v, vgs)? < id { low = v } else { high = v }
                }
                high / id
            }
            Check::Regulated { vin, load } => self.output(vin, load)?,
            Check::Param { ref param, factor } => self.param(param) * factor.unwrap_or(1.0),
        })
    }

    fn curves(&self) -> Result<Vec<Curve>> {
        let one = |id, points| Curve { id, lines: vec![Line { held: None, points }] };
        Ok(match self.model.as_str() {
            "diode" | "led" => {
                let rated =
                    self.param(if self.model == "led" { "rated_current" } else { "max_current" });
                let mut points = Vec::new();
                for i in steps(1e-6, rated, 40) {
                    points.push((self.drop(i)?, i));
                }
                vec![one("forward", points)]
            }
            "zener" => {
                let rated = 0.5 / self.param("voltage");
                let mut points = Vec::new();
                for i in steps(1e-4, rated, 40) {
                    // The engine finds no solution for some small currents through the low voltages.
                    if let Ok(volts) = self.drop(-i) {
                        points.push((-volts, i));
                    }
                }
                vec![one("zener", points)]
            }
            "npn" | "pnp" => {
                let rated = self.param("max_current");
                let mut gain = Vec::new();
                for ic in steps(rated * 5e-4, rated, 32) {
                    gain.push((ic, ic / self.operate(5.0, ic)?.0));
                }
                // Five even base currents, the largest for about half the rated current.
                let most = round(self.operate(5.0, rated / 2.0)?.0 / 5.0) * 5.0;
                let mut lines = Vec::new();
                for step in 1..=5 {
                    let ib = most * f64::from(step) / 5.0;
                    let mut points = vec![(0.0, 0.0)];
                    for i in 1..=40 {
                        // Closer together at the left, where the curves bend.
                        let vce = 10.0 * (f64::from(i) / 40.0).powi(2);
                        points.push((vce, self.driven(vce, ib)?.0.max(0.0)));
                    }
                    lines.push(Line { held: Some(digits(ib)), points });
                }
                vec![Curve { id: "output", lines }, one("gain", gain)]
            }
            "nmos" | "pmos" => {
                let rated = self.param("max_current");
                let threshold = self.check(&Check::Threshold { id: 250e-6 })?;
                let mut transfer = Vec::new();
                for i in 0..=48 {
                    let vgs = (threshold + 4.0) * f64::from(i) / 48.0;
                    transfer.push((vgs, self.drain(10.0, vgs)?.max(0.0)));
                }
                transfer.retain(|p| p.1 <= rated * 1.5);
                let mut lines = Vec::new();
                for vgs in [4.5, 5.0, 6.0, 10.0] {
                    let mut points = vec![(0.0, 0.0)];
                    for i in 1..=40 {
                        let vds = 5.0 * (f64::from(i) / 40.0).powi(2);
                        points.push((vds, self.drain(vds, vgs)?.max(0.0)));
                    }
                    points.retain(|p| p.1 <= rated * 1.5);
                    lines.push(Line { held: Some(vgs), points });
                }
                vec![Curve { id: "drain", lines }, one("transfer", transfer)]
            }
            "regulator" | "regulator_negative" => {
                let volts = self.param("voltage");
                let mut points = Vec::new();
                for i in 0..=60 {
                    let vin = (volts + 8.0) * f64::from(i) / 60.0;
                    points.push((vin, self.output(vin, 0.1)?.max(0.0)));
                }
                vec![one("dropout", points)]
            }
            _ => Vec::new(),
        })
    }
}

/// Evenly spaced on a logarithmic scale.
fn steps(from: f64, to: f64, count: u32) -> impl Iterator<Item = f64> {
    (0..=count).map(move |i| from * (to / from).powf(f64::from(i) / f64::from(count)))
}

/// To the nearest of 1, 2 or 5 times a power of ten.
fn round(value: f64) -> f64 {
    let ten = 10f64.powf(value.log10().floor());
    let near = |m: &f64| (value / (m * ten)).ln().abs();
    let m = [1.0, 2.0, 5.0, 10.0].into_iter().min_by(|a, b| near(a).total_cmp(&near(b)));
    m.unwrap_or(1.0) * ten
}

/// Four digits, so that tiny differences between machines do not show.
fn digits(value: f64) -> f64 {
    format!("{value:.3e}").parse().unwrap_or(value)
}

fn main() {
    let mut text = String::new();
    std::io::stdin().read_to_string(&mut text).expect("standard input");
    let requests: Vec<Request> = serde_json::from_str(&text).expect("a list of parts");
    let answers: Vec<Answer> = requests
        .into_iter()
        .map(|Request { model, part, checks }| {
            let name = part.clone().unwrap_or_else(|| model.clone());
            let bench = Bench { model, part };
            let fail = |e: EngineError| -> ! { panic!("{name}: {e}") };
            let measured = checks
                .iter()
                .map(|check| digits(bench.check(check).unwrap_or_else(|e| fail(e))))
                .collect();
            let mut curves = bench.curves().unwrap_or_else(|e| fail(e));
            for line in curves.iter_mut().flat_map(|c| &mut c.lines) {
                for point in &mut line.points {
                    *point = (digits(point.0), digits(point.1));
                }
            }
            Answer { measured, curves }
        })
        .collect();
    println!("{}", serde_json::to_string(&answers).expect("answers serialise"));
}
