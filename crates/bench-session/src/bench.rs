//! The open circuit: loading, editing and reporting on it.

use crate::probes::Probes;
use crate::readings::{Averages, View};
use crate::sound::{Sound, SoundLink};
use crate::transport::Transport;
use bench_audio::AudioSystem;
use bench_engine::{
    Condition, Config, Device, EngineError, Explanation, Failure, Netlist, Simulation, Spread,
    Value, Warning,
};
use serde::{Deserialize, Serialize};
use std::collections::BTreeMap;
use std::sync::Arc;

/// Rate at which the simulation exchanges samples with sound devices and files.
pub(crate) const SAMPLE_RATE: f64 = 48_000.0;
const OVERSAMPLING: u32 = 4;
/// The time step at normal speed.
pub(crate) const LIVE_STEP: f64 = 1.0 / (SAMPLE_RATE * OVERSAMPLING as f64);

/// The circuit as the app describes it.
#[derive(Clone, Debug, Default, Deserialize)]
pub struct Circuit {
    pub devices: Vec<CircuitDevice>,
}

#[derive(Clone, Debug, Deserialize)]
pub struct CircuitDevice {
    #[serde(flatten)]
    pub device: Device,
    /// For audio inputs, outputs, microphones and speakers: what they are joined to.
    #[serde(default)]
    pub sound: Option<Sound>,
}

/// Why the simulation stopped.
#[derive(Clone, Debug, PartialEq, Serialize)]
pub struct Problem {
    pub time: f64,
    pub error: EngineError,
}

/// A part that has failed.
#[derive(Clone, Debug, Serialize)]
pub struct Broken {
    #[serde(flatten)]
    pub failure: Failure,
    pub explanation: Explanation,
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Status {
    pub problem: Option<Problem>,
    /// Parts that have failed by the moment shown, oldest first.
    pub failures: Vec<Broken>,
    pub warnings: Vec<Warning>,
    /// Sound outputs beyond the number that can play at once.
    pub silent_outputs: Vec<String>,
    pub recordings: Vec<Recording>,
}

/// A recording that plays into the circuit.
#[derive(Clone, Debug, Serialize)]
pub struct Recording {
    pub device: String,
    /// Simulated time at which it begins.
    pub began: f64,
}

/// The circuit being simulated and everything that watches it.
pub(crate) struct Running {
    pub sim: Simulation,
    /// The newest circuit, with every parameter as last set.
    pub netlist: Netlist,
    /// When the newest change was made. Before it, the simulation shows an older circuit.
    pub changed_at: f64,
    /// Time went backwards since the newest change.
    pub rewound: bool,
    pub view: View,
    pub averages: Averages,
}

/// A running circuit with its time controls, sound, taps and scopes.
pub struct Bench {
    pub(crate) running: Option<Running>,
    pub(crate) transport: Transport,
    pub(crate) probes: Probes,
    pub(crate) sound: SoundLink,
    /// Which draw of parts with real tolerances the circuit is built from, or none for exact parts.
    spread: Option<u64>,
    pub(crate) problem: Option<Problem>,
    /// Counts changes of [`Status`].
    pub(crate) status_revision: u16,
    /// Number of failures, engine generation and restarted recordings when the status was last compared.
    seen: (usize, u64, u32),
    pub(crate) sequence: u32,
}

impl Bench {
    /// What the parts are like at the shown time, to test them in a simulation of their own.
    pub fn condition(&self) -> Condition {
        match &self.running {
            Some(running) => running.sim.condition(),
            None => Condition::intact(self.spread),
        }
    }

    pub fn new(audio: Arc<AudioSystem>) -> Self {
        Self {
            running: None,
            transport: Transport::default(),
            probes: Probes::default(),
            sound: SoundLink::new(audio),
            spread: None,
            problem: None,
            status_revision: 0,
            seen: (0, 0, 0),
            sequence: 0,
        }
    }

    /// Replaces the circuit. With `keep_state`, time goes on and devices that exist before and
    /// after keep their charge, temperature and damage. After an error the old circuit remains.
    ///
    /// Returns the names of the readings of every device, in the order that frames hold them.
    pub fn load(
        &mut self,
        circuit: Circuit,
        keep_state: bool,
    ) -> Result<Vec<Vec<String>>, EngineError> {
        let mut sounds = Vec::new();
        let mut netlist = Netlist::new();
        for CircuitDevice { device, sound } in circuit.devices {
            sounds.push((device.id.clone(), device.model.clone(), sound));
            netlist.devices.push(device);
        }
        if self.running.is_some() && keep_state {
            self.replace(netlist)?;
        } else {
            let mut sim = Simulation::new(&netlist, Config::live(SAMPLE_RATE, OVERSAMPLING))?;
            if self.spread.is_some() {
                sim.set_spread(self.spread)?;
            }
            self.halt();
            self.sound.disconnect();
            self.probes.forget_signals();
            let view = View::new(&netlist, &sim);
            self.running = Some(Running {
                sim,
                netlist,
                changed_at: 0.0,
                rewound: false,
                view,
                averages: Averages::default(),
            });
        }
        let running = self.running.as_mut().expect("just loaded");
        self.probes.connect(running);
        self.sound.connect(&mut running.sim, &sounds);
        let names = running.view.names();
        self.clear_problem();
        self.status_revision = self.status_revision.wrapping_add(1);
        Ok(names)
    }

    pub fn unload(&mut self) {
        self.halt();
        self.running = None;
        self.sound.disconnect();
        self.probes.forget_signals();
        self.clear_problem();
    }

    /// Turns a knob, flips a switch or changes a part's value.
    pub fn set_param(
        &mut self,
        device: &str,
        param: &str,
        value: Value,
    ) -> Result<(), EngineError> {
        let Some(running) = &mut self.running else {
            return Err(EngineError::UnknownDevice { device: device.into() });
        };
        if running.shows_newest() {
            let head = running.sim.history().1;
            running.sim.set_param(device, param, value.number())?;
            running.remember(device, param, value);
            self.changed(head);
        } else {
            // The moment shown has an older circuit. What is on the bench now takes over from here.
            let mut netlist = running.netlist.clone();
            if let Some(d) = netlist.devices.iter_mut().find(|d| d.id == device) {
                d.params.insert(param.into(), value);
            }
            self.replace(netlist)?;
            self.probes.connect(self.running.as_mut().expect("it was running"));
        }
        self.clear_problem();
        Ok(())
    }

    /// Puts in a fresh part for a broken one.
    pub fn repair(&mut self, device: &str) -> Result<(), EngineError> {
        let Some(running) = &mut self.running else {
            return Err(EngineError::UnknownDevice { device: device.into() });
        };
        if !running.shows_newest() {
            let netlist = running.netlist.clone();
            self.replace(netlist)?;
        }
        let running = self.running.as_mut().expect("it was running");
        let head = running.sim.history().1;
        running.sim.repair(device)?;
        self.changed(head);
        self.clear_problem();
        Ok(())
    }

    /// Builds this and every later circuit from parts that stray from their printed values, as real
    /// ones do, or from exact ones. Every number is another draw from the drawer.
    pub fn set_spread(&mut self, spread: Option<u64>) -> Result<(), EngineError> {
        let before = std::mem::replace(&mut self.spread, spread);
        let Some(running) = &mut self.running else { return Ok(()) };
        if before == spread {
            return Ok(());
        }
        if running.shows_newest() {
            let head = running.sim.history().1;
            running.sim.set_spread(spread)?;
            self.changed(head);
        } else {
            let netlist = running.netlist.clone();
            self.replace(netlist)?;
            self.probes.connect(self.running.as_mut().expect("it was running"));
        }
        self.clear_problem();
        Ok(())
    }

    /// What the parameters of a part that stray from their printed values really are. Empty while
    /// all parts are exact, and for a part that is not in the circuit at this time.
    pub fn real_params(&self, device: &str) -> BTreeMap<&'static str, f64> {
        let Some(sim) = self.running.as_ref().map(|r| &r.sim) else { return BTreeMap::new() };
        let model = sim.netlist().device(device).and_then(|d| bench_engine::model(&d.model));
        let (Some(model), Some(_)) = (model, sim.spread()) else { return BTreeMap::new() };
        let varying = model.params.iter().filter(|p| p.spread != Spread::None);
        varying.filter_map(|p| Some((p.name, sim.actual(device, p.name).ok()?))).collect()
    }

    pub fn status(&self) -> Status {
        let sim = self.running.as_ref().map(|r| &r.sim);
        Status {
            problem: self.problem.clone(),
            failures: sim.map_or(&[][..], |s| s.failures()).iter().map(Broken::new).collect(),
            warnings: sim.map_or(vec![], |s| s.warnings().to_vec()),
            silent_outputs: self.sound.silent_outputs().to_vec(),
            recordings: self.sound.recordings().collect(),
        }
    }

    /// Before time runs on from the past: if the circuit there is another than the one on the
    /// bench, the one on the bench takes over and what came later is discarded.
    pub(crate) fn take_over(&mut self) -> Result<(), EngineError> {
        let Some(running) = &self.running else { return Ok(()) };
        if running.shows_newest() || running.sim.has_circuit(&running.netlist) {
            return Ok(());
        }
        let netlist = running.netlist.clone();
        self.replace(netlist)?;
        self.probes.connect(self.running.as_mut().expect("it was running"));
        Ok(())
    }

    fn replace(&mut self, netlist: Netlist) -> Result<(), EngineError> {
        let running = self.running.as_mut().expect("callers check that a circuit is running");
        if running.netlist == netlist && running.shows_newest() {
            return Ok(());
        }
        let head = running.sim.history().1;
        running.sim.set_netlist(&netlist)?;
        // The moment shown can be from before the parts were last exchanged.
        if running.sim.spread() != self.spread {
            running.sim.set_spread(self.spread)?;
        }
        self.probes.nets_changed(&running.netlist, &netlist, running.sim.time());
        running.netlist = netlist;
        let view = View::new(&running.netlist, &running.sim);
        running.averages.follow(&running.view, &view);
        running.view = view;
        self.changed(head);
        Ok(())
    }

    /// Call after every change, with the end of history before it.
    fn changed(&mut self, old_head: f64) {
        let running = self.running.as_mut().expect("callers check that a circuit is running");
        let now = running.sim.time();
        running.changed_at = now;
        running.rewound = false;
        if now < old_head {
            self.probes.discard_after(now);
        }
        self.transport.jumped(now);
    }

    pub(crate) fn clear_problem(&mut self) {
        if self.problem.take().is_some() {
            self.status_revision = self.status_revision.wrapping_add(1);
        }
    }

    /// Stops time because the circuit has no solution here.
    pub(crate) fn fail(&mut self, error: EngineError) {
        let time = self.running.as_ref().map_or(0.0, |r| r.sim.time());
        self.halt();
        self.problem = Some(Problem { time, error });
        self.status_revision = self.status_revision.wrapping_add(1);
    }

    /// Notices failures and rewinding past them.
    pub(crate) fn watch_status(&mut self) {
        let Some(running) = &self.running else { return };
        let sim = &running.sim;
        let seen = (sim.failures().len(), sim.generation(), self.sound.restarts());
        if seen != self.seen {
            self.seen = seen;
            self.status_revision = self.status_revision.wrapping_add(1);
        }
    }
}

impl Broken {
    fn new(failure: &Failure) -> Self {
        Self { failure: failure.clone(), explanation: failure.explain() }
    }
}

impl Running {
    /// Whether the simulation, at the moment it shows, has the newest circuit.
    fn shows_newest(&self) -> bool {
        !self.rewound || self.sim.time() > self.changed_at
    }

    fn remember(&mut self, device: &str, param: &str, value: Value) {
        if let Some(d) = self.netlist.devices.iter_mut().find(|d| d.id == device) {
            d.params.insert(param.into(), value);
        }
    }
}
