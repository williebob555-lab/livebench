//! Puts a circuit through a set of test runs and measures the results.
//!
//! Every run builds a simulation of its own, so the circuit on the live bench,
//! with its history, is never touched. The messages are described in
//! `packages/protocol/src/trial.ts`.

mod measure;

use bench_engine::{
    Config, EngineError, Failure, Net, Netlist, Signal, Simulation, Start, Value, Wear,
};
use measure::Waveform;
use serde::{Deserialize, Serialize};
use std::collections::BTreeMap;

#[derive(Clone, Debug, Deserialize)]
pub struct Trial {
    pub netlist: Netlist,
    pub runs: Vec<Run>,
}

/// One test: set the knobs, switch on, wait, then measure for a while.
#[derive(Clone, Debug, Deserialize)]
pub struct Run {
    pub id: String,
    #[serde(default)]
    pub set: Vec<Setting>,
    #[serde(default)]
    pub begin: Begin,
    /// Seconds to wait before measuring. Parts can already fail in this time.
    pub settle: f64,
    /// Seconds to measure for.
    pub window: f64,
    /// What somebody does at the bench meanwhile, such as pressing a button.
    #[serde(default)]
    pub actions: Vec<Action>,
    pub measures: Vec<Measure>,
}

#[derive(Clone, Debug, Deserialize)]
pub struct Action {
    /// Seconds after the power comes on.
    pub at: f64,
    #[serde(flatten)]
    pub setting: Setting,
}

#[derive(Clone, Copy, Debug, Default, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Begin {
    /// Everything discharged at the moment the power comes on.
    #[default]
    PowerOn,
    /// As if it had been on for a long time.
    Settled,
}

#[derive(Clone, Debug, Deserialize)]
pub struct Setting {
    pub device: String,
    pub param: String,
    pub value: Value,
}

#[derive(Clone, Debug, Deserialize)]
pub struct Measure {
    pub id: String,
    #[serde(flatten)]
    pub quantity: Quantity,
}

#[derive(Clone, Debug, Deserialize)]
#[serde(tag = "quantity", rename_all = "snake_case")]
pub enum Quantity {
    Mean {
        signal: Signal,
    },
    Min {
        signal: Signal,
    },
    Max {
        signal: Signal,
    },
    /// Difference between the highest and the lowest value.
    PeakToPeak {
        signal: Signal,
    },
    /// RMS of what varies, without the steady part.
    AcRms {
        signal: Signal,
    },
    /// Amplitude of `output` over amplitude of `input` at one frequency.
    Gain {
        input: Signal,
        output: Signal,
        frequency: f64,
    },
    /// Harmonics 2 to 10 together, relative to the fundamental.
    Distortion {
        signal: Signal,
        frequency: f64,
    },
    /// Seconds from the start of the window until the signal first reaches a level.
    TimeToReach {
        signal: Signal,
        level: f64,
    },
    /// How often per second the signal rises through a level, whatever its shape.
    Frequency {
        signal: Signal,
        level: f64,
    },
    /// Gain for small signals from a source device to a pair of nets.
    Response {
        source: String,
        plus: Net,
        minus: Net,
        frequency: f64,
    },
}

#[derive(Clone, Debug, Serialize)]
pub struct Report {
    pub runs: Vec<RunReport>,
}

#[derive(Clone, Debug, Serialize)]
pub struct RunReport {
    pub id: String,
    /// `null` where the quantity does not exist, such as distortion of silence.
    pub values: BTreeMap<String, Option<f64>>,
    /// Parts destroyed in this run, first one first.
    pub failures: Vec<Failure>,
    /// Parts that lasted for the test, but would not if the circuit stayed on.
    pub worn: Vec<Failure>,
    /// Why the run could not be finished.
    pub error: Option<RunError>,
}

#[derive(Clone, Debug, Serialize)]
pub struct RunError {
    #[serde(flatten)]
    pub cause: EngineError,
    pub message: String,
}

impl Trial {
    pub fn run(&self) -> Report {
        Report { runs: self.runs.iter().map(|run| run.report(&self.netlist)).collect() }
    }
}

/// The most solver steps one run may take, so that no circuit can hang a check.
const MAX_STEPS: u64 = 20_000_000;
/// How long, in seconds, a circuit has to last after the test.
const HORIZON: f64 = 60.0;
/// Steps in one period of the highest measured frequency.
const STEPS_PER_PERIOD: f64 = 200.0;

impl Run {
    fn report(&self, netlist: &Netlist) -> RunReport {
        let mut report = RunReport {
            id: self.id.clone(),
            values: BTreeMap::new(),
            failures: Vec::new(),
            worn: Vec::new(),
            error: None,
        };
        if let Err(cause) = self.carry_out(netlist, &mut report) {
            report.error = Some(RunError { message: cause.to_string(), cause });
        }
        report
    }

    fn carry_out(&self, netlist: &Netlist, report: &mut RunReport) -> Result<(), EngineError> {
        let mut netlist = netlist.clone();
        for setting in &self.set {
            let device = netlist
                .devices
                .iter_mut()
                .find(|device| device.id == setting.device)
                .ok_or_else(|| EngineError::UnknownDevice { device: setting.device.clone() })?;
            device.params.insert(setting.param.clone(), setting.value);
        }

        let mut sim = Simulation::new(
            &netlist,
            Config {
                max_step: self.max_step(),
                start: match self.begin {
                    Begin::PowerOn => Start::PowerOn,
                    Begin::Settled => Start::Settled,
                },
                ..Config::default()
            },
        )?;
        let outcome = self.measure(&mut sim, &mut report.values);
        report.failures = sim.failures().to_vec();
        let since = outcome?;
        if report.failures.is_empty() {
            sim.endure(&since, HORIZON, MAX_STEPS)?;
            report.worn = sim.failures().to_vec();
        }
        Ok(())
    }

    fn max_step(&self) -> f64 {
        let fastest =
            self.measures.iter().filter_map(|m| m.quantity.frequency()).fold(0.0, f64::max);
        let by_window = (self.settle + self.window) / 1000.0;
        let by_frequency = if fastest > 0.0 { 1.0 / (fastest * STEPS_PER_PERIOD) } else { 20e-6 };
        by_window.min(by_frequency).clamp(1e-9, 20e-6)
    }

    fn measure(
        &self,
        sim: &mut Simulation,
        values: &mut BTreeMap<String, Option<f64>>,
    ) -> Result<Wear, EngineError> {
        let mut actions: Vec<&Action> = self.actions.iter().collect();
        actions.sort_by(|a, b| a.at.total_cmp(&b.at));
        let mut waiting = actions.into_iter().peekable();
        let mut go_to = |sim: &mut Simulation, time: f64| -> Result<(), EngineError> {
            while let Some(Action { at, setting }) = waiting.next_if(|action| action.at < time) {
                sim.advance_until(*at, MAX_STEPS)?;
                sim.set_param(&setting.device, &setting.param, setting.value.number())?;
            }
            sim.advance_until(time, MAX_STEPS).map(drop)
        };

        go_to(sim, self.settle)?;
        let since = sim.wear();
        let recorded = self
            .measures
            .iter()
            .map(|m| m.quantity.signals().into_iter().map(|s| sim.record_signal(s)).collect())
            .collect::<Result<Vec<Vec<_>>, _>>()?;
        let (from, to) = (self.settle, self.settle + self.window);
        // One step more, so that the end of the window lies between two samples.
        let end = to + sim.max_step();
        go_to(sim, end)?;

        for (measure, ids) in self.measures.iter().zip(recorded) {
            let waves = ids
                .into_iter()
                .map(|id| Waveform::read(sim, id, from, to))
                .collect::<Result<Vec<_>, _>>()?;
            let value = match (&measure.quantity, waves.as_slice()) {
                (Quantity::Mean { .. }, [w]) => w.mean(),
                (Quantity::Min { .. }, [w]) => w.min(),
                (Quantity::Max { .. }, [w]) => w.max(),
                (Quantity::PeakToPeak { .. }, [w]) => w.max() - w.min(),
                (Quantity::AcRms { .. }, [w]) => w.ac_rms(),
                (Quantity::Gain { frequency, .. }, [input, output]) => {
                    output.amplitude(*frequency) / input.amplitude(*frequency)
                }
                (Quantity::Distortion { frequency, .. }, [w]) => w.distortion(*frequency),
                (Quantity::TimeToReach { level, .. }, [w]) => w.time_to_reach(*level),
                (Quantity::Frequency { level, .. }, [w]) => w.frequency(*level),
                (Quantity::Response { source, plus, minus, frequency }, _) => {
                    sim.frequency_response(source, (*plus, *minus), &[*frequency])?[0].gain
                }
                _ => f64::NAN,
            };
            values.insert(measure.id.clone(), value.is_finite().then_some(value));
        }
        Ok(since)
    }
}

impl Quantity {
    fn signals(&self) -> Vec<Signal> {
        match self {
            Quantity::Mean { signal }
            | Quantity::Min { signal }
            | Quantity::Max { signal }
            | Quantity::PeakToPeak { signal }
            | Quantity::AcRms { signal }
            | Quantity::Distortion { signal, .. }
            | Quantity::TimeToReach { signal, .. }
            | Quantity::Frequency { signal, .. } => vec![signal.clone()],
            Quantity::Gain { input, output, .. } => vec![input.clone(), output.clone()],
            Quantity::Response { .. } => vec![],
        }
    }

    fn frequency(&self) -> Option<f64> {
        match self {
            Quantity::Gain { frequency, .. } | Quantity::Distortion { frequency, .. } => {
                Some(*frequency)
            }
            _ => None,
        }
    }
}
