//! Turns a netlist into the flat arrays the solver works on.

use crate::devices::bank::{self, Bank, Seat};
use crate::devices::semiconductors::Bjt;
use crate::devices::{Bases, CommitCtx, Equations, EvalCtx, Instance, Nonlinear};
use crate::error::{EngineError, Warning};
use crate::netlist::{Net, Netlist};
use crate::noise::{self, Density, Place, Source};
use crate::resonator::Resonator;
use crate::spec::{COMMON_STATES, Change, ModelSpec, Spread};
use crate::state::State;
use crate::wave::Wave;
use serde::Serialize;
use std::collections::{BTreeMap, HashMap, HashSet};
use std::sync::atomic::{AtomicU64, Ordering};

/// Leak from every node to ground, so that a floating node has a voltage.
pub(crate) const GMIN: f64 = 1e-12;
/// Ties a circuit without ground to 0 V. Carries no current.
const TIE: f64 = 1e-3;

const NO_PIN: u8 = u8::MAX;

/// A point in the circuit, and the terminal it was reached through, if any.
#[derive(Clone, Copy, Debug)]
pub struct Nd {
    pub u: u32,
    pin: u8,
}
impl Nd {
    pub const GND: Nd = Nd { u: 0, pin: NO_PIN };
    /// Uses an unknown, such as a branch current, as a control quantity.
    pub fn unknown(u: u32) -> Nd {
        Nd { u, pin: NO_PIN }
    }
    /// The terminal this point is.
    pub fn pin(self) -> usize {
        self.pin.into()
    }
}

/// The element a terminal current comes from.
#[derive(Clone, Copy, Debug)]
pub(crate) enum Flow {
    Conductor(usize),
    Capacitor(usize),
    Branch(u32),
    Source(usize),
    Gain(usize),
    Device(usize),
    Noise(usize),
    Resonator(usize),
}

#[derive(Clone, Copy, Debug)]
pub(crate) struct Tap {
    pub flow: Flow,
    pub sign: f64,
}

/// What a variable conductance, reading or rating may look at.
pub struct View<'a> {
    pub s: &'a State,
    pub c: &'a Circuit,
}
impl View<'_> {
    pub fn v(&self, a: Nd, b: Nd) -> f64 {
        self.s.x[a.u as usize] - self.s.x[b.u as usize]
    }
    /// Amplitude of the current through a resonator.
    pub fn swing(&self, resonator: usize) -> f64 {
        self.c.resonators[resonator].amplitude(&self.s.aux, &self.s.x)
    }
    pub(crate) fn flow(&self, f: Flow) -> f64 {
        let s = self.s;
        match f {
            Flow::Conductor(i) => {
                let g = &self.c.conductors[i];
                s.g[i] * (s.x[g.a as usize] - s.x[g.b as usize] - g.emf)
            }
            Flow::Capacitor(i) => s.iq[self.c.capacitors[i].q],
            Flow::Branch(u) => s.x[u as usize],
            Flow::Source(i) => s.src[i],
            Flow::Gain(i) => {
                let g = &self.c.gains[i];
                g.g * (s.x[g.p as usize] - s.x[g.m as usize])
            }
            Flow::Device(i) => s.cur[i],
            Flow::Resonator(i) => s.aux[self.c.resonators[i].aux + 2],
            Flow::Noise(i) => noise::at(s, i, noise::phase(s, s.fraction * s.dt)),
        }
    }
    /// Current into terminal `pin` of device `dev`.
    pub fn terminal_current(&self, dev: usize, pin: usize) -> f64 {
        let d = &self.c.devices[dev];
        self.c.taps[d.taps[pin].0..d.taps[pin].1].iter().map(|t| t.sign * self.flow(t.flow)).sum()
    }
}

pub(crate) type Read = Box<dyn Fn(&View) -> f64 + Send + Sync>;
/// Updates latched states after an accepted step; returns whether any changed.
/// Changes that come at set times, such as the ticks of a clock.
pub(crate) trait Timer: Send + Sync {
    /// Time from `offset`, measured from the last grid point, to the next change.
    fn next(&self, ctl: &[f64], aux: &[f64], offset: f64) -> f64;
    /// Moves on by one grid interval.
    fn advance(&self, ctl: &[f64], aux: &mut [f64], dt: f64);
}

/// What a [`Builder::held`] contact may depend on: the latched states of all
/// parts, and a slow count that hundreds of times a second goes up by one.
pub(crate) struct Held<'a> {
    pub aux: &'a [f64],
    pub tick: u64,
}
impl Held<'_> {
    /// Ticks per second.
    pub const RATE: f64 = 100.0;
}
/// The held contacts of one part, worked out again only when its latched
/// states changed.
pub(crate) struct HeldGroup {
    pub device: usize,
    /// Whether any of them follows the tick.
    pub ticks: bool,
    pub contacts: Vec<HeldContact>,
}
pub(crate) struct HeldContact {
    pub conductor: usize,
    pub conductance: Box<dyn Fn(&Held) -> f64 + Send + Sync>,
}

/// Numbers that tell circuits and elimination orders apart.
pub(crate) fn unique() -> u64 {
    static NEXT: AtomicU64 = AtomicU64::new(1);
    NEXT.fetch_add(1, Ordering::Relaxed)
}

pub(crate) type Latch = Box<dyn Fn(&[f64], &[f64], &mut [f64]) -> bool + Send + Sync>;

pub(crate) struct Conductor {
    pub a: u32,
    pub b: u32,
    pub g: f64,
    /// Voltage that has to be overcome before current flows from `a` to `b`.
    pub emf: f64,
    pub device: usize,
}
pub(crate) struct Capacitor {
    pub a: u32,
    pub b: u32,
    pub c: f64,
    pub q: usize,
}
/// A branch with series resistance and stored flux: `v = r·i + dφ/dt`.
pub(crate) struct Inductor {
    pub a: u32,
    pub b: u32,
    pub branch: u32,
    pub r: f64,
    pub q: usize,
    pub device: usize,
    /// `φ` as a sum of coefficient × unknown.
    pub flux: Vec<(u32, f64)>,
}
pub(crate) struct VoltageSource {
    pub a: u32,
    pub b: u32,
    pub branch: u32,
    pub r: f64,
    pub wave: Wave,
    pub device: usize,
}
pub(crate) struct CurrentSource {
    pub a: u32,
    pub b: u32,
    pub wave: Wave,
}
pub(crate) struct Gain {
    pub a: u32,
    pub b: u32,
    pub p: u32,
    pub m: u32,
    pub g: f64,
}

#[derive(Clone, Copy, Debug)]
pub(crate) enum Thermal {
    /// Junction heated through `r_jc`, body cooling through `r_ca`.
    Body { r_jc: f64, tau_j: f64, r_ca: f64, tau_c: f64 },
    /// Glowing wire that cools by radiation. `p_hot` watts hold it at `t_hot` K.
    Filament { p_hot: f64, t_hot: f64, capacity: f64 },
}

/// Why a part failed.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum Cause {
    Overheated,
    OverVoltage,
    /// Voltage applied the wrong way round.
    ReverseVoltage,
    OverCurrent,
    /// A cone or diaphragm was driven past its travel.
    OverTravel,
    /// A crystal was made to swing too hard.
    OverDrive,
    /// A fuse doing its job.
    Blown,
}

pub(crate) struct Rating {
    pub cause: Cause,
    /// What its data sheet allows for long, which can be well below `limit`.
    pub rated: f64,
    pub limit: f64,
    pub measure: Read,
    pub law: Law,
}
/// How fast abuse turns into damage.
#[derive(Clone, Copy, Debug)]
pub(crate) enum Law {
    /// Tolerates `margin` × the limit, then fails faster the further beyond.
    Level { margin: f64, tau: f64 },
    /// Doubles in speed every 10 °C above the limit.
    Heat,
    /// Melts by accumulated I²t.
    Fuse { tau: f64 },
}

pub(crate) struct DeviceInfo {
    pub id: String,
    pub spec: &'static ModelSpec,
    pub ctl: usize,
    pub aux: (usize, usize),
    pub q: (usize, usize),
    pub lim: (usize, usize),
    pub cur: (usize, usize),
    pub noise: (usize, usize),
    pub flicker: (usize, usize),
    /// Per pin, a range in `Circuit::taps`.
    pub taps: Vec<(usize, usize)>,
    pub pins: Vec<u32>,
    pub nets: Vec<Net>,
    pub first_state: usize,
    pub first_terminal: usize,
    pub states: Vec<Option<Read>>,
    pub thermal: Thermal,
    pub ratings: Vec<Rating>,
    pub shorts: Vec<(u8, u8, f64)>,
    /// What an audio output port reads.
    pub port_out: Option<Read>,
}

#[derive(Clone, Debug, PartialEq, Eq, Hash)]
pub(crate) enum Key {
    Net(Net),
    Local(String, u32),
}

/// A netlist compiled for the solver. Immutable; everything that changes while
/// running lives in [`State`].
pub struct Circuit {
    pub(crate) netlist: Netlist,
    pub(crate) n: usize,
    pub(crate) keys: Vec<Key>,
    /// Which unknowns are voltages (the others are currents or fluxes).
    pub(crate) is_node: Vec<bool>,
    pub(crate) net_unknown: BTreeMap<Net, u32>,
    pub(crate) devices: Vec<DeviceInfo>,
    pub(crate) index: HashMap<String, usize>,
    pub(crate) conductors: Vec<Conductor>,
    pub(crate) variable: Vec<(usize, Read)>,
    pub(crate) held: Vec<HeldGroup>,
    pub(crate) id: u64,
    pub(crate) capacitors: Vec<Capacitor>,
    pub(crate) inductors: Vec<Inductor>,
    pub(crate) resonators: Vec<Resonator>,
    pub(crate) vsources: Vec<VoltageSource>,
    pub(crate) isources: Vec<CurrentSource>,
    pub(crate) gains: Vec<Gain>,
    pub(crate) nonlinear: Vec<Box<dyn Nonlinear>>,
    /// Bipolar transistors that are evaluated together, and the positions of
    /// all other nonlinear parts.
    banks: Vec<Bank>,
    singles: Vec<usize>,
    pub(crate) latches: Vec<Latch>,
    pub(crate) timers: Vec<Box<dyn Timer>>,
    /// Whether anything reacts to edges, so that steps after one start small.
    pub(crate) digital: bool,
    pub(crate) noise: Vec<Source>,
    /// Slow components of all sources with 1/f noise.
    pub(crate) nflicker: usize,
    pub(crate) taps: Vec<Tap>,
    /// Parameters that glide when changed.
    pub(crate) smooth: Vec<usize>,
    /// Parameters as the netlist states them.
    pub(crate) defaults: Vec<f64>,
    /// How this particular part differs from its stated values: a factor and
    /// an amount added after it.
    pub(crate) stray: Vec<(f64, f64)>,
    /// Which draw of parts this is, or `None` if all are exactly as stated.
    pub(crate) spread: Option<u64>,
    pub(crate) entries: Vec<(u32, u32)>,
    /// Entries before this one belong to linear elements.
    pub(crate) linear_entries: usize,
    /// Absolute error allowed per stored charge or flux and step.
    pub(crate) q_tolerance: Vec<f64>,
    /// Capacitance or inductance, to carry stored energy into a changed part.
    pub(crate) q_scale: Vec<f64>,
    pub(crate) nq: usize,
    pub(crate) nlim: usize,
    pub(crate) naux: usize,
    pub(crate) npar: usize,
    pub(crate) ncur: usize,
    pub(crate) tangents: usize,
    pub(crate) state_count: usize,
    pub(crate) terminal_count: usize,
    pub(crate) warnings: Vec<Warning>,
    pub(crate) failed: Vec<bool>,
    pub(crate) generation: u64,
}

/// Handle to an inductor-like branch.
#[derive(Clone, Copy)]
pub struct Coil {
    index: usize,
    pub current: Nd,
    pub q: usize,
}
/// Handle to a nonlinear device's data.
#[derive(Clone, Copy)]
pub struct Unit {
    pub cur: usize,
    pub q: usize,
}

/// What a model's `build` function uses to describe itself.
pub struct Builder<'n> {
    c: Circuit,
    parent: Vec<u32>,
    params: Vec<f64>,
    dev: DeviceInfoDraft,
    locals: u32,
    port_index: &'n mut dyn FnMut(&str) -> usize,
    reference: Vec<u32>,
    pin_taps: Vec<Vec<Tap>>,
    /// Bipolar transistors: position in `nonlinear`, and what a bank needs.
    transistors: Vec<(usize, Seat)>,
}
#[derive(Default)]
struct DeviceInfoDraft {
    index: usize,
    /// Set while adding resistors that stand for something else.
    abstracted: bool,
}

#[derive(Clone)]
pub(crate) struct Failed {
    pub shorts: Vec<(u8, u8, f64)>,
}

impl Circuit {
    /// Compiles `netlist`. Devices in `failed` are replaced by what is left of
    /// them. `port_index` gives each audio input a stable number. With `spread`,
    /// parts stray from their stated values; the number picks how.
    pub(crate) fn compile(
        netlist: &Netlist,
        failed: &HashMap<String, Failed>,
        port_index: &mut dyn FnMut(&str) -> usize,
        spread: Option<u64>,
    ) -> Result<Circuit, EngineError> {
        let mut seen = HashSet::new();
        let mut nets = BTreeMap::new();
        let mut resolved = Vec::new();
        for d in &netlist.devices {
            if !seen.insert(&d.id) {
                return Err(EngineError::DuplicateDevice { device: d.id.clone() });
            }
            resolved.push(resolve(d)?);
            for &n in &d.nets {
                nets.insert(n, 0u32);
            }
        }
        nets.remove(&0);
        let mut keys = vec![Key::Net(0)];
        for (i, (n, u)) in nets.iter_mut().enumerate() {
            *u = i as u32 + 1;
            keys.push(Key::Net(*n));
        }
        nets.insert(0, 0);
        let n = keys.len() - 1;
        let mut b = Builder {
            parent: (0..=n as u32).collect(),
            c: Circuit {
                netlist: netlist.clone(),
                n,
                keys,
                is_node: vec![true; n + 1],
                net_unknown: nets,
                devices: Vec::new(),
                index: HashMap::new(),
                conductors: Vec::new(),
                held: Vec::new(),
                id: unique(),
                variable: Vec::new(),
                capacitors: Vec::new(),
                inductors: Vec::new(),
                resonators: Vec::new(),
                vsources: Vec::new(),
                isources: Vec::new(),
                gains: Vec::new(),
                nonlinear: Vec::new(),
                banks: Vec::new(),
                singles: Vec::new(),
                latches: Vec::new(),
                timers: Vec::new(),
                digital: false,
                noise: Vec::new(),
                nflicker: 0,
                taps: Vec::new(),
                smooth: Vec::new(),
                defaults: Vec::new(),
                stray: Vec::new(),
                spread,
                entries: Vec::new(),
                linear_entries: 0,
                q_tolerance: Vec::new(),
                q_scale: Vec::new(),
                nq: 0,
                nlim: 0,
                naux: 0,
                npar: 0,
                ncur: 0,
                tangents: 0,
                state_count: 0,
                terminal_count: 0,
                warnings: Vec::new(),
                failed: Vec::new(),
                generation: 0,
            },
            params: Vec::new(),
            dev: DeviceInfoDraft::default(),
            locals: 0,
            port_index,
            reference: Vec::new(),
            pin_taps: Vec::new(),
            transistors: Vec::new(),
        };
        for (d, (spec, params)) in netlist.devices.iter().zip(resolved) {
            b.device(d, spec, params, failed.get(&d.id));
        }
        Ok(b.finish())
    }

    /// Adds the linearised currents of all nonlinear parts to the matrix.
    pub(crate) fn evaluate(&self, ctx: &mut EvalCtx) {
        for b in &self.banks {
            b.eval(ctx);
        }
        for &i in &self.singles {
            self.nonlinear[i].eval(ctx);
        }
    }

    /// Records charges and currents of all nonlinear parts at an accepted
    /// solution, and adds the heat they produce, times `weight`, to `energy`.
    pub(crate) fn commit(&self, ctx: &mut CommitCtx, weight: f64, energy: &mut [f64]) {
        for b in &self.banks {
            b.commit(ctx, weight, energy);
        }
        for &i in &self.singles {
            let d = &self.nonlinear[i];
            energy[d.bases().device] += d.commit(ctx) * weight;
        }
    }

    /// What a live parameter set to `value` really is on this part.
    pub(crate) fn actual(&self, slot: usize, value: f64) -> f64 {
        let (factor, offset) = self.stray[slot];
        value * factor + offset
    }

    pub(crate) fn view<'a>(&'a self, s: &'a State) -> View<'a> {
        View { s, c: self }
    }

    /// Nets and devices around an unknown, for error messages.
    pub(crate) fn locate(&self, unknown: u32) -> (Vec<Net>, Vec<String>) {
        match &self.keys[unknown as usize] {
            Key::Net(n) => {
                let devices = self
                    .devices
                    .iter()
                    .filter(|d| d.nets.contains(n))
                    .map(|d| d.id.clone())
                    .collect();
                (vec![*n], devices)
            }
            Key::Local(id, _) => {
                let nets = self.netlist.device(id).map(|d| d.nets.clone()).unwrap_or_default();
                (nets, vec![id.clone()])
            }
        }
    }
}

fn resolve(d: &crate::netlist::Device) -> Result<(&'static ModelSpec, Vec<f64>), EngineError> {
    let device = || d.id.clone();
    let spec = crate::models::find(&d.model)
        .ok_or_else(|| EngineError::UnknownModel { device: device(), model: d.model.clone() })?;
    if d.nets.len() != spec.terminals.len() {
        return Err(EngineError::WrongTerminalCount {
            device: device(),
            expected: spec.terminals.len(),
            given: d.nets.len(),
        });
    }
    let mut values: Vec<f64> = spec.params.iter().map(|p| p.default).collect();
    if let Some(name) = &d.preset {
        let preset = spec.preset(name).ok_or_else(|| EngineError::UnknownPreset {
            device: device(),
            model: d.model.clone(),
            preset: name.clone(),
        })?;
        for (k, v) in preset.params {
            let i = spec.param_index(k).expect("presets are tested against their model");
            values[i] = *v;
        }
    }
    for (k, v) in &d.params {
        let i = check_param(&d.id, spec, k, v.number())?;
        values[i] = v.number();
    }
    Ok((spec, values))
}

impl Circuit {
    /// Whether this is the given circuit, with its parameters at `values`.
    pub(crate) fn is(&self, netlist: &Netlist, values: &[f64]) -> bool {
        netlist.devices.len() == self.devices.len()
            && netlist.devices.iter().all(|d| {
                let Some(info) = self.index.get(&d.id).map(|&i| &self.devices[i]) else {
                    return false;
                };
                info.nets == d.nets
                    && resolve(d).is_ok_and(|(spec, wanted)| {
                        spec.name == info.spec.name && values[info.ctl..].starts_with(&wanted)
                    })
            })
    }
}

/// Factor and offset by which parameter `i` of a part strays. Depends only on
/// the part's name, the parameter and the draw, so a part stays the same when
/// something else in the circuit changes.
fn stray(id: &str, spec: &ModelSpec, params: &[f64], i: usize, draw: u64) -> (f64, f64) {
    let p = &spec.params[i];
    let limit = |name: &str| spec.param_index(name).map_or(0.0, |k| params[k]);
    let luck = || {
        let h = noise::hash(noise::seed(id) ^ noise::seed(p.name).rotate_left(32), draw);
        // Two standard deviations to the limit, where parts are sorted out.
        (0.5 * noise::bell(h)).clamp(-1.0, 1.0)
    };
    match p.spread {
        Spread::None => (1.0, 0.0),
        Spread::Relative(r) => ((1.0 + r).powf(luck()), 0.0),
        Spread::Percent(name) => (1.0 + limit(name) / 100.0 * luck(), 0.0),
        Spread::Within(name) => (1.0, limit(name) * luck()),
    }
}

pub(crate) fn check_param(
    id: &str,
    spec: &ModelSpec,
    name: &str,
    value: f64,
) -> Result<usize, EngineError> {
    let i = spec.param_index(name).ok_or_else(|| EngineError::UnknownParameter {
        device: id.into(),
        parameter: name.into(),
    })?;
    let p = &spec.params[i];
    if !(p.min..=p.max).contains(&value) {
        return Err(EngineError::ParameterOutOfRange {
            device: id.into(),
            parameter: name.into(),
            value,
            min: p.min,
            max: p.max,
        });
    }
    Ok(i)
}

impl Builder<'_> {
    fn device(
        &mut self,
        d: &crate::netlist::Device,
        spec: &'static ModelSpec,
        params: Vec<f64>,
        failed: Option<&Failed>,
    ) {
        let index = self.c.devices.len();
        self.dev.index = index;
        self.locals = 0;
        let ctl = self.c.defaults.len();
        self.c.defaults.extend(&params);
        let stray: Vec<(f64, f64)> = match self.c.spread {
            Some(draw) => (0..params.len()).map(|i| stray(&d.id, spec, &params, i, draw)).collect(),
            None => vec![(1.0, 0.0); params.len()],
        };
        let params = params.iter().zip(&stray).map(|(p, s)| p * s.0 + s.1).collect();
        self.c.stray.extend(stray);
        for (i, p) in spec.params.iter().enumerate() {
            if p.change == Change::Smooth {
                self.c.smooth.push(ctl + i);
            }
        }
        self.params = params;
        let pins: Vec<u32> = d.nets.iter().map(|n| self.c.net_unknown[n]).collect();
        self.pin_taps = vec![Vec::new(); pins.len()];
        let c = &mut self.c;
        c.index.insert(d.id.clone(), index);
        c.failed.push(failed.is_some());
        c.devices.push(DeviceInfo {
            id: d.id.clone(),
            spec,
            ctl,
            aux: (c.naux, 0),
            q: (c.nq, 0),
            lim: (c.nlim, 0),
            cur: (c.ncur, 0),
            noise: (c.noise.len(), 0),
            flicker: (c.nflicker, 0),
            taps: Vec::new(),
            pins,
            nets: d.nets.clone(),
            first_state: c.state_count,
            first_terminal: c.terminal_count,
            states: spec.states.iter().map(|_| None).collect(),
            thermal: Thermal::Body { r_jc: 1.0, tau_j: 0.01, r_ca: 50.0, tau_c: 10.0 },
            ratings: Vec::new(),
            shorts: Vec::new(),
            port_out: None,
        });
        c.state_count += spec.state_count();
        c.terminal_count += spec.terminals.len();
        if let Some(f) = failed {
            self.info().shorts.clone_from(&f.shorts);
            for &(a, b, r) in &f.shorts {
                let (a, b) = (self.pin(a as usize), self.pin(b as usize));
                self.r(a, b, r);
            }
        } else {
            (spec.build)(self);
        }
        let c = &mut self.c;
        for taps in self.pin_taps.drain(..) {
            let start = c.taps.len();
            c.taps.extend(taps);
            c.devices[index].taps.push((start, c.taps.len()));
        }
        let (naux, nq, nlim, ncur) = (c.naux, c.nq, c.nlim, c.ncur);
        let (noise, flicker) = (c.noise.len(), c.nflicker);
        let d = &mut c.devices[index];
        d.aux.1 = naux;
        d.q.1 = nq;
        d.lim.1 = nlim;
        d.cur.1 = ncur;
        d.noise.1 = noise;
        d.flicker.1 = flicker;
    }

    fn root(&mut self, mut u: u32) -> u32 {
        while self.parent[u as usize] != u {
            self.parent[u as usize] = self.parent[self.parent[u as usize] as usize];
            u = self.parent[u as usize];
        }
        u
    }
    fn join(&mut self, a: u32, b: u32) {
        if !(self.c.is_node[a as usize] && self.c.is_node[b as usize]) {
            return;
        }
        let (a, b) = (self.root(a), self.root(b));
        // Keep ground as the root of whatever it belongs to.
        if a < b {
            self.parent[b as usize] = a;
        } else {
            self.parent[a as usize] = b;
        }
    }
    fn element(&mut self, a: Nd, b: Nd, flow: Flow) {
        self.join(a.u, b.u);
        if a.pin != NO_PIN {
            self.pin_taps[a.pin as usize].push(Tap { flow, sign: 1.0 });
        }
        if b.pin != NO_PIN {
            self.pin_taps[b.pin as usize].push(Tap { flow, sign: -1.0 });
        }
    }
    fn new_unknown(&mut self, node: bool) -> u32 {
        self.c.n += 1;
        self.locals += 1;
        let id = self.c.devices[self.dev.index].id.clone();
        self.c.keys.push(Key::Local(id, self.locals));
        self.c.is_node.push(node);
        self.parent.push(self.c.n as u32);
        self.c.n as u32
    }
    fn info(&mut self) -> &mut DeviceInfo {
        let i = self.dev.index;
        &mut self.c.devices[i]
    }

    // --- What models use ---

    /// The value of a parameter.
    pub fn p(&self, name: &str) -> f64 {
        self.params[self.local(name)]
    }
    fn local(&self, name: &str) -> usize {
        let spec = self.c.devices[self.dev.index].spec;
        spec.param_index(name).unwrap_or_else(|| panic!("{} has no parameter {name}", spec.name))
    }
    /// Position of a parameter among the device's own parameters.
    pub fn slot(&self, name: &str) -> usize {
        self.local(name)
    }
    /// Position of a parameter in the live parameter array.
    pub fn live(&self, name: &str) -> usize {
        self.c.devices[self.dev.index].ctl + self.local(name)
    }
    pub fn device_index(&self) -> usize {
        self.dev.index
    }
    pub fn pin(&mut self, i: usize) -> Nd {
        let u = self.info().pins[i];
        Nd { u, pin: i as u8 }
    }
    /// An internal node.
    pub fn node(&mut self) -> Nd {
        Nd::unknown(self.new_unknown(true))
    }
    /// An internal unknown that is not a voltage.
    pub fn quantity(&mut self) -> Nd {
        Nd::unknown(self.new_unknown(false))
    }
    /// An internal node behind a series resistor, or `a` itself if it is zero.
    pub fn behind(&mut self, a: Nd, r: f64) -> Nd {
        if r <= 0.0 {
            return a;
        }
        let n = self.node();
        self.r(a, n, r);
        n
    }
    pub fn r(&mut self, a: Nd, b: Nd, ohms: f64) {
        let index = self.c.conductors.len();
        let abstracted = self.dev.abstracted;
        let device = if abstracted { usize::MAX } else { self.dev.index };
        self.c.conductors.push(Conductor {
            a: a.u,
            b: b.u,
            g: 1.0 / ohms.max(1e-6),
            emf: 0.0,
            device,
        });
        self.element(a, b, Flow::Conductor(index));
        if !abstracted && noise::AUDIBLE.contains(&ohms) {
            self.noise_between(a, b, Density::Conductor { index, device }, 0.0);
        }
    }
    /// Runs `f`; resistors it adds stand for something that neither heats up nor
    /// makes noise.
    pub fn abstracted(&mut self, f: impl FnOnce(&mut Self)) {
        self.dev.abstracted = true;
        f(self);
        self.dev.abstracted = false;
    }
    fn noise_between(&mut self, a: Nd, b: Nd, density: Density, corner: f64) {
        let i = self.noise_source(Place::Between(a.u, b.u), density, corner);
        self.element(a, b, Flow::Noise(i));
    }
    fn noise_source(&mut self, place: Place, density: Density, corner: f64) -> usize {
        let c = &mut self.c;
        let flicker = (corner > 0.0).then(|| {
            c.nflicker += noise::SLOW;
            (corner, c.nflicker - noise::SLOW)
        });
        let d = &c.devices[self.dev.index];
        // Sources of one part differ in bits that the source itself leaves alone.
        let seed = noise::seed(&d.id).wrapping_add(8 * (c.noise.len() - d.noise.0) as u64) & !7;
        c.noise.push(Source { place, density, flicker, seed });
        c.noise.len() - 1
    }
    /// A noise current from `a` to `b` of the given power density in A²/Hz.
    /// Below `corner` hertz (0 for none) it rises as 1/f.
    pub fn noise(
        &mut self,
        a: Nd,
        b: Nd,
        corner: f64,
        density: impl Fn(&View) -> f64 + Send + Sync + 'static,
    ) {
        self.noise_between(a, b, Density::Measured(Box::new(density)), corner);
    }
    /// A conductance that depends on parameters, latched states or temperature.
    pub fn g_var(&mut self, a: Nd, b: Nd, g: impl Fn(&View) -> f64 + Send + Sync + 'static) {
        self.r(a, b, 1.0);
        let i = self.c.conductors.len() - 1;
        self.c.variable.push((i, Box::new(g)));
    }
    /// Like [`Builder::g_var`], for contacts and outputs whose noise does not matter.
    pub fn contact(&mut self, a: Nd, b: Nd, g: impl Fn(&View) -> f64 + Send + Sync + 'static) {
        let index = self.open(a, b, 0.0);
        self.c.variable.push((index, Box::new(g)));
    }
    fn open(&mut self, a: Nd, b: Nd, emf: f64) -> usize {
        let index = self.c.conductors.len();
        let device = self.dev.index;
        self.c.conductors.push(Conductor { a: a.u, b: b.u, g: 0.0, emf, device });
        self.element(a, b, Flow::Conductor(index));
        index
    }
    /// A contact that depends on nothing but the latched states of this part,
    /// so that it costs nothing while those stay as they are. Current from `a`
    /// to `b` first has to overcome `emf` volts.
    pub fn held(
        &mut self,
        a: Nd,
        b: Nd,
        emf: f64,
        g: impl Fn(&Held) -> f64 + Send + Sync + 'static,
    ) {
        let conductor = self.open(a, b, emf);
        self.held_group().contacts.push(HeldContact { conductor, conductance: Box::new(g) });
    }
    /// Like [`Builder::held`] with no voltage to overcome, following the tick too.
    pub fn held_ticking(&mut self, a: Nd, b: Nd, g: impl Fn(&Held) -> f64 + Send + Sync + 'static) {
        self.held(a, b, 0.0, g);
        self.held_group().ticks = true;
    }
    fn held_group(&mut self) -> &mut HeldGroup {
        let device = self.dev.index;
        let held = &mut self.c.held;
        if held.last().is_none_or(|g| g.device != device) {
            held.push(HeldGroup { device, ticks: false, contacts: Vec::new() });
        }
        held.last_mut().expect("just added")
    }
    pub fn c(&mut self, a: Nd, b: Nd, farads: f64) {
        if farads > 0.0 {
            self.capacitance(a, b, farads);
        }
    }
    /// Like [`Builder::c`], returning the position of its stored charge.
    pub fn capacitance(&mut self, a: Nd, b: Nd, farads: f64) -> usize {
        let q = self.store(farads * 1e-5, farads);
        let i = self.c.capacitors.len();
        self.c.capacitors.push(Capacitor { a: a.u, b: b.u, c: farads, q });
        self.element(a, b, Flow::Capacitor(i));
        q
    }
    fn store(&mut self, tolerance: f64, scale: f64) -> usize {
        self.c.q_tolerance.push(tolerance);
        self.c.q_scale.push(scale);
        self.c.nq += 1;
        self.c.nq - 1
    }
    /// An inductor with series resistance.
    pub fn l(&mut self, a: Nd, b: Nd, henries: f64, r: f64) -> Coil {
        let current = self.quantity();
        let q = self.store(henries.max(1e-9) * 1e-7 + 1e-10, henries.max(1e-15));
        let index = self.c.inductors.len();
        let device = self.dev.index;
        self.c.inductors.push(Inductor {
            a: a.u,
            b: b.u,
            branch: current.u,
            r,
            q,
            device,
            flux: vec![(current.u, henries)],
        });
        self.element(a, b, Flow::Branch(current.u));
        if noise::AUDIBLE.contains(&r) {
            let density = Density::Measured(Box::new(move |v| noise::thermal(r, v.s.tc[device])));
            self.noise_source(Place::Branch(current.u), density, 0.0);
        }
        Coil { index, current, q }
    }
    /// A coil, a capacitor and a resistor in series that swing with next to no losses, as the
    /// quartz of a crystal does. Returns its position in the circuit's list.
    pub fn resonator(&mut self, a: Nd, b: Nd, henries: f64, farads: f64, r: f64) -> usize {
        let (aux, device) = (self.aux(3), self.dev.index);
        let i = self.c.resonators.len();
        self.c.resonators.push(Resonator { a: a.u, b: b.u, r, l: henries, c: farads, aux, device });
        self.element(a, b, Flow::Resonator(i));
        i
    }
    /// Adds `coefficient × unknown` to a coil's flux.
    pub fn link(&mut self, coil: Coil, unknown: Nd, coefficient: f64) {
        self.c.inductors[coil.index].flux.push((unknown.u, coefficient));
        // Shared flux is part of the energy that a part swap has to keep as is.
        self.c.q_scale[coil.q] = 1.0;
    }
    /// A voltage source from `a` (positive) to `b`, returning its current
    /// (into `a`) as an unknown.
    pub fn v(&mut self, a: Nd, b: Nd, r: f64, wave: Wave) -> Nd {
        let i = self.quantity();
        let device = self.dev.index;
        let r = r.max(1e-6);
        self.c.vsources.push(VoltageSource { a: a.u, b: b.u, branch: i.u, r, wave, device });
        self.element(a, b, Flow::Branch(i.u));
        self.reference.push(b.u);
        i
    }
    /// A current source driving current from `a` through itself to `b`.
    pub fn i(&mut self, a: Nd, b: Nd, wave: Wave) {
        let i = self.c.isources.len();
        self.c.isources.push(CurrentSource { a: a.u, b: b.u, wave });
        self.element(a, b, Flow::Source(i));
    }
    /// Current `g × (p - m)` from `a` to `b`.
    pub fn gain(&mut self, a: Nd, b: Nd, p: Nd, m: Nd, g: f64) {
        let i = self.c.gains.len();
        self.c.gains.push(Gain { a: a.u, b: b.u, p: p.u, m: m.u, g });
        self.element(a, b, Flow::Gain(i));
    }
    /// Wires up a set of nonlinear equations.
    pub fn nonlinear<E: Equations<K, M>, const K: usize, const M: usize>(
        &mut self,
        eq: E,
        sign: f64,
        controls: [(Nd, Nd); K],
        branches: [(Nd, Nd); M],
        heats: [bool; M],
    ) -> Unit {
        let q = self.c.nq;
        for m in 0..M {
            // Charges of junctions and the like are picofarads at volts.
            let is_flux = !self.c.is_node[branches[m].0.u as usize];
            self.store(if is_flux { 1e-7 } else { 1e-15 }, 1.0);
        }
        let info = &self.c.devices[self.dev.index];
        let bases = Bases {
            entry: 0,
            q,
            lim: self.c.nlim,
            par: self.c.npar,
            cur: self.c.ncur,
            ctl: info.ctl,
            aux: info.aux.0,
            tangent: self.c.tangents,
            device: self.dev.index,
        };
        self.c.nlim += K;
        self.c.npar += E::DERIVED;
        self.c.ncur += M;
        self.c.tangents += M * (2 + 2 * K);
        for (m, (a, b)) in branches.iter().enumerate() {
            self.element(*a, *b, Flow::Device(bases.cur + m));
        }
        let ends = |p: (Nd, Nd)| (p.0.u, p.1.u);
        self.c.nonlinear.push(Box::new(Instance {
            eq,
            bases,
            sign,
            controls: controls.map(ends),
            branches: branches.map(ends),
            heats,
        }));
        Unit { cur: bases.cur, q: bases.q }
    }
    /// A bipolar transistor: collector, base, emitter.
    pub fn transistor(&mut self, model: Bjt, sign: f64, c: Nd, b: Nd, e: Nd) -> Unit {
        let seat =
            Seat { bases: Bases::default(), sign, nodes: [c.u, b.u, e.u], model: model.clone() };
        self.transistors.push((self.c.nonlinear.len(), seat));
        self.nonlinear(model, sign, [(b, e), (b, c)], [(c, e), (b, e), (b, c)], [true; 3])
    }
    /// Shot noise of collector and base current, for a [`Builder::transistor`].
    pub fn transistor_noise(&mut self, unit: Unit, c: Nd, b: Nd, e: Nd, corner: f64) {
        self.noise(c, e, 0.0, move |v| noise::shot(v.s.cur[unit.cur]));
        self.noise(b, e, corner, move |v| noise::shot(v.s.cur[unit.cur + 1]));
    }
    /// Reserves latched states and returns the index of the first.
    pub fn aux(&mut self, count: usize) -> usize {
        self.c.naux += count;
        self.c.naux - count
    }
    /// Checked after every step with unknowns, live parameters and latched
    /// states.
    pub fn latch(
        &mut self,
        f: impl Fn(&[f64], &[f64], &mut [f64]) -> bool + Send + Sync + 'static,
    ) {
        self.c.latches.push(Box::new(f));
    }
    pub fn timer(&mut self, timer: impl Timer + 'static) {
        self.c.timers.push(Box::new(timer));
    }
    /// Declares that this part reacts to edges.
    pub fn digital(&mut self) {
        self.c.digital = true;
    }
    /// The terminals this part has.
    pub fn terminals(&self) -> &'static [crate::spec::Terminal] {
        self.c.devices[self.dev.index].spec.terminals
    }
    /// A number that belongs to this part alone.
    pub fn seed(&self) -> u64 {
        noise::seed(&self.c.devices[self.dev.index].id)
    }
    /// Whether a part of this model is connected to a terminal.
    pub fn meets(&self, terminal: usize, model: &str) -> bool {
        let net = self.c.devices[self.dev.index].nets[terminal];
        net != crate::netlist::GROUND
            && self.c.netlist.devices.iter().any(|d| d.model == model && d.nets.contains(&net))
    }
    /// Whether nothing that has a voltage of its own is connected to a terminal.
    pub fn floats(&self, terminal: usize) -> bool {
        let net = self.c.devices[self.dev.index].nets[terminal];
        net != crate::netlist::GROUND
            && self.c.netlist.devices.iter().all(|d| {
                d.nets.iter().enumerate().filter(|&(_, n)| *n == net).all(|(i, _)| {
                    crate::models::find(&d.model)
                        .is_some_and(|s| s.terminals[i].role == crate::spec::Role::Input)
                })
            })
    }
    /// Number of the audio input this device reads.
    pub fn input_port(&mut self) -> usize {
        let id = self.info().id.clone();
        (self.port_index)(&id)
    }
    pub fn output_port(&mut self, f: impl Fn(&View) -> f64 + Send + Sync + 'static) {
        self.info().port_out = Some(Box::new(f));
    }
    pub fn state(&mut self, name: &str, f: impl Fn(&View) -> f64 + Send + Sync + 'static) {
        let d = self.info();
        let i = d
            .spec
            .states
            .iter()
            .position(|s| s.name == name)
            .unwrap_or_else(|| panic!("{} has no state {name}", d.spec.name));
        d.states[i] = Some(Box::new(f));
    }
    /// Junction-to-ambient heat path with typical time constants, and the
    /// temperature the part survives.
    pub fn heat_path(&mut self, r_jc: f64, tau_j: f64, r_ca: f64, tau_c: f64, t_max: f64) {
        self.info().thermal = Thermal::Body { r_jc, tau_j, r_ca, tau_c };
        self.heat_rating(t_max);
    }
    pub(crate) fn filament(&mut self, p_hot: f64, t_hot: f64, capacity: f64, t_max: f64) {
        self.info().thermal = Thermal::Filament { p_hot, t_hot, capacity };
        self.heat_rating(t_max);
    }
    /// A limit of 0 means heat does not matter to this part.
    fn heat_rating(&mut self, limit: f64) {
        if limit <= 0.0 {
            return;
        }
        let d = self.dev.index;
        let measure: Read = Box::new(move |v| v.s.tj[d]);
        self.info().ratings.push(Rating {
            cause: Cause::Overheated,
            rated: limit,
            limit,
            measure,
            law: Law::Heat,
        });
    }
    /// A rating on some measured quantity. A limit of 0 means unlimited.
    pub fn rating(
        &mut self,
        cause: Cause,
        limit: f64,
        measure: impl Fn(&View) -> f64 + Send + Sync + 'static,
    ) {
        if limit > 0.0 {
            let law = Law::Level { margin: 1.15, tau: 0.5 };
            let measure = Box::new(measure);
            self.info().ratings.push(Rating { cause, rated: limit, limit, measure, law });
        }
    }
    /// A rating for lasting use, on a quantity that breaks the part at once only at `surge` times
    /// as much.
    pub fn surge_rating(
        &mut self,
        cause: Cause,
        rated: f64,
        surge: f64,
        measure: impl Fn(&View) -> f64 + Send + Sync + 'static,
    ) {
        if rated > 0.0 {
            self.rating(cause, rated * surge, measure);
            self.info().ratings.last_mut().expect("just added").rated = rated;
        }
    }
    /// A rating that parts exceed for a while without harm.
    pub fn lenient_rating(
        &mut self,
        cause: Cause,
        limit: f64,
        margin: f64,
        measure: impl Fn(&View) -> f64 + Send + Sync + 'static,
    ) {
        if limit > 0.0 {
            let law = Law::Level { margin, tau: 2.0 };
            let measure = Box::new(measure);
            self.info().ratings.push(Rating { cause, rated: limit, limit, measure, law });
        }
    }
    pub fn fuse_rating(
        &mut self,
        limit: f64,
        tau: f64,
        measure: impl Fn(&View) -> f64 + Send + Sync + 'static,
    ) {
        if limit > 0.0 {
            self.info().ratings.push(Rating {
                cause: Cause::Blown,
                rated: limit,
                limit,
                measure: Box::new(measure),
                law: Law::Fuse { tau },
            });
        }
    }
    /// Which terminals end up joined when this part dies. Without a call to
    /// this, it fails open.
    pub fn fails_short(&mut self, a: usize, b: usize, ohms: f64) {
        self.info().shorts.push((a as u8, b as u8, ohms));
    }

    fn finish(mut self) -> Circuit {
        // Unknowns read or driven by the same device share a reference.
        let links: Vec<_> = self.c.nonlinear.iter().flat_map(|d| d.links()).collect();
        for (a, b) in links {
            self.join(a, b);
        }
        self.tie_islands();
        let c = &mut self.c;
        let mut e = Vec::new();
        for g in &c.conductors {
            e.extend([(g.a, g.a), (g.b, g.b), (g.a, g.b), (g.b, g.a)]);
        }
        for g in &c.capacitors {
            e.extend([(g.a, g.a), (g.b, g.b), (g.a, g.b), (g.b, g.a)]);
        }
        for l in &c.inductors {
            let k = l.branch;
            e.extend([(l.a, k), (l.b, k), (k, l.a), (k, l.b), (k, k)]);
            e.extend(l.flux.iter().map(|&(u, _)| (k, u)));
        }
        for v in &c.vsources {
            let k = v.branch;
            e.extend([(v.a, k), (v.b, k), (k, v.a), (k, v.b), (k, k)]);
        }
        for g in &c.gains {
            e.extend([(g.a, g.p), (g.a, g.m), (g.b, g.p), (g.b, g.m)]);
        }
        e.extend((1..=c.n as u32).map(|u| (u, u)));
        c.linear_entries = e.len();
        for d in &mut c.nonlinear {
            d.set_entry(e.len() - c.linear_entries);
            e.extend(d.pattern());
        }
        c.entries = e;
        let mut alone = vec![true; c.nonlinear.len()];
        for group in self.transistors.chunks(bank::WIDTH).filter(|g| g.len() > 1) {
            let seats: Vec<Seat> = group
                .iter()
                .map(|(i, s)| Seat { bases: *c.nonlinear[*i].bases(), ..s.clone() })
                .collect();
            c.banks.push(Bank::new(&seats, c.tangents));
            c.tangents += bank::TANGENTS;
            for (i, _) in group {
                alone[*i] = false;
            }
        }
        c.singles = (0..alone.len()).filter(|&i| alone[i]).collect();
        self.c
    }

    /// Gives every part of the circuit without a path to ground a reference.
    fn tie_islands(&mut self) {
        let n = self.c.n as u32;
        let mut islands: BTreeMap<u32, Vec<u32>> = BTreeMap::new();
        for u in 1..=n {
            if self.c.is_node[u as usize] {
                let r = self.root(u);
                if r != 0 {
                    islands.entry(r).or_default().push(u);
                }
            }
        }
        for members in islands.into_values() {
            let net_of = |u: u32| match self.c.keys[u as usize] {
                Key::Net(n) => Some(n),
                Key::Local(..) => None,
            };
            let nets: Vec<Net> = members.iter().filter_map(|&u| net_of(u)).collect();
            // Prefer the negative side of a source, as one would on the bench.
            let tie = self
                .reference
                .iter()
                .copied()
                .find(|&u| members.contains(&u) && net_of(u).is_some())
                .unwrap_or(members[0]);
            self.c.conductors.push(Conductor {
                a: tie,
                b: 0,
                g: TIE,
                emf: 0.0,
                device: usize::MAX,
            });
            // A lone net with one terminal is just an unconnected leg.
            if let (true, Some(reference)) = (nets.len() > 1, net_of(tie)) {
                self.c.warnings.push(Warning::NoGround { nets, reference });
            }
        }
    }
}

/// Descriptions of one device's place in the reading arrays.
#[derive(Clone, Debug, Serialize)]
pub struct DeviceLayout {
    pub id: String,
    pub model: &'static str,
    /// Position of terminal 0 in the terminal currents.
    pub first_terminal: usize,
    pub terminals: usize,
    /// Position of the first state in the device states.
    pub first_state: usize,
    /// Names of the states, in order.
    pub states: Vec<&'static str>,
}

/// The order of values in every bulk reading.
#[derive(Clone, Debug, Serialize)]
pub struct Layout {
    pub nets: Vec<Net>,
    pub devices: Vec<DeviceLayout>,
    pub terminal_count: usize,
    pub state_count: usize,
}

impl Circuit {
    pub fn layout(&self) -> Layout {
        Layout {
            nets: self.net_unknown.keys().copied().collect(),
            devices: self
                .devices
                .iter()
                .map(|d| DeviceLayout {
                    id: d.id.clone(),
                    model: d.spec.name,
                    first_terminal: d.first_terminal,
                    terminals: d.spec.terminals.len(),
                    first_state: d.first_state,
                    states: COMMON_STATES.iter().chain(d.spec.states).map(|s| s.name).collect(),
                })
                .collect(),
            terminal_count: self.terminal_count,
            state_count: self.state_count,
        }
    }
}

impl Builder<'_> {
    /// Marks a node as a natural 0 V point, should the circuit lack a ground.
    pub fn prefer_reference(&mut self, n: Nd) {
        self.reference.push(n.u);
    }
}
