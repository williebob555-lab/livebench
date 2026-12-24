//! Finds operating points and moves a circuit forward by one step.
//!
//! Time integration uses TR-BDF2: a trapezoidal stage followed by a
//! second-order backward stage. It is second-order accurate, does not ring on
//! switching edges, and needs nothing from before the previous step, which is
//! what makes exact snapshots small. After a jump, when derivatives cannot be
//! trusted, a two-stage SDIRK step with the same matrix takes over.

use crate::circuit::{Circuit, GMIN, Held, Thermal, View};
use crate::devices::{CommitCtx, EvalCtx, KELVIN};
use crate::lu::{FactorError, Plan};
use crate::noise::{self, Place};
use crate::resonator::{self, Swing};
use crate::state::State;
use crate::wave::{InputPort, Wave};
use std::collections::HashMap;
use std::sync::Arc;

const GAMMA: f64 = 2.0 - std::f64::consts::SQRT_2;
/// Both stages of both methods share this implicit weight.
const D: f64 = GAMMA / 2.0;
/// Third-derivative error constant of TR-BDF2.
const LTE: f64 = 0.040_440_114_519_880_9;

/// Smallest step is `dt / 2^MAX_LEVEL`.
const MAX_LEVEL: u32 = 24;
/// Steps that a sine takes at least, or it would come out too small and at another frequency.
const STEPS_PER_CYCLE: f64 = 16.0;
/// Multiple of the tolerance beyond which a step that may not shrink any more is
/// repeated with a sturdier method.
const HOPELESS: f64 = 30.0;
const MAX_ITERATIONS: usize = 40;
/// Factorised matrices to keep: as many as fit in this many numbers, within
/// limits. A counter visits many states, each at many step sizes.
const CACHED_NUMBERS: usize = 2_000_000;
const CACHED: (usize, usize) = (96, 1024);
/// Latched parts are resolved to a grid interval divided by 2 to this power.
const LATCH_LEVEL: u32 = 7;

/// Weight of stored charge in a step of length `h`.
pub(crate) fn weight(h: f64) -> f64 {
    1.0 / (D * h)
}

/// Accuracy of the solution, independent of the grid spacing.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Tolerances {
    /// Relative error allowed per step. Steps shrink to meet it.
    pub relative: f64,
    /// How many times a grid interval may be halved to meet the tolerance.
    /// Failing convergence may always halve further.
    pub max_level: u32,
    /// Newton's method stops when updates fall below this many volts.
    pub newton: f64,
}

impl Tolerances {
    /// For instruments and study: steps shrink wherever the signal needs it.
    pub const PRECISE: Tolerances = Tolerances { relative: 2e-4, max_level: 20, newton: 5e-5 };
    /// For live sound: a steady step whose spacing sets the accuracy.
    pub const LIVE: Tolerances = Tolerances { relative: 3e-3, max_level: 2, newton: 4e-4 };
}

/// Factorised linear part for one step size and one set of conductances.
struct Cached {
    key: (u64, u64),
    used: u64,
    vals: Vec<f64>,
}

/// Scratch memory. Holds nothing that could influence a result.
pub struct Workspace {
    vals: Vec<f64>,
    b_linear: Vec<f64>,
    b: Vec<f64>,
    x: Vec<f64>,
    hist: Vec<f64>,
    hist_x: Vec<f64>,
    lim: Vec<f64>,
    q1: Vec<f64>,
    i1: Vec<f64>,
    /// Charge currents of the first stage.
    mid: Vec<f64>,
    /// Heat per device produced by the step being tried.
    energy: Vec<f64>,
    cur: Vec<f64>,
    tangent: Vec<f64>,
    g: Conductances,
    aux: Vec<f64>,
    swings: Vec<Swing>,
    cache: Vec<Cached>,
    /// Position in `cache` by step size and conductances.
    cache_index: HashMap<(u64, u64), usize>,
    cache_plan: u64,
    clock: u64,
    pub(crate) iterations: u64,
}

#[derive(Clone, Copy, Debug, PartialEq)]
pub(crate) enum Trouble {
    /// Newton's method did not settle. Carries the worst unknown.
    NoConvergence(u32),
    Singular(u32),
}

/// Something noteworthy that happened during a step.
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub struct StepEvents {
    /// A source passed a corner of its waveform.
    pub corner: bool,
    /// A relay, timer or protection changed state.
    pub switched: bool,
    /// A device failed.
    pub failed: bool,
}
impl StepEvents {
    pub fn any(self) -> bool {
        self.corner || self.switched || self.failed
    }
}

impl Workspace {
    pub fn new() -> Self {
        Self {
            vals: vec![],
            b_linear: vec![],
            b: vec![],
            x: vec![],
            hist: vec![],
            hist_x: vec![],
            lim: vec![],
            q1: vec![],
            i1: vec![],
            mid: vec![],
            energy: vec![],
            cur: vec![],
            tangent: vec![],
            g: Conductances::default(),
            aux: vec![],
            swings: vec![],
            cache: vec![],
            cache_index: HashMap::new(),
            cache_plan: 0,
            clock: 0,
            iterations: 0,
        }
    }

    fn fit(&mut self, c: &Circuit, plan: &Plan) {
        self.vals.resize(plan.nslots, 0.0);
        for v in [&mut self.b_linear, &mut self.b, &mut self.x, &mut self.hist_x] {
            v.resize(c.n + 1, 0.0);
        }
        for v in [&mut self.hist, &mut self.q1, &mut self.i1, &mut self.mid] {
            v.resize(c.nq, 0.0);
        }
        self.lim.resize(c.nlim, 0.0);
        self.cur.resize(c.ncur, 0.0);
        self.aux.resize(c.naux, 0.0);
        self.swings.resize(c.resonators.len(), Swing::default());
        self.tangent.resize(c.tangents, 0.0);
        self.energy.resize(c.devices.len(), 0.0);
    }
}

impl Default for Workspace {
    fn default() -> Self {
        Self::new()
    }
}

/// Stamps all linear elements. `put(entry, value)` receives pattern entries in
/// the order `Circuit::entries` lists them.
pub(crate) fn stamp_linear(c: &Circuit, g: &[f64], a: f64, mut put: impl FnMut(usize, f64)) {
    let mut e = 0;
    let mut square = |v: f64, put: &mut dyn FnMut(usize, f64)| {
        put(e, v);
        put(e + 1, v);
        put(e + 2, -v);
        put(e + 3, -v);
        e += 4;
    };
    for &g in g {
        square(g, &mut put);
    }
    for k in &c.capacitors {
        square(a * k.c, &mut put);
    }
    for l in &c.inductors {
        put(e, 1.0);
        put(e + 1, -1.0);
        put(e + 2, 1.0);
        put(e + 3, -1.0);
        put(e + 4, -l.r);
        e += 5;
        for &(_, k) in &l.flux {
            put(e, -a * k);
            e += 1;
        }
    }
    for v in &c.vsources {
        put(e, 1.0);
        put(e + 1, -1.0);
        put(e + 2, 1.0);
        put(e + 3, -1.0);
        put(e + 4, -v.r);
        e += 5;
    }
    for k in &c.gains {
        put(e, k.g);
        put(e + 1, -k.g);
        put(e + 2, -k.g);
        put(e + 3, k.g);
        e += 4;
    }
    for u in 1..=c.n {
        put(e, if c.is_node[u] { GMIN } else { 0.0 });
        e += 1;
    }
    debug_assert_eq!(e, c.linear_entries);
}

/// Conductances below this carry nothing worth counting.
const CONDUCTS: f64 = 1e-11;

/// Conductances as they are right now. Remembers what they followed from, so
/// that parts at rest cost next to nothing.
#[derive(Default)]
pub(crate) struct Conductances {
    pub values: Vec<f64>,
    /// Combined hash of all values.
    key: u64,
    /// Conductors that carry current and heat up a part.
    active: Vec<u32>,
    /// Those of them that have a voltage to overcome.
    opposed: Vec<u32>,
    circuit: u64,
    aux: Vec<f64>,
    tick: u64,
}

impl Conductances {
    pub fn update(&mut self, s: &State) {
        let c = &*s.circuit;
        let fresh = self.circuit != c.id;
        if fresh {
            self.circuit = c.id;
            self.values.clear();
            self.values.extend(c.conductors.iter().map(|g| g.g));
            self.aux.clear();
            self.aux.resize(c.naux, 0.0);
            self.key = 0;
            for (i, g) in self.values.iter().enumerate() {
                self.key ^= noise::hash(i as u64, g.to_bits());
            }
        }
        let mut toggled = fresh;
        let Self { values, key, .. } = self;
        let mut set = |i: usize, g: f64| {
            let g = g.clamp(1e-15, 1e6);
            let old = values[i];
            if g != old {
                *key ^= noise::hash(i as u64, old.to_bits()) ^ noise::hash(i as u64, g.to_bits());
                toggled |= (g > CONDUCTS) != (old > CONDUCTS);
                values[i] = g;
            }
        };
        let view = View { s, c };
        for (i, f) in &c.variable {
            set(*i, f(&view));
        }
        let tick = (s.time() * Held::RATE + 1e-6) as u64;
        let ticked = tick != self.tick;
        self.tick = tick;
        let held = Held { aux: &s.aux, tick };
        for group in &c.held {
            let (from, to) = c.devices[group.device].aux;
            let (now, then) = (&s.aux[from..to], &mut self.aux[from..to]);
            if fresh || (ticked && group.ticks) || now != then {
                then.copy_from_slice(now);
                for k in &group.contacts {
                    set(k.conductor, (k.conductance)(&held));
                }
            }
        }
        if toggled {
            self.active.clear();
            self.opposed.clear();
            for (i, k) in c.conductors.iter().enumerate() {
                if self.values[i] > CONDUCTS && k.device != usize::MAX {
                    self.active.push(i as u32);
                    if k.emf != 0.0 {
                        self.opposed.push(i as u32);
                    }
                }
            }
        }
    }
}

/// Chooses an elimination order suited to the values at `x`.
pub(crate) fn make_plan(
    c: &Circuit,
    s: &State,
    g: &[f64],
    x: &[f64],
    lim: &[f64],
    a: f64,
) -> Result<Plan, FactorError> {
    // Collect the raw values by giving every entry a slot of its own.
    let count = c.entries.len();
    let mut values = vec![0.0; count + 1];
    stamp_linear(c, g, a, |e, v| values[e + 1] = v);
    let slots: Vec<u32> = (1..=count as u32).collect();
    let mut nonlinear = vec![false; count];
    nonlinear[c.linear_entries..].fill(true);
    let mut ctx = EvalCtx {
        x,
        lim: &mut lim.to_vec(),
        par: &s.par,
        ctl: &s.ctl,
        aux: &s.aux,
        a,
        static_weight: 1.0,
        hist: &vec![0.0; c.nq],
        vals: &mut values,
        slots: &slots[c.linear_entries..],
        b: &mut vec![0.0; c.n + 1],
        row_pos: &(0..=c.n as u32).collect::<Vec<_>>(),
        limited: false,
        tangent: &mut vec![0.0; c.tangents],
    };
    c.evaluate(&mut ctx);
    // A currently inactive nonlinear entry still needs its place in the
    // pattern, which `analyze` takes from `entries`, not from the values.
    Plan::analyze(c.n, &c.entries, &values[1..], &nonlinear)
}

struct Stage<'a> {
    a: f64,
    t: f64,
    grid_offset: f64,
    ports: &'a [(String, InputPort)],
    /// Factor on independent sources, for source stepping.
    source_scale: f64,
    gmin: f64,
}

fn apply_plan(ws: &mut Workspace, s: &State) {
    let id = s.plan.id;
    if ws.cache_plan != id {
        ws.cache.clear();
        ws.cache_index.clear();
        ws.cache_plan = id;
    }
}

/// Position in the cache of the factorised linear part for `a`.
fn linear_factor(ws: &mut Workspace, s: &mut State, a: f64, gmin: f64) -> Result<usize, Trouble> {
    let key = (a.to_bits() ^ gmin.to_bits().rotate_left(17), ws.g.key);
    ws.clock += 1;
    for attempt in 0..2 {
        apply_plan(ws, s);
        // Switches tend to return to where they were, so older ones are kept.
        if let Some(&i) = ws.cache_index.get(&key) {
            ws.cache[i].used = ws.clock;
            return Ok(i);
        }
        let c = Arc::clone(&s.circuit);
        let room = (CACHED_NUMBERS / s.plan.nslots.max(1)).clamp(CACHED.0, CACHED.1);
        let (at, mut vals) = if ws.cache.len() >= room {
            let oldest = (0..ws.cache.len()).min_by_key(|&i| ws.cache[i].used).unwrap_or(0);
            ws.cache_index.remove(&ws.cache[oldest].key);
            (oldest, std::mem::take(&mut ws.cache[oldest].vals))
        } else {
            (ws.cache.len(), Vec::new())
        };
        vals.clear();
        vals.resize(s.plan.nslots, 0.0);
        let slots = &s.plan.slots;
        stamp_linear(&c, &ws.g.values, a, |e, v| vals[slots[e] as usize] += v);
        if gmin > 0.0 {
            for u in 1..=c.n {
                if c.is_node[u] {
                    vals[slots[c.linear_entries - c.n + u - 1] as usize] += gmin;
                }
            }
        }
        match s.plan.factor_linear(&mut vals) {
            Ok(()) => {
                let cached = Cached { key, used: ws.clock, vals };
                if at < ws.cache.len() {
                    ws.cache[at] = cached;
                } else {
                    ws.cache.push(cached);
                }
                ws.cache_index.insert(key, at);
                return Ok(at);
            }
            Err(e) => {
                if attempt == 1 {
                    return Err(match e {
                        FactorError::Singular(u) => Trouble::Singular(u),
                        FactorError::Unstable => Trouble::NoConvergence(1),
                    });
                }
                replan(ws, s, a)?;
            }
        }
    }
    unreachable!("the second attempt returns")
}

fn replan(ws: &mut Workspace, s: &mut State, a: f64) -> Result<(), Trouble> {
    let c = Arc::clone(&s.circuit);
    let plan = make_plan(&c, s, &ws.g.values, &ws.x, &ws.lim, a).map_err(|e| match e {
        FactorError::Singular(u) => Trouble::Singular(u),
        FactorError::Unstable => Trouble::NoConvergence(1),
    })?;
    s.plan = Arc::new(plan);
    ws.vals.resize(s.plan.nslots, 0.0);
    apply_plan(ws, s);
    Ok(())
}

fn linear_rhs(ws: &mut Workspace, s: &State, st: &Stage) {
    let c = &*s.circuit;
    let pos = &s.plan.row_pos;
    let b = &mut ws.b_linear;
    b.fill(0.0);
    for k in &c.capacitors {
        let i = st.a * ws.hist[k.q];
        b[pos[k.a as usize] as usize] += i;
        b[pos[k.b as usize] as usize] -= i;
    }
    for l in &c.inductors {
        b[pos[l.branch as usize] as usize] = -st.a * ws.hist[l.q];
    }
    let at = |w: &Wave| w.at(&s.ctl, &s.aux, st.ports, st.t, st.grid_offset) * st.source_scale;
    for v in &c.vsources {
        b[pos[v.branch as usize] as usize] = at(&v.wave);
    }
    for i in &c.isources {
        let v = at(&i.wave);
        b[pos[i.a as usize] as usize] -= v;
        b[pos[i.b as usize] as usize] += v;
    }
    for (k, swing) in c.resonators.iter().zip(&ws.swings) {
        b[pos[k.a as usize] as usize] -= swing.given;
        b[pos[k.b as usize] as usize] += swing.given;
    }
    for &i in &ws.g.opposed {
        let k = &c.conductors[i as usize];
        let v = ws.g.values[i as usize] * k.emf * st.source_scale;
        b[pos[k.a as usize] as usize] += v;
        b[pos[k.b as usize] as usize] -= v;
    }
    if s.noise {
        let phase = noise::phase(s, st.grid_offset);
        for (i, source) in c.noise.iter().enumerate() {
            let v = noise::at(s, i, phase);
            match source.place {
                Place::Between(m, n) => {
                    b[pos[m as usize] as usize] -= v;
                    b[pos[n as usize] as usize] += v;
                }
                Place::Branch(k) => b[pos[k as usize] as usize] += v,
            }
        }
    }
}

/// Newton iteration from the guess in `ws.x`, leaving the solution there.
fn solve_stage(
    ws: &mut Workspace,
    s: &mut State,
    tol: &Tolerances,
    st: &Stage,
) -> Result<(), Trouble> {
    let c = Arc::clone(&s.circuit);
    let mut replanned = false;
    let mut cached = linear_factor(ws, s, st.a, st.gmin)?;
    linear_rhs(ws, s, st);
    s.plan.forward_linear(&ws.cache[cached].vals, &mut ws.b_linear);
    let mut worst = 1;
    for iteration in 0..MAX_ITERATIONS {
        ws.iterations += 1;
        let plan = Arc::clone(&s.plan);
        let base = &ws.cache[cached].vals;
        ws.vals[..plan.core].copy_from_slice(&base[..plan.core]);
        ws.b.copy_from_slice(&ws.b_linear);
        let mut ctx = EvalCtx {
            x: &ws.x,
            lim: &mut ws.lim,
            par: &s.par,
            ctl: &s.ctl,
            aux: &s.aux,
            a: st.a,
            static_weight: 1.0,
            hist: &ws.hist,
            vals: &mut ws.vals,
            slots: &plan.slots[c.linear_entries..],
            b: &mut ws.b,
            row_pos: &plan.row_pos,
            limited: false,
            tangent: &mut ws.tangent,
        };
        c.evaluate(&mut ctx);
        let limited = ctx.limited;
        if let Err(e) = plan.factor_core(&mut ws.vals) {
            if replanned {
                return Err(match e {
                    FactorError::Singular(u) => Trouble::Singular(u),
                    FactorError::Unstable => Trouble::NoConvergence(worst),
                });
            }
            replanned = true;
            replan(ws, s, st.a)?;
            cached = linear_factor(ws, s, st.a, st.gmin)?;
            linear_rhs(ws, s, st);
            s.plan.forward_linear(&ws.cache[cached].vals, &mut ws.b_linear);
            continue;
        }
        plan.solve_core(&ws.vals, &mut ws.b);
        let mut settled = !limited;
        // Newton's method can hop back and forth across a sharp bend. Halving
        // the updates breaks such cycles.
        let damping = if iteration < 12 { 1.0 } else { 0.5 };
        let mut excess = 1.0;
        for k in plan.linear + 1..=plan.n {
            let u = plan.unknown_at[k] as usize;
            let (new, old) = (ws.b[k], ws.x[u]);
            ws.x[u] = old + (new - old) * damping;
            let change = (new - old).abs();
            let abs = if c.is_node[u] { tol.newton } else { tol.newton * 1e-2 };
            let allowed = abs + 1e-5 * new.abs().max(old.abs());
            if change > allowed || change.is_nan() {
                settled = false;
                if change / allowed > excess || change.is_nan() {
                    excess = change / allowed;
                    worst = u as u32;
                }
            }
        }
        if !excess.is_finite() {
            return Err(Trouble::NoConvergence(worst));
        }
        if settled {
            plan.back_linear(&ws.cache[cached].vals, &mut ws.b);
            for k in 1..=plan.linear {
                ws.x[plan.unknown_at[k] as usize] = ws.b[k];
            }
            return Ok(());
        }
    }
    Err(Trouble::NoConvergence(worst))
}

/// Charges, their currents and device currents at the solution in `ws.x`.
/// Fills `ws.q1`, `ws.i1` and `ws.cur`, and with `h` given also the heat
/// produced over that time in `ws.energy`.
fn commit(ws: &mut Workspace, s: &State, a: f64, h: Option<f64>) {
    let c = &*s.circuit;
    let x = &ws.x;
    for k in &c.capacitors {
        let q = k.c * (x[k.a as usize] - x[k.b as usize]);
        ws.q1[k.q] = q;
        ws.i1[k.q] = a * (q - ws.hist[k.q]);
    }
    for l in &c.inductors {
        let q: f64 = l.flux.iter().map(|&(u, k)| k * x[u as usize]).sum();
        ws.q1[l.q] = q;
        ws.i1[l.q] = a * (q - ws.hist[l.q]);
    }
    let mut ctx = CommitCtx {
        x,
        lim: &mut ws.lim,
        a,
        hist: &ws.hist,
        q: &mut ws.q1,
        iq: &mut ws.i1,
        cur: &mut ws.cur,
        tangent: &ws.tangent,
    };
    let e = &mut ws.energy;
    e.fill(0.0);
    let weight = h.unwrap_or(0.0);
    c.commit(&mut ctx, weight, e);
    if let Some(h) = h {
        for &i in &ws.g.active {
            let k = &c.conductors[i as usize];
            let v = x[k.a as usize] - x[k.b as usize];
            e[k.device] += h * ws.g.values[i as usize] * (v - k.emf) * v;
        }
        for l in &c.inductors {
            e[l.device] += h * l.r * x[l.branch as usize].powi(2);
        }
        for v in &c.vsources {
            e[v.device] += h * v.r * x[v.branch as usize].powi(2);
        }
    }
}

/// Takes a step as two backward Euler stages. Less accurate than [`attempt`],
/// but it cannot overshoot: when a part suddenly disconnects, a higher-order
/// method can carry a junction's charge past zero and invent huge voltages.
fn attempt_firmly(
    ws: &mut Workspace,
    s: &mut State,
    tol: &Tolerances,
    ports: &[(String, InputPort)],
    h: f64,
) -> Result<(), Trouble> {
    let offset = s.fraction * s.dt;
    ws.lim.copy_from_slice(&s.lim);
    ws.x.copy_from_slice(&s.x);
    ws.hist.copy_from_slice(&s.q);
    let c = Arc::clone(&s.circuit);
    resonator::begin(&c, s, &mut ws.swings);
    for (part, end) in [(D, D), (1.0 - D, 1.0)] {
        let a = 1.0 / (part * h);
        let stage = Stage {
            a,
            t: s.time() + end * h,
            grid_offset: offset + end * h,
            ports,
            source_scale: 1.0,
            gmin: 0.0,
        };
        resonator::expect(&c, &ws.x, part * h, &mut ws.swings);
        solve_stage(ws, s, tol, &stage)?;
        commit(ws, s, a, Some(h));
        resonator::follow(&c, &ws.x, part * h, &mut ws.swings, &mut ws.energy);
        if end < 1.0 {
            ws.hist.copy_from_slice(&ws.q1);
        }
    }
    Ok(())
}

/// Maximum of two numbers that are not NaN, in a single instruction.
#[inline(always)]
fn larger(a: f64, b: f64) -> f64 {
    if a > b { a } else { b }
}

/// Tries one step of length `h` ending at `t1`. Returns the error estimate as
/// a fraction of the tolerance; the result is left in the workspace.
fn attempt(
    ws: &mut Workspace,
    s: &mut State,
    tol: &Tolerances,
    ports: &[(String, InputPort)],
    h: f64,
) -> Result<f64, Trouble> {
    let c = Arc::clone(&s.circuit);
    let a = weight(h);
    let t0 = s.time();
    let offset = s.fraction * s.dt;
    let stage = |c1: f64| Stage {
        a,
        t: t0 + c1 * h,
        grid_offset: offset + c1 * h,
        ports,
        source_scale: 1.0,
        gmin: 0.0,
    };
    ws.lim.copy_from_slice(&s.lim);
    let restart = s.restart;
    resonator::begin(&c, s, &mut ws.swings);
    if restart {
        // SDIRK2 needs only charges, not their derivatives.
        ws.hist.copy_from_slice(&s.q);
        ws.x.copy_from_slice(&s.x);
        resonator::expect(&c, &ws.x, D * h, &mut ws.swings);
        solve_stage(ws, s, tol, &stage(D))?;
        commit(ws, s, a, None);
        resonator::follow(&c, &ws.x, D * h, &mut ws.swings, &mut ws.energy);
        ws.hist_x.copy_from_slice(&ws.x);
        for k in 0..c.nq {
            ws.mid[k] = ws.i1[k];
            ws.hist[k] = s.q[k] + (1.0 - D) * h * ws.i1[k];
        }
        resonator::expect(&c, &ws.x, (1.0 - D) * h, &mut ws.swings);
        solve_stage(ws, s, tol, &stage(1.0))?;
        commit(ws, s, a, Some(h));
        resonator::follow(&c, &ws.x, (1.0 - D) * h, &mut ws.swings, &mut ws.energy);
        let mut error = 0.0f64;
        for k in 0..c.nq {
            let e = 0.2 * D * h * (ws.i1[k] - ws.mid[k]).abs();
            let allowed = c.q_tolerance[k] + tol.relative * larger(ws.q1[k].abs(), s.q[k].abs());
            error = larger(error, e / allowed);
        }
        return Ok(error);
    }
    for k in 0..c.nq {
        ws.hist[k] = s.q[k] + D * h * s.iq[k];
    }
    for u in 0..=c.n {
        ws.x[u] = s.x[u] + GAMMA * h * s.slope[u];
    }
    resonator::expect(&c, &ws.x, GAMMA * h, &mut ws.swings);
    solve_stage(ws, s, tol, &stage(GAMMA))?;
    commit(ws, s, a, None);
    resonator::follow(&c, &ws.x, GAMMA * h, &mut ws.swings, &mut ws.energy);
    let w1 = 1.0 / (GAMMA * (2.0 - GAMMA));
    let w0 = (1.0 - GAMMA) * (1.0 - GAMMA) / (GAMMA * (2.0 - GAMMA));
    let m = 1.0 / (GAMMA * (1.0 - GAMMA));
    for k in 0..c.nq {
        ws.hist[k] = w1 * ws.q1[k] - w0 * s.q[k];
    }
    std::mem::swap(&mut ws.mid, &mut ws.i1);
    for u in 0..=c.n {
        let mid = ws.x[u];
        ws.hist_x[u] = mid;
        ws.x[u] = s.x[u] + (mid - s.x[u]) / GAMMA;
    }
    resonator::expect(&c, &ws.x, (1.0 - GAMMA) * h, &mut ws.swings);
    solve_stage(ws, s, tol, &stage(1.0))?;
    commit(ws, s, a, Some(h));
    resonator::follow(&c, &ws.x, (1.0 - GAMMA) * h, &mut ws.swings, &mut ws.energy);
    let mut error = 0.0f64;
    for k in 0..c.nq {
        let e = 2.0 * LTE * h * (s.iq[k] / GAMMA - m * ws.mid[k] + ws.i1[k] / (1.0 - GAMMA)).abs();
        let allowed = c.q_tolerance[k] + tol.relative * larger(ws.q1[k].abs(), s.q[k].abs());
        error = larger(error, e / allowed);
    }
    Ok(error)
}

/// Advances by one accepted step.
pub(crate) fn step(
    ws: &mut Workspace,
    s: &mut State,
    ports: &[(String, InputPort)],
) -> Result<StepEvents, Trouble> {
    let c = Arc::clone(&s.circuit);
    let tol = &s.tolerances.clone();
    ws.fit(&c, &s.plan);
    ws.g.update(s);

    let offset = s.fraction * s.dt;
    let waves = || c.vsources.iter().map(|v| &v.wave).chain(c.isources.iter().map(|i| &i.wave));
    let sine = waves().map(|w| w.fastest_sine(&s.ctl, &s.aux, s.dt)).fold(0.0, f64::max);
    let sine =
        c.resonators.iter().filter(|k| k.awake(s)).map(|k| k.frequency()).fold(sine, f64::max);
    let coarsest = (sine * STEPS_PER_CYCLE * s.dt).max(1.0).log2().ceil().min(20.0) as u32;
    let max_level = tol.max_level.max(coarsest + 1);
    let corner = waves()
        .map(|w| w.next_corner(&s.ctl, &s.aux, offset))
        .chain(c.timers.iter().map(|t| t.next(&s.ctl, &s.aux, offset)))
        .fold(f64::INFINITY, f64::min);

    let mut last_trouble = None;
    let mut level = s.level.max(coarsest);
    loop {
        if level > MAX_LEVEL {
            return Err(last_trouble.unwrap_or(Trouble::NoConvergence(1)));
        }
        // End on the next multiple of the step, or on a corner before it.
        let parts = f64::from(1u32 << level);
        let mut end = ((s.fraction * parts + 1e-6).floor() + 1.0) / parts;
        let mut at_corner = false;
        if corner < (end - s.fraction) * s.dt * (1.0 + 1e-9) {
            let e = s.fraction + corner / s.dt;
            at_corner = true;
            // Avoid leaving a sliver between the corner and the grid.
            if (end - e).abs() > 1e-7 / parts {
                end = e;
            }
        }
        let h = (end - s.fraction) * s.dt;
        if h <= 0.0 {
            return Err(Trouble::NoConvergence(1));
        }
        let error = match attempt(ws, s, tol, ports, h) {
            Ok(e) => e,
            Err(e) => {
                last_trouble = Some(e);
                level += 1;
                continue;
            }
        };
        if error > 1.0 && level < max_level {
            level += if error > 60.0 { 2 } else { 1 };
            continue;
        }
        let firm = error > HOPELESS;
        if firm && let Err(e) = attempt_firmly(ws, s, tol, ports, h) {
            last_trouble = Some(e);
            level += 1;
            continue;
        }
        // Let latched parts react, close to the moment they really would.
        ws.aux.copy_from_slice(&s.aux);
        resonator::finish(&c, &ws.x, &ws.swings, &mut ws.aux);
        let mut switched = false;
        for l in &c.latches {
            switched |= l(&ws.x, &s.ctl, &mut ws.aux);
        }
        let finest = LATCH_LEVEL.min(tol.max_level + 3).max(coarsest);
        // Steps that end on a corner can be short already.
        if switched && level < finest && h * f64::from(1u32 << finest) > s.dt * 1.001 {
            level += 1;
            continue;
        }

        // Accept.
        for u in 0..=c.n {
            s.slope[u] = if s.restart || firm {
                0.0
            } else {
                (ws.x[u] - ws.hist_x[u]) / ((1.0 - GAMMA) * h)
            };
        }
        s.x.copy_from_slice(&ws.x);
        s.q.copy_from_slice(&ws.q1);
        s.iq.copy_from_slice(&ws.i1);
        s.lim.copy_from_slice(&ws.lim);
        s.cur.copy_from_slice(&ws.cur);
        s.aux.copy_from_slice(&ws.aux);
        s.g.copy_from_slice(&ws.g.values);
        for (sum, e) in s.energy.iter_mut().zip(&ws.energy) {
            *sum += e;
        }
        s.step += 1;
        s.fraction = end;
        s.restart = switched || at_corner || firm;
        let coarse = f64::from(1u32 << level) / 2.0;
        let aligned = (end * coarse - (end * coarse).round()).abs() < 1e-6;
        s.level = if at_corner && c.digital {
            // What reacts to an edge does so at once.
            level.max(finest)
        } else if error < 0.08 && level > 0 && aligned {
            level - 1
        } else {
            level
        };
        let t = s.time();
        for (out, i) in s.src.iter_mut().zip(&c.isources) {
            *out = i.wave.at(&s.ctl, &ws.aux, ports, t, end * s.dt);
        }
        let mut events = StepEvents { corner: at_corner, switched, failed: false };
        if end >= 1.0 - 1e-9 {
            finish_grid(s, &c);
            events.failed = (0..c.devices.len()).any(|d| {
                if c.failed[d] {
                    s.damage[d] >= BURNT_OPEN
                } else {
                    s.fragile && s.damage[d] >= 1.0
                }
            });
        }
        return Ok(events);
    }
}

/// Temperature in °C at which the wires inside a shorted part melt, and nothing conducts any more.
const MELTS: f64 = 400.0;
/// Damage that stands for that, until the circuit is rebuilt without the short.
pub(crate) const BURNT_OPEN: f64 = 2.0;

/// Heat and damage are followed at least this finely, in seconds.
const SLOW_INTERVAL: f64 = 20e-6;

/// What happens on the time grid: phases and knobs move at every point, heat
/// and damage every few points if the grid is fine.
fn finish_grid(s: &mut State, c: &Circuit) {
    let dt = s.dt;
    for w in c.vsources.iter().map(|v| &v.wave).chain(c.isources.iter().map(|i| &i.wave)) {
        if let Wave::Generator(g) = w {
            g.advance(&s.ctl, &mut s.aux, dt);
        }
    }
    for t in &c.timers {
        t.advance(&s.ctl, &mut s.aux, dt);
    }
    s.grid_index += 1;
    s.fraction = 0.0;
    noise::advance(s, &c.noise);
    const GLIDE: f64 = 4e-3;
    let k = lag(dt, GLIDE);
    for &i in &c.smooth {
        let (now, to) = (s.ctl[i], c.actual(i, s.target[i]));
        if now != to {
            let next = now + (to - now) * k;
            let close = (to - next).abs() <= 1e-4 * to.abs().max(1e-9);
            s.ctl[i] = if close { to } else { next };
        }
    }
    let every = (SLOW_INTERVAL / dt).round().max(1.0);
    if !s.grid_index.is_multiple_of(every as u64) {
        return;
    }
    let dt = dt * every;
    warm(s, c, dt);
    noise::measure(s, c);
    for d in 0..c.devices.len() {
        if c.failed[d] {
            s.stress[d] = 0.0;
            if s.tj[d] > MELTS && !c.devices[d].shorts.is_empty() {
                s.damage[d] = BURNT_OPEN;
            }
            continue;
        }
        let mut stress = 0.0f64;
        let mut rate = 0.0f64;
        let view = View { s, c };
        for r in &c.devices[d].ratings {
            let ratio = (r.measure)(&view) / r.limit;
            stress = stress.max(ratio);
            rate += r.law.rate(ratio, r.limit);
        }
        s.stress[d] = stress;
        if rate > 0.0 && s.fragile {
            s.damage[d] = (s.damage[d] + rate * dt).min(1.0);
        }
    }
}

/// First-order lag over `dt`, stable for any ratio.
fn lag(dt: f64, tau: f64) -> f64 {
    if tau <= 0.0 { 1.0 } else { dt / (tau + dt) }
}

fn warm(s: &mut State, c: &Circuit, dt: f64) {
    for (d, info) in c.devices.iter().enumerate() {
        let p = s.energy[d] / dt;
        s.work[d] += s.energy[d];
        s.energy[d] = 0.0;
        s.heat[d] += (p - s.heat[d]) * lag(dt, 0.02);
        if !s.heating {
            continue;
        }
        match info.thermal {
            Thermal::Body { r_jc, tau_j, r_ca, tau_c } => {
                s.tc[d] += (s.ambient + p * r_ca - s.tc[d]) * lag(dt, tau_c);
                s.tj[d] += (s.tc[d] + p * r_jc - s.tj[d]) * lag(dt, tau_j);
            }
            Thermal::Filament { p_hot, t_hot, capacity } => {
                let t = s.tj[d] + KELVIN;
                let t0 = s.ambient + KELVIN;
                let k = p_hot / (t_hot.powi(4) - t0.powi(4));
                let loss = k * (t.powi(4) - t0.powi(4));
                // Implicit in the loss, so a long step cannot overshoot.
                let slope = 4.0 * k * t.powi(3);
                s.tj[d] += (p - loss) * dt / (capacity + slope * dt);
                s.tc[d] = s.tj[d];
            }
        }
    }
    for n in &c.nonlinear {
        let (d, size) = (n.bases().device, n.derived());
        if size > 0 && (s.tj[d] - s.derived_at[d]).abs() > 0.1 {
            let base = n.bases().par;
            n.derive(s.tj[d] + KELVIN, &mut s.par[base..base + size]);
        }
    }
    for d in 0..c.devices.len() {
        if (s.tj[d] - s.derived_at[d]).abs() > 0.1 {
            s.derived_at[d] = s.tj[d];
        }
    }
}

impl crate::circuit::Law {
    /// Damage per second at `ratio` times the limit.
    pub(crate) fn rate(self, ratio: f64, limit: f64) -> f64 {
        use crate::circuit::Law::*;
        match self {
            Level { margin, tau } => {
                let r = ratio / margin;
                if r <= 1.0 { 0.0 } else { (r.powi(6) - 1.0) / tau }
            }
            Heat => {
                let over = (ratio - 1.0) * limit;
                if over <= 0.0 { 0.0 } else { (over / 10.0).min(60.0).exp2() / 5.0 }
            }
            Fuse { tau } => (ratio * ratio - 1.5).max(0.0) / tau,
        }
    }
}

/// Finds the steady state with capacitors open and inductors shorted.
pub(crate) fn operating_point(
    ws: &mut Workspace,
    s: &mut State,
    ports: &[(String, InputPort)],
) -> Result<(), Trouble> {
    // Each round lets one more gate of a chain react. Oscillators never settle.
    const ROUNDS: usize = 40;
    for _ in 0..ROUNDS {
        if !settle(ws, s, ports)? || !s.circuit.digital {
            break;
        }
    }
    Ok(())
}

/// Finds the steady state for the present positions of latched parts, then
/// lets them react. Returns whether any did.
fn settle(
    ws: &mut Workspace,
    s: &mut State,
    ports: &[(String, InputPort)],
) -> Result<bool, Trouble> {
    let c = Arc::clone(&s.circuit);
    ws.fit(&c, &s.plan);
    ws.g.update(s);
    ws.hist.fill(0.0);
    ws.swings.fill(Swing::default());
    let tol = Tolerances { newton: 1e-7, ..Tolerances::PRECISE };
    let (t, grid_offset) = (s.time(), s.fraction * s.dt);
    let stage =
        |source_scale: f64, gmin: f64| Stage { a: 0.0, t, grid_offset, ports, source_scale, gmin };

    let start = |ws: &mut Workspace, s: &State| {
        ws.x.copy_from_slice(&s.x);
        ws.lim.copy_from_slice(&s.lim);
    };
    start(ws, s);
    let mut result = solve_stage(ws, s, &tol, &stage(1.0, 0.0));
    if result.is_err() {
        // Load every node heavily, then ease the load off.
        ws.x.fill(0.0);
        ws.lim.fill(0.0);
        let mut gmin = 0.1;
        result = loop {
            if let Err(e) = solve_stage(ws, s, &tol, &stage(1.0, gmin)) {
                break Err(e);
            }
            if gmin < 1e-12 {
                break solve_stage(ws, s, &tol, &stage(1.0, 0.0));
            }
            gmin *= 0.2;
        };
    }
    if result.is_err() {
        // Turn the sources up from zero, taking smaller steps where it is hard.
        ws.x.fill(0.0);
        ws.lim.fill(0.0);
        let (mut at, mut by) = (0.0f64, 0.05f64);
        result = Ok(());
        while at < 1.0 {
            let next = (at + by).min(1.0);
            let (x, lim) = (ws.x.clone(), ws.lim.clone());
            match solve_stage(ws, s, &tol, &stage(next, 0.0)) {
                Ok(()) => {
                    at = next;
                    by *= 1.7;
                }
                Err(e) => {
                    ws.x = x;
                    ws.lim = lim;
                    by *= 0.25;
                    if by < 1e-7 {
                        result = Err(e);
                        break;
                    }
                }
            }
        }
    }
    result?;
    commit(ws, s, 0.0, None);
    s.x.copy_from_slice(&ws.x);
    s.q.copy_from_slice(&ws.q1);
    s.iq.fill(0.0);
    s.slope.fill(0.0);
    s.lim.copy_from_slice(&ws.lim);
    s.cur.copy_from_slice(&ws.cur);
    s.g.copy_from_slice(&ws.g.values);
    s.restart = true;
    for k in &c.resonators {
        resonator::rest(k, &s.x, &mut s.aux);
    }
    let mut switched = false;
    for l in &c.latches {
        switched |= l(&s.x, &s.ctl, &mut s.aux);
    }
    Ok(switched)
}
