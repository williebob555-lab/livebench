//! A running circuit with a timeline that can be moved in both directions.

use crate::circuit::{Cause, Circuit, Failed, Layout, Thermal, check_param};
use crate::error::{EngineError, Warning};
use crate::history::{Pin, Recorder, Signal, SignalId};
use crate::netlist::{Net, Netlist, Value};
use crate::solver::{self, StepEvents, Tolerances, Trouble, Workspace};
use crate::spec::{COMMON_STATES, Change};
use crate::state::{Failure, State};
use crate::wave::InputPort;
use std::collections::{HashMap, VecDeque};
use std::sync::Arc;

/// How a simulation begins.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Start {
    /// Everything discharged at the moment the power comes on.
    PowerOn,
    /// Already settled, as if it had been on for a long time.
    Settled,
}

#[derive(Clone, Copy, Debug)]
pub struct Config {
    /// Spacing of the time grid, and the longest step, in seconds. Steps shrink
    /// below it on their own where the circuit needs it.
    pub max_step: f64,
    pub tolerances: Tolerances,
    pub start: Start,
    /// Whether exceeding ratings destroys parts.
    pub fragile: bool,
    /// Room temperature in °C.
    pub ambient: f64,
    /// Whether parts warm up, which shifts their behaviour and can destroy them.
    pub heating: bool,
    /// Whether parts hiss, as real ones do.
    pub noise: bool,
    /// Whether parts stray from their stated values, as real ones do. The number
    /// picks which parts come out of the drawer.
    pub spread: Option<u64>,
    /// Sample rate of audio inputs.
    pub input_rate: f64,
    /// Memory for recorded signals. The oldest history goes first.
    pub history_bytes: usize,
}

impl Default for Config {
    fn default() -> Self {
        Self {
            max_step: 5e-6,
            tolerances: Tolerances::PRECISE,
            start: Start::PowerOn,
            fragile: true,
            ambient: 25.0,
            heating: true,
            noise: true,
            spread: None,
            input_rate: 48_000.0,
            history_bytes: 512 << 20,
        }
    }
}

impl Config {
    /// Settings for live sound at `rate`, solved `oversampling` times per sample.
    pub fn live(rate: f64, oversampling: u32) -> Self {
        Self {
            max_step: 1.0 / (rate * f64::from(oversampling)),
            tolerances: Tolerances::LIVE,
            input_rate: rate,
            ..Self::default()
        }
    }
}

/// A recorded change by the user.
#[derive(Clone)]
enum Edit {
    Param {
        slot: usize,
        value: f64,
        glide: bool,
    },
    Circuit(Arc<Circuit>),
    MaxStep(f64),
    Tolerances(Tolerances),
    Fragile(bool),
    Noise(bool),
    /// Skips the time in which parts warm up and wear out.
    Aged(Arc<Aged>),
}

/// Per device: temperatures of junction and body, and damage.
struct Aged {
    tj: Vec<f64>,
    tc: Vec<f64>,
    damage: Vec<f64>,
}

#[derive(Clone)]
struct Entry {
    /// Applied when the simulation stands at this step, before moving on.
    step: u64,
    change: Edit,
}

/// How much heat every part has produced and what it has suffered, at one time.
#[derive(Clone)]
pub struct Wear {
    time: f64,
    work: Vec<f64>,
    damage: Vec<f64>,
}

/// What happened while time passed.
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub struct Progress {
    pub steps: u64,
    pub events: StepEvents,
}

/// States kept for stepping back without recomputing.
const BLOCK: u64 = 256;
/// Snapshots thin out with age: their spacing is at most age / this.
const DENSITY: u64 = 256;

pub struct Simulation {
    config: Config,
    ws: Workspace,
    /// The accepted step at or just after the playhead, and the one before.
    now: State,
    before: State,
    playhead: f64,
    head_step: u64,
    head_time: f64,
    snapshots: VecDeque<State>,
    next_thinning: usize,
    /// Snapshots at even spacing inside the stretch being rewound.
    waypoints: Vec<State>,
    /// Consecutive states around the point being rewound.
    block: Vec<State>,
    log: Vec<Entry>,
    ports: Vec<(String, InputPort)>,
    signals: Vec<Option<Signal>>,
    recorder: Recorder,
    generation: u64,
}

/// Makes `Simulation::now` and friends reproducible: one step including the
/// changes recorded for the point it starts from.
fn tick(
    ws: &mut Workspace,
    s: &mut State,
    log: &[Entry],
    ports: &mut [(String, InputPort)],
    config: &Config,
) -> Result<StepEvents, EngineError> {
    while let Some(e) = log.get(s.changes).filter(|e| e.step == s.step) {
        apply(s, &e.change)?;
    }
    let until = s.grid_time() + s.dt;
    for (_, p) in ports.iter_mut() {
        p.cover(until);
    }
    // The solver takes plain ports; names are only for the outside.
    let slice: &[(String, InputPort)] = ports;
    let events = solver::step(ws, s, slice).map_err(|t| explain(t, s))?;
    if events.failed {
        break_parts(s, ports, config)?;
    }
    Ok(events)
}

fn explain(t: Trouble, s: &State) -> EngineError {
    match t {
        Trouble::NoConvergence(u) => {
            let (nets, devices) = s.circuit.locate(u);
            EngineError::NoConvergence { time: s.time(), nets, devices }
        }
        Trouble::Singular(u) => undetermined(&s.circuit, u),
    }
}

fn undetermined(c: &Circuit, u: u32) -> EngineError {
    let (nets, devices) = c.locate(u);
    EngineError::Undetermined { nets, devices }
}

fn factor_error(c: &Circuit, e: crate::lu::FactorError) -> EngineError {
    match e {
        crate::lu::FactorError::Singular(u) => undetermined(c, u),
        crate::lu::FactorError::Unstable => {
            EngineError::Undetermined { nets: vec![], devices: vec![] }
        }
    }
}

fn apply(s: &mut State, change: &Edit) -> Result<(), EngineError> {
    match change {
        Edit::Param { slot, value, glide } => {
            s.target[*slot] = *value;
            if !glide {
                s.ctl[*slot] = s.circuit.actual(*slot, *value);
                s.restart = true;
            }
        }
        Edit::Circuit(c) => {
            let mut next = s.migrate(Arc::clone(c)).map_err(|e| factor_error(c, e))?;
            // Only failures of parts that are still broken remain.
            next.failures = Arc::new(
                s.failures
                    .iter()
                    .filter(|f| c.index.get(&f.device).is_some_and(|&d| c.failed[d]))
                    .cloned()
                    .collect(),
            );
            *s = next;
        }
        Edit::MaxStep(dt) => {
            // The noise goes on from where it is, towards the same next value.
            let phase = crate::noise::phase(s, s.fraction * s.dt);
            for i in 0..s.hiss_from.len() {
                s.hiss_from[i] = crate::noise::at(s, i, phase);
            }
            s.grid_start = s.time();
            s.grid_index = 0;
            s.fraction = 0.0;
            s.dt = *dt;
            s.level = 0;
        }
        Edit::Tolerances(t) => s.tolerances = *t,
        Edit::Fragile(f) => s.fragile = *f,
        Edit::Aged(aged) => {
            s.tj.clone_from(&aged.tj);
            s.tc.clone_from(&aged.tc);
            s.damage.clone_from(&aged.damage);
        }
        Edit::Noise(on) => {
            s.noise = *on;
            for v in [&mut s.hiss_level, &mut s.hiss_from, &mut s.hiss_to] {
                v.fill(0.0);
            }
        }
    }
    s.changes += 1;
    Ok(())
}

/// Replaces devices whose damage is complete by their remains.
fn break_parts(
    s: &mut State,
    ports: &mut [(String, InputPort)],
    _config: &Config,
) -> Result<(), EngineError> {
    let c = Arc::clone(&s.circuit);
    let mut failures = (*s.failures).clone();
    for (d, info) in c.devices.iter().enumerate() {
        if s.damage[d] < 1.0 || c.failed[d] {
            continue;
        }
        let view = c.view(s);
        let mut worst = None;
        let mut worst_rate = 0.0;
        for r in &info.ratings {
            let value = (r.measure)(&view);
            let rate = r.law.rate(value / r.limit, r.limit);
            if rate > worst_rate {
                worst_rate = rate;
                worst = Some((r.cause, value, r));
            }
        }
        if let Some((cause, value, rating)) = worst {
            failures.push(Failure {
                device: info.id.clone(),
                cause,
                time: s.time(),
                value,
                limit: rating.limit,
                rated: rating.rated,
                power: s.heat[d],
            });
        }
    }
    let mut remains = remains(&c, |id| failures.iter().any(|f| f.device == id));
    for (d, info) in c.devices.iter().enumerate().filter(|(d, _)| c.failed[*d]) {
        if s.damage[d] >= solver::BURNT_OPEN
            && let Some(left) = remains.get_mut(&info.id)
        {
            left.shorts.clear();
        }
    }
    let netlist = current_netlist(s);
    let mut index = |id: &str| ports.iter().position(|p| p.0 == id).unwrap_or(usize::MAX);
    let mut next = Circuit::compile(&netlist, &remains, &mut index, c.spread)?;
    next.generation = c.generation;
    let next = Arc::new(next);
    let mut state = s.migrate(Arc::clone(&next)).map_err(|e| factor_error(&next, e))?;
    state.failures = Arc::new(failures);
    state.damage.iter_mut().for_each(|d| *d = d.min(1.0));
    *s = state;
    Ok(())
}

/// What is left of the devices picked by `broken`.
fn remains(c: &Circuit, broken: impl Fn(&str) -> bool) -> HashMap<String, Failed> {
    c.devices
        .iter()
        .filter(|d| broken(&d.id))
        .map(|d| (d.id.clone(), Failed { shorts: d.shorts.clone() }))
        .collect()
}

/// The netlist with every live parameter where the user last set it.
fn current_netlist(s: &State) -> Netlist {
    let mut n = s.circuit.netlist.clone();
    for (d, info) in n.devices.iter_mut().zip(&s.circuit.devices) {
        for (i, p) in info.spec.params.iter().enumerate() {
            let k = info.ctl + i;
            if p.change != Change::Swap && s.target[k] != s.circuit.defaults[k] {
                d.params.insert(p.name.into(), Value::Number(s.target[k]));
            }
        }
    }
    n
}

/// What the parts of a running circuit are really like, apart from their stated
/// values: which are broken, and how far each strays.
#[derive(Clone, Default)]
pub struct Condition {
    broken: HashMap<String, Failed>,
    spread: Option<u64>,
}
impl Condition {
    /// Nothing is broken.
    pub fn intact(spread: Option<u64>) -> Self {
        Self { broken: HashMap::new(), spread }
    }
}

impl Simulation {
    pub fn new(netlist: &Netlist, config: Config) -> Result<Self, EngineError> {
        let condition = Condition::intact(config.spread);
        Self::with_condition(netlist, config, &condition)
    }

    /// A new simulation in which parts are as they were found in another one.
    /// The condition's spread replaces the one of `config`.
    pub fn with_condition(
        netlist: &Netlist,
        mut config: Config,
        condition: &Condition,
    ) -> Result<Self, EngineError> {
        config.spread = condition.spread;
        check_step(config.max_step)?;
        let mut ports = Vec::new();
        let mut index = |id: &str| register(&mut ports, id, config.input_rate, 0.0);
        let circuit = Circuit::compile(netlist, &condition.broken, &mut index, config.spread)?;
        let circuit = Arc::new(circuit);
        let mut now =
            State::at_rest(Arc::clone(&circuit), &config).map_err(|e| factor_error(&circuit, e))?;
        let mut ws = Workspace::new();
        if config.start == Start::Settled {
            solver::operating_point(&mut ws, &mut now, ports.as_slice())
                .map_err(|t| explain(t, &now))?;
        }
        let mut sim = Self {
            config,
            ws,
            before: now.clone(),
            playhead: 0.0,
            head_step: 0,
            head_time: 0.0,
            snapshots: VecDeque::from([now.clone()]),
            next_thinning: 64,
            waypoints: Vec::new(),
            block: Vec::new(),
            log: Vec::new(),
            ports,
            signals: Vec::new(),
            recorder: Recorder::default(),
            generation: 0,
            now,
        };
        sim.record();
        Ok(sim)
    }

    // --- Time ---

    /// The moment the readings show.
    pub fn time(&self) -> f64 {
        self.playhead
    }
    /// Earliest and latest time that can be visited without computing anew.
    pub fn history(&self) -> (f64, f64) {
        (self.snapshots.front().map_or(0.0, State::time), self.head_time)
    }
    /// Whether the playhead is where new time is being made.
    pub fn at_head(&self) -> bool {
        self.now.step == self.head_step && self.playhead >= self.head_time
    }
    /// Number of the solver step at or after the playhead.
    pub fn step_index(&self) -> u64 {
        self.now.step
    }

    /// Lets `duration` seconds pass. Inside recorded history this replays it
    /// exactly; past the end it makes new history.
    ///
    /// The solver's steps never depend on what is asked for here: readings
    /// between two steps are interpolated.
    pub fn advance(&mut self, duration: f64) -> Result<Progress, EngineError> {
        self.advance_until(self.playhead + duration.max(0.0), u64::MAX)
    }

    /// Like [`Simulation::advance`] to an absolute time, giving up after
    /// `max_steps` so that a caller can stay responsive.
    pub fn advance_until(&mut self, time: f64, max_steps: u64) -> Result<Progress, EngineError> {
        let mut p = Progress::default();
        while self.now.time() < time {
            if p.steps >= max_steps {
                self.playhead = self.now.time();
                return Ok(p);
            }
            match self.forward() {
                Ok(e) => p.note(e),
                Err(e) => {
                    self.playhead = self.now.time();
                    return Err(e);
                }
            }
        }
        self.playhead = self.playhead.max(time);
        Ok(p)
    }

    /// Moves to the next solver step.
    pub fn step_forward(&mut self) -> Result<Progress, EngineError> {
        let mut p = Progress::default();
        if self.playhead >= self.now.time() {
            let e = self.forward()?;
            p.note(e);
        }
        self.playhead = self.now.time();
        Ok(p)
    }

    /// Moves on until a waveform corner, a switching part or a failure, but no
    /// further than `limit` seconds.
    pub fn step_to_event(&mut self, limit: f64) -> Result<Progress, EngineError> {
        let end = self.playhead + limit;
        let mut p = Progress::default();
        while self.now.time() < end {
            let e = self.forward()?;
            p.note(e);
            if e.any() {
                break;
            }
        }
        self.playhead = self.now.time();
        Ok(p)
    }

    /// Moves to the previous solver step. Returns `false` at the beginning of
    /// history.
    pub fn step_back(&mut self) -> Result<bool, EngineError> {
        let first = self.first_step();
        if self.now.step <= first {
            self.playhead = self.now.time();
            return Ok(false);
        }
        self.go_to(self.now.step - 1)?;
        self.playhead = self.now.time();
        Ok(true)
    }

    /// Lets time run backwards by `duration`, as far as history reaches.
    pub fn rewind(&mut self, duration: f64) -> Result<(), EngineError> {
        self.seek(self.playhead - duration.max(0.0))
    }

    /// Goes to a time within history, or to its nearest end.
    pub fn seek(&mut self, time: f64) -> Result<(), EngineError> {
        let (start, end) = self.history();
        let time = time.clamp(start, end);
        // Far ahead, a snapshot in between saves replaying everything up to it.
        let shortcut = self.snapshots.iter().rev().find(|s| s.time() < time);
        if time >= self.now.time()
            && let Some(from) = shortcut.filter(|s| s.step > self.now.step + BLOCK).cloned()
        {
            let target = self.first_step_from(from, time)?;
            self.go_to(target)?;
            self.playhead = time;
            return Ok(());
        }
        if time >= self.now.time() {
            self.advance_until(time, u64::MAX)?;
            self.playhead = time;
            return Ok(());
        }
        if time <= self.before.time() && self.now.step > self.first_step() {
            // Last known state at or before the wanted time, then forward to
            // the first step at or after it.
            let from = self.latest_known(|s| s.time() < time);
            let target = match from {
                Some(s) => self.first_step_from(s, time)?,
                None => self.first_step(),
            };
            self.go_to(target)?;
        }
        self.playhead = time;
        Ok(())
    }

    fn first_step(&self) -> u64 {
        self.snapshots.front().map_or(0, |s| s.step)
    }

    fn latest_known(&self, ok: impl Fn(&State) -> bool) -> Option<State> {
        self.snapshots
            .iter()
            .chain(&self.waypoints)
            .chain(&self.block)
            .filter(|s| ok(s))
            .max_by_key(|s| s.step)
            .cloned()
    }

    /// Finds the first step at or after `time`, starting before it.
    fn first_step_from(&mut self, mut s: State, time: f64) -> Result<u64, EngineError> {
        let start = s.step;
        while s.time() < time {
            tick(&mut self.ws, &mut s, &self.log, &mut self.ports, &self.config)?;
            if (s.step - start).is_multiple_of(BLOCK) {
                self.add_waypoint(&s);
            }
        }
        Ok(s.step)
    }

    fn add_waypoint(&mut self, s: &State) {
        const MAX: usize = 1024;
        if self.waypoints.len() >= MAX {
            self.waypoints.clear();
        }
        if !self.waypoints.iter().any(|w| w.step == s.step) {
            self.waypoints.push(s.clone());
        }
    }

    /// Puts `now` on step `target` and `before` on the one before it.
    fn go_to(&mut self, target: u64) -> Result<(), EngineError> {
        let first = self.first_step();
        let want = target.saturating_sub(1).max(first);
        let have = |block: &[State], n: u64| {
            block
                .first()
                .filter(|b| b.step <= n)
                .map(|b| (n - b.step) as usize)
                .filter(|&i| i < block.len())
        };
        if have(&self.block, want).is_none() || have(&self.block, target).is_none() {
            // Recompute the stretch that ends at the target.
            let mut s = self
                .latest_known(|s| s.step <= want)
                .expect("the first snapshot precedes every step in history");
            let start = s.step;
            let keep_from = target.saturating_sub(BLOCK).max(start);
            self.block.clear();
            let mut block = Vec::new();
            loop {
                if s.step >= keep_from {
                    block.push(s.clone());
                } else if (s.step - start).is_multiple_of(BLOCK) {
                    self.add_waypoint(&s);
                }
                if s.step == target {
                    break;
                }
                tick(&mut self.ws, &mut s, &self.log, &mut self.ports, &self.config)?;
            }
            self.block = block;
        }
        let i = have(&self.block, target).expect("the block ends at the target");
        let j = have(&self.block, want).unwrap_or(i);
        self.now.copy_from(&self.block[i]);
        self.before.copy_from(&self.block[j]);
        Ok(())
    }

    /// One solver step from `now`.
    fn forward(&mut self) -> Result<StepEvents, EngineError> {
        self.before.copy_from(&self.now);
        let result = tick(&mut self.ws, &mut self.now, &self.log, &mut self.ports, &self.config);
        let events = match result {
            Ok(e) => e,
            Err(e) => {
                self.now.copy_from(&self.before);
                return Err(e);
            }
        };
        if self.now.step > self.head_step {
            self.head_step = self.now.step;
            self.head_time = self.now.time();
            self.record();
            self.snapshot();
        } else {
            // A signal added inside history catches up while time passes again.
            for (id, signal) in self.signals.iter().enumerate() {
                let id = id as u32;
                if let Some(signal) =
                    signal.as_ref().filter(|_| !self.recorder.knows(id, self.now.step))
                {
                    self.recorder.fill(id, self.now.step, value(&self.now, signal) as f32);
                }
            }
        }
        Ok(events)
    }

    fn snapshot(&mut self) {
        if !self.now.step.is_multiple_of(BLOCK) {
            return;
        }
        self.snapshots.push_back(self.now.clone());
        if self.snapshots.len() >= self.next_thinning {
            let head = self.head_step;
            let mut kept: VecDeque<State> = VecDeque::with_capacity(self.snapshots.len());
            let mut old = std::mem::take(&mut self.snapshots).into_iter().peekable();
            while let Some(s) = old.next() {
                let droppable = match (kept.back(), old.peek()) {
                    (Some(a), Some(b)) => b.step - a.step <= (head - s.step) / DENSITY,
                    _ => false,
                };
                if !droppable {
                    kept.push_back(s);
                }
            }
            self.snapshots = kept;
            self.next_thinning = self.snapshots.len() * 5 / 4 + 32;
        }
        let snapshots: usize = self.snapshots.len() * self.now.size();
        if self.recorder.bytes() + snapshots > self.config.history_bytes {
            self.forget_oldest();
        }
    }

    fn forget_oldest(&mut self) {
        let step = self.recorder.tenth().unwrap_or(self.head_step / 10);
        while self.snapshots.len() > 2 && self.snapshots[1].step <= step {
            self.snapshots.pop_front();
        }
        let first = self.first_step();
        self.recorder.trim(first);
        self.waypoints.retain(|w| w.step >= first);
        self.block.clear();
        let start = self.history().0;
        for (_, p) in &mut self.ports {
            p.trim(start);
        }
    }

    // --- Changing things ---

    /// Records a change at the playhead and applies it. Anything that happened
    /// later is discarded, since it no longer follows.
    fn change(&mut self, change: Edit) -> Result<(), EngineError> {
        let mut next = self.now.clone();
        apply(&mut next, &change)?;
        self.discard_future();
        self.log.push(Entry { step: self.now.step, change });
        self.now = next;
        debug_assert_eq!(self.now.changes, self.log.len());
        self.playhead = self.playhead.max(self.now.time());
        Ok(())
    }

    fn discard_future(&mut self) {
        let step = self.now.step;
        self.log.truncate(self.now.changes);
        self.waypoints.retain(|s| s.step <= step);
        self.block.clear();
        if step == self.head_step {
            return;
        }
        while self.snapshots.len() > 1 && self.snapshots.back().is_some_and(|s| s.step > step) {
            self.snapshots.pop_back();
        }
        self.recorder.truncate(step);
        self.head_step = step;
        self.head_time = self.now.time();
        for (_, p) in &mut self.ports {
            p.discard_after(self.head_time);
        }
    }

    /// Turns a knob, flips a switch or changes a part's value.
    pub fn set_param(&mut self, device: &str, name: &str, value: f64) -> Result<(), EngineError> {
        let c = Arc::clone(&self.now.circuit);
        let d = &c.devices[self.find(device)?];
        let i = check_param(device, d.spec, name, value)?;
        match d.spec.params[i].change {
            Change::Swap => {
                let mut n = current_netlist(&self.now);
                if let Some(dev) = n.devices.iter_mut().find(|x| x.id == device) {
                    dev.params.insert(name.into(), Value::Number(value));
                }
                self.set_netlist(&n)
            }
            kind => {
                self.change(Edit::Param { slot: d.ctl + i, value, glide: kind == Change::Smooth })
            }
        }
    }

    /// The value a parameter was last set to.
    pub fn param(&self, device: &str, name: &str) -> Result<f64, EngineError> {
        Ok(self.now.target[self.param_slot(device, name)?])
    }
    fn param_slot(&self, device: &str, name: &str) -> Result<usize, EngineError> {
        let d = &self.now.circuit.devices[self.find(device)?];
        let i = d.spec.param_index(name).ok_or_else(|| EngineError::UnknownParameter {
            device: device.into(),
            parameter: name.into(),
        })?;
        Ok(d.ctl + i)
    }

    /// Replaces the circuit while it runs. Devices that keep their id and model
    /// keep their charge, temperature and damage.
    pub fn set_netlist(&mut self, netlist: &Netlist) -> Result<(), EngineError> {
        let old = Arc::clone(&self.now.circuit);
        let still_broken = remains(&old, |id| {
            old.failed[old.index[id]]
                && netlist
                    .device(id)
                    .is_some_and(|d| d.model == old.devices[old.index[id]].spec.name)
        });
        self.replace(netlist, still_broken_shorts(&self.now, still_broken), old.spread)
    }

    /// Whether the circuit at the moment shown is this one, with every parameter where the
    /// netlist has it.
    pub fn has_circuit(&self, netlist: &Netlist) -> bool {
        self.now.circuit.is(netlist, &self.now.target)
    }

    /// Puts in a fresh part for a broken one.
    pub fn repair(&mut self, device: &str) -> Result<(), EngineError> {
        self.find(device)?;
        let old = Arc::clone(&self.now.circuit);
        let broken = remains(&old, |id| id != device && old.failed[old.index[id]]);
        let broken = still_broken_shorts(&self.now, broken);
        let netlist = current_netlist(&self.now);
        self.replace(&netlist, broken, old.spread)
    }

    /// Lets parts stray from their stated values, or makes them exact again with
    /// `None`. Every number stands for another set of parts from the drawer.
    pub fn set_spread(&mut self, spread: Option<u64>) -> Result<(), EngineError> {
        let old = Arc::clone(&self.now.circuit);
        let broken = remains(&old, |id| old.failed[old.index[id]]);
        let broken = still_broken_shorts(&self.now, broken);
        let netlist = current_netlist(&self.now);
        self.replace(&netlist, broken, spread)
    }
    pub fn spread(&self) -> Option<u64> {
        self.now.circuit.spread
    }

    /// What the parts are like now, to test them in a simulation of their own.
    pub fn condition(&self) -> Condition {
        let c = &self.now.circuit;
        let broken = remains(c, |id| c.failed[c.index[id]]);
        Condition { broken: still_broken_shorts(&self.now, broken), spread: c.spread }
    }

    /// What a parameter really is on this part, tolerance included. A knob in
    /// motion is caught where it stands.
    pub fn actual(&self, device: &str, name: &str) -> Result<f64, EngineError> {
        Ok(self.now.ctl[self.param_slot(device, name)?])
    }

    fn replace(
        &mut self,
        netlist: &Netlist,
        broken: HashMap<String, Failed>,
        spread: Option<u64>,
    ) -> Result<(), EngineError> {
        let (rate, time) = (self.config.input_rate, self.now.time());
        let ports = &mut self.ports;
        let mut index = |id: &str| register(ports, id, rate, time);
        let mut next = Circuit::compile(netlist, &broken, &mut index, spread)?;
        self.generation += 1;
        next.generation = self.generation;
        self.change(Edit::Circuit(Arc::new(next)))
    }

    /// Changes the longest step, for example to look closer.
    pub fn set_max_step(&mut self, seconds: f64) -> Result<(), EngineError> {
        check_step(seconds)?;
        self.change(Edit::MaxStep(seconds))
    }
    pub fn max_step(&self) -> f64 {
        self.now.dt
    }
    pub fn set_tolerances(&mut self, t: Tolerances) -> Result<(), EngineError> {
        self.change(Edit::Tolerances(t))
    }
    /// Turns the destruction of abused parts on or off.
    pub fn set_fragile(&mut self, fragile: bool) -> Result<(), EngineError> {
        self.change(Edit::Fragile(fragile))
    }

    /// Turns the noise that parts make on or off.
    pub fn set_noise(&mut self, on: bool) -> Result<(), EngineError> {
        self.change(Edit::Noise(on))
    }

    /// Finds out whether the parts would last for `horizon` seconds if everything
    /// went on as during the last `window` seconds, without computing all of that
    /// time. Warming up takes parts many seconds, so it skips to the temperatures
    /// that they are heading for, and looks again because heat changes currents.
    /// What would not last fails, as [`Simulation::failures`] then tells.
    ///
    /// `since` is the time from which the circuit did what it does all the time.
    pub fn endure(
        &mut self,
        since: &Wear,
        horizon: f64,
        max_steps: u64,
    ) -> Result<(), EngineError> {
        /// Heat and current settle on each other within a few rounds.
        const ROUNDS: usize = 4;
        /// A change that makes no difference, in °C.
        const NEAR: f64 = 3.0;
        /// How far towards its limit a part may be put before it is certain.
        const CAUTION: f64 = 0.8;

        let broken = self.now.failures.len();
        let window = self.now.time() - since.time;
        if !self.now.heating || window <= 0.0 {
            return Ok(());
        }
        let mut before = since.clone();
        for round in 1..=ROUNDS {
            if self.now.failures.len() > broken {
                return Ok(());
            }
            let s = &self.now;
            let span = s.time() - before.time;
            let mut aged = Aged { tj: s.tj.clone(), tc: s.tc.clone(), damage: s.damage.clone() };
            let mut warmest = aged.tj.clone();
            let mut is_steady = true;
            for (d, info) in s.circuit.devices.iter().enumerate() {
                if s.circuit.failed[d] {
                    continue;
                }
                let wear = (s.damage[d] - before.damage[d]).max(0.0) / span;
                is_steady &= wear == 0.0;
                aged.damage[d] = s.damage[d] + wear * horizon;
                let Thermal::Body { r_jc, r_ca, .. } = info.thermal else { continue };
                let power = ((s.work[d] - before.work[d]) / span).max(0.0);
                let tc = s.ambient + power * r_ca;
                let tj = tc + power * r_jc;
                is_steady &= (tj - s.tj[d]).abs() < NEAR;
                warmest[d] = tj;
                let limit = info
                    .ratings
                    .iter()
                    .find(|r| r.cause == Cause::Overheated)
                    .map_or(f64::INFINITY, |r| r.limit);
                if tj > limit {
                    aged.damage[d] = 1.0;
                }
                let share = ((limit - s.ambient) * CAUTION / (tj - s.ambient).max(1e-9)).min(1.0);
                aged.tj[d] = s.ambient + (tj - s.ambient) * share;
                aged.tc[d] = s.ambient + (tc - s.ambient) * share;
            }
            let is_last = is_steady || round == ROUNDS;
            if is_last {
                if aged.damage.iter().all(|&damage| damage < 1.0) {
                    return Ok(());
                }
                aged.tj = warmest;
            } else {
                aged.damage.clone_from(&s.damage);
            }
            self.change(Edit::Aged(Arc::new(aged)))?;
            before = self.wear();
            let time = if is_last { 1e-3 } else { window };
            self.advance_until(self.now.time() + time, max_steps)?;
            if is_last {
                return Ok(());
            }
        }
        Ok(())
    }

    /// Where the parts stand now, to be compared by [`Simulation::endure`].
    pub fn wear(&self) -> Wear {
        let s = &self.now;
        Wear { time: s.time(), work: s.work.clone(), damage: s.damage.clone() }
    }

    // --- Audio ---

    /// Feeds samples to an audio input or microphone. They are used in order,
    /// starting where the previous ones end. Do this only at the head of
    /// history: inside it, what was heard then is heard again.
    pub fn push_input(&mut self, device: &str, samples: &[f32]) -> Result<(), EngineError> {
        self.port_mut(device)?.samples.extend(samples);
        Ok(())
    }
    /// Seconds of input beyond the head of history. When this runs out,
    /// silence is recorded instead.
    pub fn input_buffered(&self, device: &str) -> Result<f64, EngineError> {
        let p = self
            .ports
            .iter()
            .find(|p| p.0 == device)
            .ok_or_else(|| EngineError::NotAPort { device: device.into() })?;
        Ok(p.1.end() - self.head_time)
    }
    /// How many samples were missing and replaced by silence.
    pub fn input_missing(&self, device: &str) -> u64 {
        self.ports.iter().find(|p| p.0 == device).map_or(0, |p| p.1.missing)
    }
    fn port_mut(&mut self, device: &str) -> Result<&mut InputPort, EngineError> {
        self.ports
            .iter_mut()
            .find(|p| p.0 == device)
            .map(|p| &mut p.1)
            .ok_or_else(|| EngineError::NotAPort { device: device.into() })
    }

    /// Reads what a [`Signal::Output`] (or any other recorded signal) sounds
    /// like at `rate`. Sample `k` belongs to time `k / rate`, so reading the
    /// same range again, or backwards, always gives the same sound.
    ///
    /// Returns how many samples were ready.
    pub fn read_samples(
        &self,
        id: SignalId,
        rate: f64,
        first: u64,
        out: &mut [f32],
    ) -> Result<usize, EngineError> {
        self.signal(id)?;
        let ready = crate::resample::ready(rate, self.now.dt, self.head_time);
        let n = out.len().min(ready.saturating_sub(first) as usize);
        crate::resample::render(&self.recorder, id.0, rate, self.now.dt, first, &mut out[..n]);
        Ok(n)
    }

    // --- Recording ---

    /// Starts recording a signal from here on.
    pub fn record_signal(&mut self, signal: Signal) -> Result<SignalId, EngineError> {
        self.check_signal(&signal)?;
        if let Some(i) = self.signals.iter().position(|s| s.as_ref() == Some(&signal)) {
            return Ok(SignalId(i as u32));
        }
        let id = self.signals.len() as u32;
        if self.at_head_step() {
            let v = value(&self.now, &signal);
            self.recorder.fill(id, self.now.step, v as f32);
        }
        self.signals.push(Some(signal));
        Ok(SignalId(id))
    }

    fn at_head_step(&self) -> bool {
        self.now.step == self.head_step
    }

    pub fn stop_recording(&mut self, id: SignalId) {
        if let Some(s) = self.signals.get_mut(id.0 as usize) {
            *s = None;
            self.recorder.forget(id.0);
        }
    }

    /// Fills in a signal over `from..to` by replaying history. Takes as long as
    /// simulating that stretch did.
    pub fn backfill(&mut self, id: SignalId, from: f64, to: f64) -> Result<(), EngineError> {
        let signal = self.signal(id)?.clone();
        let first = self.snapshots.front().cloned().expect("there is always a snapshot");
        let mut s = self.latest_known(|s| s.time() <= from).unwrap_or(first);
        loop {
            self.recorder.fill(id.0, s.step, value(&s, &signal) as f32);
            if s.time() > to || s.step >= self.head_step {
                return Ok(());
            }
            tick(&mut self.ws, &mut s, &self.log, &mut self.ports, &self.config)?;
        }
    }

    /// Runs of accepted step times and values covering `from..=to`, with one
    /// sample more on each side. Values are `NaN` where nothing was recorded.
    pub fn visit(
        &self,
        id: SignalId,
        from: f64,
        to: f64,
        f: impl FnMut(&[f64], &[f32]),
    ) -> Result<(), EngineError> {
        self.signal(id)?;
        self.recorder.visit(id.0, from, to, f);
        Ok(())
    }

    /// Smallest and largest value in each of `out.len()` equal slices of time.
    pub fn envelope(
        &self,
        id: SignalId,
        from: f64,
        to: f64,
        out: &mut [(f32, f32)],
    ) -> Result<(), EngineError> {
        self.signal(id)?;
        self.recorder.columns(id.0, from, to, out);
        Ok(())
    }

    fn signal(&self, id: SignalId) -> Result<&Signal, EngineError> {
        self.signals.get(id.0 as usize).and_then(Option::as_ref).ok_or(EngineError::UnknownSignal)
    }

    fn check_terminal(&self, device: &str, terminal: usize) -> Result<(), EngineError> {
        let d = &self.now.circuit.devices[self.find(device)?];
        if terminal >= d.spec.terminals.len() {
            return Err(EngineError::UnknownTerminal { device: device.into(), terminal });
        }
        Ok(())
    }

    fn check_signal(&self, signal: &Signal) -> Result<(), EngineError> {
        let c = &self.now.circuit;
        match signal {
            Signal::Voltage { plus, minus } => {
                for n in [plus, minus] {
                    if !c.net_unknown.contains_key(n) {
                        return Err(EngineError::UnknownNet { net: *n });
                    }
                }
            }
            Signal::Between { plus, minus } => {
                for p in std::iter::once(plus).chain(minus) {
                    self.check_terminal(&p.device, p.terminal)?;
                }
            }
            Signal::Current { device, terminal } => self.check_terminal(device, *terminal)?,
            Signal::Power { device } => {
                self.find(device)?;
            }
            Signal::State { device, state } => {
                if c.devices[self.find(device)?].spec.state_index(state).is_none() {
                    let (device, state) = (device.clone(), state.clone());
                    return Err(EngineError::UnknownState { device, state });
                }
            }
            Signal::Output { device } => {
                let d = self.find(device)?;
                if c.devices[d].port_out.is_none() && !c.failed[d] {
                    return Err(EngineError::NotAPort { device: device.clone() });
                }
            }
        }
        Ok(())
    }

    fn record(&mut self) {
        let s = &self.now;
        let values = self
            .signals
            .iter()
            .enumerate()
            .filter_map(|(i, sig)| sig.as_ref().map(|sig| (i as u32, value(s, sig) as f32)));
        self.recorder.push(s.step, s.time(), values);
    }

    // --- Readings ---

    fn find(&self, device: &str) -> Result<usize, EngineError> {
        self.now
            .circuit
            .index
            .get(device)
            .copied()
            .ok_or_else(|| EngineError::UnknownDevice { device: device.into() })
    }

    /// The circuit as it is at the playhead, with parameters as last set.
    pub fn netlist(&self) -> Netlist {
        current_netlist(&self.now)
    }
    /// Changes whenever the readings' layout may have changed, including when
    /// rewinding past an edit.
    pub fn generation(&self) -> u64 {
        self.now.circuit.generation
    }
    /// The order of values in the bulk readings below.
    pub fn layout(&self) -> Layout {
        self.now.circuit.layout()
    }
    pub fn warnings(&self) -> &[Warning] {
        &self.now.circuit.warnings
    }
    /// Parts that have failed and not been repaired, oldest first.
    pub fn failures(&self) -> &[Failure] {
        &self.now.failures
    }

    /// Share of `now` in readings at the playhead.
    fn blend(&self) -> f64 {
        let (a, b) = (self.before.time(), self.now.time());
        let same = Arc::ptr_eq(&self.before.circuit, &self.now.circuit);
        if !same || self.playhead >= b || b <= a {
            1.0
        } else {
            ((self.playhead - a) / (b - a)).clamp(0.0, 1.0)
        }
    }

    /// Fills `out` with `f(state, index)`, interpolated at the playhead.
    fn read(&self, out: &mut [f32], f: impl Fn(&State, usize) -> f64) {
        let k = self.blend();
        for (i, o) in out.iter_mut().enumerate() {
            let b = f(&self.now, i);
            let v = if k < 1.0 {
                let a = f(&self.before, i);
                a + (b - a) * k
            } else {
                b
            };
            *o = v as f32;
        }
    }

    /// Net voltages in the order of [`Layout::nets`].
    pub fn read_voltages(&self, out: &mut [f32]) {
        // Nets are numbered first and in order, ground being unknown 0.
        let n = self.now.circuit.net_unknown.len();
        let len = out.len().min(n);
        self.read(&mut out[..len], |s, i| s.x[i]);
    }

    /// Currents into every terminal, device after device.
    pub fn read_currents(&self, out: &mut [f32]) {
        for (d, info) in self.now.circuit.devices.iter().enumerate() {
            let range = info.first_terminal..info.first_terminal + info.taps.len();
            if let Some(out) = out.get_mut(range) {
                self.read(out, |s, pin| s.circuit.view(s).terminal_current(d, pin));
            }
        }
    }

    /// Power into every device. Negative while a device delivers power.
    pub fn read_powers(&self, out: &mut [f32]) {
        let n = out.len().min(self.now.circuit.devices.len());
        self.read(&mut out[..n], |s, d| s.power(d));
    }

    /// Every device's states, device after device.
    pub fn read_states(&self, out: &mut [f32]) {
        for (d, info) in self.now.circuit.devices.iter().enumerate() {
            let range = info.first_state..info.first_state + info.spec.state_count();
            if let Some(out) = out.get_mut(range) {
                self.read(out, |s, i| s.device_state(d, i));
            }
        }
    }

    /// Voltage of one net at the playhead.
    pub fn voltage(&self, net: Net) -> Result<f64, EngineError> {
        let u = *self.now.circuit.net_unknown.get(&net).ok_or(EngineError::UnknownNet { net })?
            as usize;
        let k = self.blend();
        let b = self.now.x[u];
        Ok(if k < 1.0 { self.before.x[u] + (b - self.before.x[u]) * k } else { b })
    }
    /// Current into a terminal at the last accepted step.
    pub fn current(&self, device: &str, terminal: usize) -> Result<f64, EngineError> {
        self.check_signal(&Signal::Current { device: device.into(), terminal })?;
        Ok(self.now.circuit.view(&self.now).terminal_current(self.find(device)?, terminal))
    }
    /// One named state at the last accepted step.
    pub fn state(&self, device: &str, name: &str) -> Result<f64, EngineError> {
        let d = self.find(device)?;
        let i = self.now.circuit.devices[d].spec.state_index(name).ok_or_else(|| {
            EngineError::UnknownState { device: device.into(), state: name.into() }
        })?;
        Ok(self.now.device_state(d, i))
    }

    /// The complete state at the last accepted step.
    pub fn raw_state(&self) -> &State {
        &self.now
    }
    /// Newton iterations so far, a measure of the work done.
    pub fn iterations(&self) -> u64 {
        self.ws.iterations
    }

    /// Settled state of this circuit with parameters as they are now, without
    /// disturbing the simulation.
    pub(crate) fn settled(&self) -> Result<State, EngineError> {
        let mut s = self.now.clone();
        s.ctl.clone_from(&s.target);
        solver::operating_point(&mut Workspace::new(), &mut s, self.ports.as_slice())
            .map_err(|t| explain(t, &s))?;
        Ok(s)
    }
}

impl Progress {
    fn note(&mut self, e: StepEvents) {
        self.steps += 1;
        self.events.corner |= e.corner;
        self.events.switched |= e.switched;
        self.events.failed |= e.failed;
    }
}

/// Failed parts keep the remains they had when they failed.
fn still_broken_shorts(s: &State, mut broken: HashMap<String, Failed>) -> HashMap<String, Failed> {
    for (id, f) in &mut broken {
        if let Some(&d) = s.circuit.index.get(id) {
            f.shorts.clone_from(&s.circuit.devices[d].shorts);
        }
    }
    broken
}

fn check_step(dt: f64) -> Result<(), EngineError> {
    if (1e-13..=10.0).contains(&dt) {
        Ok(())
    } else {
        Err(EngineError::InvalidTimeStep { value: dt })
    }
}

fn register(ports: &mut Vec<(String, InputPort)>, id: &str, rate: f64, time: f64) -> usize {
    ports.iter().position(|p| p.0 == id).unwrap_or_else(|| {
        ports.push((id.to_string(), InputPort::new(rate, time)));
        ports.len() - 1
    })
}

/// Value of a signal, or `NaN` if the circuit does not have it at this time.
fn value(s: &State, signal: &Signal) -> f64 {
    let c = &*s.circuit;
    let device = |id: &str| c.index.get(id).copied();
    let found = match signal {
        Signal::Voltage { plus, minus } => {
            let v = |n: &Net| c.net_unknown.get(n).map(|&u| s.x[u as usize]);
            v(plus).zip(v(minus)).map(|(p, m)| p - m)
        }
        Signal::Between { plus, minus } => {
            let v = |p: &Pin| {
                let pins = &c.devices[device(&p.device)?].pins;
                pins.get(p.terminal).map(|&u| s.x[u as usize])
            };
            v(plus).zip(minus.as_ref().map_or(Some(0.0), v)).map(|(p, m)| p - m)
        }
        Signal::Current { device: id, terminal } => device(id)
            .filter(|&d| *terminal < c.devices[d].taps.len())
            .map(|d| c.view(s).terminal_current(d, *terminal)),
        Signal::Power { device: id } => device(id).map(|d| s.power(d)),
        Signal::State { device: id, state } => device(id)
            .and_then(|d| c.devices[d].spec.state_index(state).map(|i| s.device_state(d, i))),
        Signal::Output { device: id } => {
            device(id).map(|d| c.devices[d].port_out.as_ref().map_or(0.0, |f| f(&c.view(s))))
        }
    };
    found.unwrap_or(f64::NAN)
}

impl State {
    /// Power flowing into device `d` through its terminals.
    pub(crate) fn power(&self, d: usize) -> f64 {
        let view = self.circuit.view(self);
        self.circuit.devices[d]
            .pins
            .iter()
            .enumerate()
            .map(|(i, &u)| self.x[u as usize] * view.terminal_current(d, i))
            .sum()
    }

    pub(crate) fn device_state(&self, d: usize, i: usize) -> f64 {
        let c = &*self.circuit;
        match i {
            0 => self.tj[d],
            1 => self.heat[d],
            2 => self.stress[d],
            3 => self.damage[d],
            4 => f64::from(u8::from(c.failed[d])),
            _ => c.devices[d].states[i - COMMON_STATES.len()]
                .as_ref()
                .map_or(0.0, |f| f(&c.view(self))),
        }
    }
}
