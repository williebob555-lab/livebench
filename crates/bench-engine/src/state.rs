//! Everything that changes while a circuit runs.
//!
//! A step is a pure function of this state and of the recorded inputs. Copying
//! it is all it takes to come back later and get bit-identical results.

use crate::circuit::{Cause, Circuit};
use crate::devices::KELVIN;
use crate::lu::Plan;
use crate::solver::Tolerances;
use serde::Serialize;
use std::collections::HashMap;
use std::sync::Arc;

/// Why and how a device failed.
#[derive(Clone, Debug, PartialEq, Serialize)]
pub struct Failure {
    pub device: String,
    pub cause: Cause,
    pub time: f64,
    /// The measured quantity and its limit, in the unit of the rating.
    pub value: f64,
    pub limit: f64,
    /// What the part is rated for in lasting use. Short surges may go beyond it, up to `limit`.
    pub rated: f64,
    /// Heat it was producing, in watts.
    pub power: f64,
}

#[derive(Clone)]
pub struct State {
    pub(crate) circuit: Arc<Circuit>,
    /// Elimination order. Part of the state because it affects rounding.
    pub(crate) plan: Arc<Plan>,
    /// Accepted steps since the start.
    pub step: u64,
    /// Start of the current time grid, position on it, and its spacing.
    pub(crate) grid_start: f64,
    pub(crate) grid_index: u64,
    /// Position within the grid interval, 0 to 1.
    pub(crate) fraction: f64,
    pub(crate) dt: f64,
    /// Current step is `dt / 2^level`.
    pub(crate) level: u32,
    /// Set after a jump: the next step must not trust derivatives.
    pub(crate) restart: bool,
    pub(crate) tolerances: Tolerances,
    /// Whether abuse destroys parts.
    pub(crate) fragile: bool,
    /// Room temperature in °C, and whether parts warm up above it.
    pub(crate) ambient: f64,
    pub(crate) heating: bool,
    /// Whether parts make noise, and the number of the last noise value drawn.
    pub(crate) noise: bool,
    pub(crate) knot: u64,
    /// How many recorded changes this state already includes.
    pub(crate) changes: usize,

    pub(crate) x: Vec<f64>,
    /// Slope of `x` over the last step, to predict the next.
    pub(crate) slope: Vec<f64>,
    pub(crate) q: Vec<f64>,
    pub(crate) iq: Vec<f64>,
    pub(crate) lim: Vec<f64>,
    pub(crate) cur: Vec<f64>,
    pub(crate) src: Vec<f64>,
    pub(crate) g: Vec<f64>,
    pub(crate) ctl: Vec<f64>,
    pub(crate) target: Vec<f64>,
    pub(crate) aux: Vec<f64>,
    pub(crate) par: Vec<f64>,
    /// Per noise source: root of its power density, and the values it moves
    /// between. Then the slow components of all sources with 1/f noise.
    pub(crate) hiss_level: Vec<f64>,
    pub(crate) hiss_from: Vec<f64>,
    pub(crate) hiss_to: Vec<f64>,
    pub(crate) flicker: Vec<f64>,

    /// Per device: joules turned into heat so far, what the grid interval added,
    /// the running average of the power,
    /// inner and body temperature in °C, temperature the equations were last
    /// derived for, stress and damage.
    pub(crate) work: Vec<f64>,
    pub(crate) energy: Vec<f64>,
    pub(crate) heat: Vec<f64>,
    pub(crate) tj: Vec<f64>,
    pub(crate) tc: Vec<f64>,
    pub(crate) derived_at: Vec<f64>,
    pub(crate) stress: Vec<f64>,
    pub(crate) damage: Vec<f64>,
    pub(crate) failures: Arc<Vec<Failure>>,
}

/// Lists the vectors of a state once, for copying and for measuring.
macro_rules! each_vector {
    ($do:ident) => {
        $do!(
            x, slope, q, iq, lim, cur, src, g, ctl, target, aux, par, work, energy, heat, tj, tc,
            derived_at, stress, damage, hiss_level, hiss_from, hiss_to, flicker
        )
    };
}

impl State {
    pub fn time(&self) -> f64 {
        self.grid_start + (self.grid_index as f64 + self.fraction) * self.dt
    }

    pub(crate) fn grid_time(&self) -> f64 {
        self.grid_start + self.grid_index as f64 * self.dt
    }

    /// Bytes this state takes.
    pub(crate) fn size(&self) -> usize {
        macro_rules! sum {
            ($($f:ident),*) => { 0 $(+ self.$f.len())* };
        }
        std::mem::size_of::<State>() + 8 * each_vector!(sum)
    }

    /// Copies without allocating when the circuit is the same.
    pub(crate) fn copy_from(&mut self, o: &State) {
        macro_rules! copy {
            ($($f:ident),*) => { $(self.$f.clone_from(&o.$f);)* };
        }
        each_vector!(copy);
        if !Arc::ptr_eq(&self.circuit, &o.circuit) {
            self.circuit = Arc::clone(&o.circuit);
        }
        if !Arc::ptr_eq(&self.plan, &o.plan) {
            self.plan = Arc::clone(&o.plan);
        }
        if !Arc::ptr_eq(&self.failures, &o.failures) {
            self.failures = Arc::clone(&o.failures);
        }
        self.step = o.step;
        self.grid_start = o.grid_start;
        self.grid_index = o.grid_index;
        self.fraction = o.fraction;
        self.dt = o.dt;
        self.level = o.level;
        self.restart = o.restart;
        self.tolerances = o.tolerances;
        self.fragile = o.fragile;
        self.ambient = o.ambient;
        self.heating = o.heating;
        self.noise = o.noise;
        self.knot = o.knot;
        self.changes = o.changes;
    }

    /// Whether every number is bit-for-bit the same.
    pub fn identical(&self, o: &State) -> bool {
        let same = |a: &[f64], b: &[f64]| {
            a.len() == b.len() && a.iter().zip(b).all(|(x, y)| x.to_bits() == y.to_bits())
        };
        macro_rules! compare {
            ($($f:ident),*) => { true $(&& same(&self.$f, &o.$f))* };
        }
        each_vector!(compare)
            && self.step == o.step
            && self.time().to_bits() == o.time().to_bits()
            && self.level == o.level
            && self.restart == o.restart
            && self.knot == o.knot
            && self.failures == o.failures
    }

    /// Everything at rest: no charge, no current, room temperature.
    pub(crate) fn at_rest(
        circuit: Arc<Circuit>,
        config: &crate::sim::Config,
    ) -> Result<State, crate::lu::FactorError> {
        let c = &*circuit;
        let devices = c.devices.len();
        let mut s = State {
            plan: Arc::new(Plan::analyze(0, &[], &[], &[])?),
            step: 0,
            grid_start: 0.0,
            grid_index: 0,
            fraction: 0.0,
            dt: config.max_step,
            level: 0,
            restart: true,
            tolerances: config.tolerances,
            fragile: config.fragile,
            ambient: config.ambient,
            heating: config.heating,
            noise: config.noise,
            knot: 0,
            changes: 0,
            x: vec![0.0; c.n + 1],
            slope: vec![0.0; c.n + 1],
            q: vec![0.0; c.nq],
            iq: vec![0.0; c.nq],
            lim: vec![0.0; c.nlim],
            cur: vec![0.0; c.ncur],
            src: vec![0.0; c.isources.len()],
            g: Vec::new(),
            ctl: (0..c.defaults.len()).map(|i| c.actual(i, c.defaults[i])).collect(),
            target: c.defaults.clone(),
            aux: vec![0.0; c.naux],
            par: vec![0.0; c.npar],
            hiss_level: vec![0.0; c.noise.len()],
            hiss_from: vec![0.0; c.noise.len()],
            hiss_to: vec![0.0; c.noise.len()],
            flicker: vec![0.0; c.nflicker],
            work: vec![0.0; devices],
            energy: vec![0.0; devices],
            heat: vec![0.0; devices],
            tj: vec![config.ambient; devices],
            tc: vec![config.ambient; devices],
            derived_at: vec![config.ambient; devices],
            stress: vec![0.0; devices],
            damage: vec![0.0; devices],
            failures: Arc::new(Vec::new()),
            circuit: Arc::clone(&circuit),
        };
        s.refresh()?;
        Ok(s)
    }

    /// Recomputes what follows from the rest: equations' temperatures,
    /// conductances and the elimination order.
    fn refresh(&mut self) -> Result<(), crate::lu::FactorError> {
        let c = Arc::clone(&self.circuit);
        for n in &c.nonlinear {
            let b = n.bases();
            let size = n.derived();
            if size > 0 {
                n.derive(self.tj[b.device] + KELVIN, &mut self.par[b.par..b.par + size]);
            }
        }
        self.derived_at.clone_from(&self.tj);
        self.g = vec![0.0; c.conductors.len()];
        let mut g = crate::solver::Conductances::default();
        g.update(self);
        self.g = g.values;
        let a = crate::solver::weight(self.dt);
        self.plan = Arc::new(crate::solver::make_plan(&c, self, &self.g, &self.x, &self.lim, a)?);
        Ok(())
    }

    /// Moves on to a changed circuit, keeping what the two have in common.
    pub(crate) fn migrate(&self, circuit: Arc<Circuit>) -> Result<State, crate::lu::FactorError> {
        let old = &*self.circuit;
        let new = &*circuit;
        let mut s = State {
            circuit: Arc::clone(&circuit),
            x: vec![0.0; new.n + 1],
            slope: vec![0.0; new.n + 1],
            q: vec![0.0; new.nq],
            iq: vec![0.0; new.nq],
            lim: vec![0.0; new.nlim],
            cur: vec![0.0; new.ncur],
            src: vec![0.0; new.isources.len()],
            g: Vec::new(),
            ctl: (0..new.defaults.len()).map(|i| new.actual(i, new.defaults[i])).collect(),
            target: new.defaults.clone(),
            aux: vec![0.0; new.naux],
            par: vec![0.0; new.npar],
            hiss_level: vec![0.0; new.noise.len()],
            hiss_from: vec![0.0; new.noise.len()],
            hiss_to: vec![0.0; new.noise.len()],
            flicker: vec![0.0; new.nflicker],
            work: vec![0.0; new.devices.len()],
            energy: vec![0.0; new.devices.len()],
            heat: vec![0.0; new.devices.len()],
            tj: vec![self.ambient; new.devices.len()],
            tc: vec![self.ambient; new.devices.len()],
            derived_at: vec![self.ambient; new.devices.len()],
            stress: vec![0.0; new.devices.len()],
            damage: vec![0.0; new.devices.len()],
            restart: true,
            ..self.clone()
        };
        let places: HashMap<_, _> = old.keys.iter().enumerate().map(|(i, k)| (k, i)).collect();
        for (u, key) in new.keys.iter().enumerate() {
            if let Some(&o) = places.get(key) {
                s.x[u] = self.x[o];
            }
        }
        // Net numbers can mean something else in the new circuit, so voltages follow the
        // terminals of the devices that remain.
        for device in &new.netlist.devices {
            let Some(before) = old.netlist.device(&device.id) else { continue };
            for (net, old_net) in device.nets.iter().zip(&before.nets) {
                // Ground stays at 0 V, whatever is connected to it.
                let u = new.net_unknown[net] as usize;
                if u > 0 {
                    s.x[u] = self.x[old.net_unknown[old_net] as usize];
                }
            }
        }
        for (d, info) in new.devices.iter().enumerate() {
            let Some(&o) = old.index.get(&info.id) else { continue };
            let was = &old.devices[o];
            if was.spec.name != info.spec.name {
                continue;
            }
            // A part put in for a burnt one is cold and whole.
            if new.failed[d] || !old.failed[o] {
                s.work[d] = self.work[o];
                s.heat[d] = self.heat[o];
                s.tj[d] = self.tj[o];
                s.tc[d] = self.tc[o];
                s.energy[d] = self.energy[o];
                s.damage[d] = self.damage[o];
                s.stress[d] = self.stress[o];
            }
            for (i, p) in info.spec.params.iter().enumerate() {
                // Knobs go on gliding, unless this is another part altogether.
                if p.change == crate::spec::Change::Smooth && old.spread == new.spread {
                    s.ctl[info.ctl + i] = self.ctl[was.ctl + i];
                }
            }
            if old.failed[o] != new.failed[d] {
                continue;
            }
            let fits = |a: (usize, usize), b: (usize, usize)| a.1 - a.0 == b.1 - b.0;
            if fits(info.aux, was.aux) {
                s.aux[info.aux.0..info.aux.1].copy_from_slice(&self.aux[was.aux.0..was.aux.1]);
            }
            if fits(info.lim, was.lim) {
                s.lim[info.lim.0..info.lim.1].copy_from_slice(&self.lim[was.lim.0..was.lim.1]);
            }
            if fits(info.cur, was.cur) {
                s.cur[info.cur.0..info.cur.1].copy_from_slice(&self.cur[was.cur.0..was.cur.1]);
            }
            if fits(info.noise, was.noise) && fits(info.flicker, was.flicker) {
                let (to, from) = (info.noise.0..info.noise.1, was.noise.0..was.noise.1);
                s.hiss_level[to.clone()].copy_from_slice(&self.hiss_level[from.clone()]);
                s.hiss_from[to.clone()].copy_from_slice(&self.hiss_from[from.clone()]);
                s.hiss_to[to].copy_from_slice(&self.hiss_to[from]);
                s.flicker[info.flicker.0..info.flicker.1]
                    .copy_from_slice(&self.flicker[was.flicker.0..was.flicker.1]);
            }
            if fits(info.q, was.q) {
                for (a, b) in (info.q.0..info.q.1).zip(was.q.0..was.q.1) {
                    // A swapped capacitor keeps its voltage, a coil its current.
                    s.q[a] = self.q[b] * new.q_scale[a] / old.q_scale[b];
                    s.iq[a] = self.iq[b];
                }
            }
        }
        s.refresh()?;
        Ok(s)
    }
}
