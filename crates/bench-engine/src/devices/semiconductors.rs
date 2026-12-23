//! Junction devices: diode, Gummel-Poon BJT, JFET and power MOSFET.

use super::*;
use crate::lanes::Lanes;

/// Depletion charge of a graded junction, continued smoothly past half its
/// built-in potential. The model's constants are worked out once.
#[derive(Clone, Debug)]
pub struct Graded {
    cj: f64,
    m: f64,
    per_vj: f64,
    /// `cj · vj / (1 - m)`.
    scale: f64,
    /// Beyond this voltage the charge is `q0 + v · (q1 + v · q2)`.
    knee: f64,
    q0: f64,
    q1: f64,
    q2: f64,
}

impl Graded {
    pub fn new(cj: f64, vj: f64, m: f64) -> Self {
        const FC: f64 = 0.5;
        let scale = cj * vj / (1.0 - m);
        let knee = FC * vj;
        let slope = cj / (1.0 - FC).powf(1.0 + m);
        let q1 = slope * (1.0 - FC * (1.0 + m));
        let q2 = slope * m / (2.0 * vj);
        let q0 = scale * (1.0 - (1.0 - FC).powf(1.0 - m)) - knee * (q1 + knee * q2);
        Self { cj, m, per_vj: 1.0 / vj, scale, knee, q0, q1, q2 }
    }

    #[inline(always)]
    fn at<const K: usize>(&self, v: Dual<K>) -> Dual<K> {
        if self.cj == 0.0 {
            return Dual::c(0.0);
        }
        let (q, c) = GradedLanes::gather([self]).charge(Lanes([v.v]));
        v.chain(q.0[0], c.0[0])
    }
}

/// Several graded junctions side by side.
#[derive(Clone, Copy)]
pub(super) struct GradedLanes<const N: usize> {
    cj: Lanes<N>,
    m: Lanes<N>,
    per_vj: Lanes<N>,
    scale: Lanes<N>,
    knee: Lanes<N>,
    q0: Lanes<N>,
    q1: Lanes<N>,
    q2: Lanes<N>,
}

impl<const N: usize> GradedLanes<N> {
    #[inline(always)]
    fn gather(j: [&Graded; N]) -> Self {
        let take = |f: fn(&Graded) -> f64| Lanes::from_fn(|i| f(j[i]));
        Self {
            cj: take(|j| j.cj),
            m: take(|j| j.m),
            per_vj: take(|j| j.per_vj),
            scale: take(|j| j.scale),
            knee: take(|j| j.knee),
            q0: take(|j| j.q0),
            q1: take(|j| j.q1),
            q2: take(|j| j.q2),
        }
    }

    /// Charge and capacitance at `v`.
    #[inline(always)]
    fn charge(&self, v: Lanes<N>) -> (Lanes<N>, Lanes<N>) {
        // Below the knee `s` is above one half; elsewhere it is not used.
        let s = (-(v * self.per_vj) + 1.0).max(Lanes::all(0.25));
        let p = (-(self.m * s.ln())).exp();
        let graded = self.scale * (-(s * p) + 1.0);
        let straight = self.q0 + v * (self.q1 + v * self.q2);
        (
            v.below(self.knee, graded, straight),
            v.below(self.knee, self.cj * p, self.q1 + v * self.q2 * 2.0),
        )
    }
}

/// `exp(v · k) - 1` and its derivative. Grows linearly beyond an exponent of 80
/// so that no iterate can overflow.
#[inline(always)]
fn growth<const N: usize>(v: Lanes<N>, k: Lanes<N>) -> (Lanes<N>, Lanes<N>) {
    let x = v * k;
    let e = x.min(Lanes::all(80.0)).max(Lanes::all(-700.0)).exp();
    (e * ((x - 80.0).max(Lanes::ZERO) + 1.0) - 1.0, e * k)
}

/// Saturation current at temperature `t`.
fn scale_is(is: f64, t: f64, n: f64, eg: f64, xti: f64) -> f64 {
    let r = t / T_NOMINAL;
    is * ((xti / n) * r.ln() + (r - 1.0) * eg / (n * BOLTZMANN_OVER_Q * t)).exp()
}

fn critical(vt: f64, is: f64) -> f64 {
    vt * (vt / (std::f64::consts::SQRT_2 * is)).ln()
}

#[derive(Clone, Debug)]
pub struct Diode {
    pub is: f64,
    pub n: f64,
    /// Breakdown voltage, or infinity.
    pub bv: f64,
    /// Current at the breakdown voltage.
    pub ibv: f64,
    /// Breakdown sharpness.
    pub nbv: f64,
    pub junction: Graded,
    pub tt: f64,
    pub eg: f64,
    pub xti: f64,
}

impl Equations<1, 1> for Diode {
    // is, n·Vt, critical voltage, nbv·Vt, 1/(n·Vt)
    const DERIVED: usize = 5;

    fn derive(&self, t: f64, par: &mut [f64]) {
        let vt = BOLTZMANN_OVER_Q * t;
        par[0] = scale_is(self.is, t, self.n, self.eg, self.xti);
        par[1] = self.n * vt;
        par[2] = critical(par[1], par[0]);
        par[3] = self.nbv * vt;
        par[4] = 1.0 / par[1];
    }

    #[inline]
    fn eval(&self, [v]: [Dual<1>; 1], env: Env, out: &mut [Branch<1>; 1]) {
        let p = env.par;
        let mut i = ((v * p[4]).exp() - 1.0) * p[0];
        let forward = i;
        // The current of the breakdown begins from zero, where it is far too small to matter or at
        // 0 V. A soft knee already conducts noticeably at half its voltage, so a step there would
        // leave some currents without a solution.
        let from = (self.bv - 40.0 * p[3]).max(0.0);
        if v.v < -from {
            let soft = 1.0 / p[3];
            let before = ((from - self.bv) * soft).exp();
            i = i - (((-v - self.bv) * soft).exp() - before) * self.ibv;
        }
        out[0].i = i;
        out[0].q = self.junction.at(v) + forward * self.tt;
    }

    #[inline]
    fn limit(&self, u: &mut [f64; 1], last: &[f64], env: Env) {
        let p = env.par;
        if u[0] < -0.9 * self.bv {
            let crit = critical(p[3], self.ibv.min(1e-3));
            let new = limit_junction(-(u[0] + self.bv), -(last[0] + self.bv), p[3], crit);
            u[0] = -(new + self.bv);
        } else {
            u[0] = limit_junction(u[0], last[0], p[1], p[2]);
        }
    }
}

/// Gummel-Poon bipolar transistor. Controls: vbe, vbc.
/// Branches: collector-emitter transport, base-emitter, base-collector.
#[derive(Clone, Debug)]
pub struct Bjt {
    pub is: f64,
    pub bf: f64,
    pub nf: f64,
    /// Reciprocals of the Early voltages and of the currents at which the gain
    /// falls, forward (`f`) and reverse (`r`).
    pub per_vaf: f64,
    pub per_ikf: f64,
    pub ise: f64,
    pub ne: f64,
    pub br: f64,
    pub nr: f64,
    pub per_var: f64,
    pub per_ikr: f64,
    pub isc: f64,
    pub nc: f64,
    pub be: Graded,
    pub bc: Graded,
    pub tf: f64,
    pub tr: f64,
    pub eg: f64,
    pub xti: f64,
    pub xtb: f64,
}

impl Equations<2, 3> for Bjt {
    // vt, critical voltage, is, is/bf, is/br, ise, isc,
    // then 1/(n·vt) for nf, nr, ne and nc
    const DERIVED: usize = 11;

    fn derive(&self, t: f64, par: &mut [f64]) {
        let r = t / T_NOMINAL;
        let vt = BOLTZMANN_OVER_Q * t;
        let gain = r.powf(self.xtb);
        let is = scale_is(self.is, t, 1.0, self.eg, self.xti);
        par[0] = vt;
        par[1] = critical(vt, is);
        par[2] = is;
        par[3] = is / (self.bf * gain);
        par[4] = is / (self.br * gain);
        par[5] = scale_is(self.ise, t, self.ne, self.eg, self.xti) / gain;
        par[6] = scale_is(self.isc, t, self.nc, self.eg, self.xti) / gain;
        for (p, n) in par[7..].iter_mut().zip([self.nf, self.nr, self.ne, self.nc]) {
            *p = 1.0 / (n * vt);
        }
    }

    #[inline]
    fn eval(&self, [vbe, vbc]: [Dual<2>; 2], env: Env, out: &mut [Branch<2>; 3]) {
        let p: [f64; 11] = env.par.try_into().expect("eleven derived values");
        let l =
            BjtLanes::gather([self]).eval(&p.map(|p| Lanes([p])), Lanes([vbe.v]), Lanes([vbc.v]));
        for (out, l) in out.iter_mut().zip(l) {
            out.i = Dual { v: l.i.0[0], d: [l.gu.0[0], l.gw.0[0]] };
            out.q = Dual { v: l.q.0[0], d: [l.cu.0[0], l.cw.0[0]] };
        }
    }

    #[inline]
    fn limit(&self, u: &mut [f64; 2], last: &[f64], env: Env) {
        for k in 0..2 {
            u[k] = limit_junction(u[k], last[k], env.par[0], env.par[1]);
        }
    }

    fn depends(&self, _m: usize, _k: usize) -> bool {
        true
    }
}

/// Constants of several transistors side by side.
#[derive(Clone, Copy)]
pub(super) struct BjtLanes<const N: usize> {
    per_vaf: Lanes<N>,
    per_ikf: Lanes<N>,
    per_var: Lanes<N>,
    per_ikr: Lanes<N>,
    be: GradedLanes<N>,
    bc: GradedLanes<N>,
    tf: Lanes<N>,
    tr: Lanes<N>,
    /// Whether any of them has non-ideal base leakage.
    leaky: bool,
}

/// Current and charge of a branch with their slopes along vbe (`u`) and vbc (`w`).
#[derive(Clone, Copy)]
pub(super) struct BranchLanes<const N: usize> {
    pub i: Lanes<N>,
    pub gu: Lanes<N>,
    pub gw: Lanes<N>,
    pub q: Lanes<N>,
    pub cu: Lanes<N>,
    pub cw: Lanes<N>,
}

impl<const N: usize> BjtLanes<N> {
    #[inline(always)]
    pub fn gather(t: [&Bjt; N]) -> Self {
        let take = |f: fn(&Bjt) -> f64| Lanes::from_fn(|i| f(t[i]));
        Self {
            per_vaf: take(|t| t.per_vaf),
            per_ikf: take(|t| t.per_ikf),
            per_var: take(|t| t.per_var),
            per_ikr: take(|t| t.per_ikr),
            be: GradedLanes::gather(t.map(|t| &t.be)),
            bc: GradedLanes::gather(t.map(|t| &t.bc)),
            tf: take(|t| t.tf),
            tr: take(|t| t.tr),
            leaky: t.iter().any(|t| t.ise > 0.0 || t.isc > 0.0),
        }
    }

    /// The model's equations. `p` holds what [`Bjt::derive`] produces.
    ///
    /// Differentiated by hand rather than with `Dual`: most partial derivatives
    /// are zero, and this is the hottest code of the engine.
    #[inline(always)]
    pub fn eval(&self, p: &[Lanes<N>; 11], u: Lanes<N>, w: Lanes<N>) -> [BranchLanes<N>; 3] {
        let (forward, d_forward) = growth(u, p[7]);
        let (reverse, d_reverse) = growth(w, p[8]);
        let (ibf, g_f) = (forward * p[2], d_forward * p[2]);
        let (ibr, g_r) = (reverse * p[2], d_reverse * p[2]);
        // Base-width modulation, kept positive for wild Newton iterates.
        let least = Lanes::all(0.05);
        let early = -(w * self.per_vaf) - u * self.per_var + 1.0;
        let early_u = early.below(least, Lanes::ZERO, -self.per_var);
        let early_w = early.below(least, Lanes::ZERO, -self.per_vaf);
        let early = early.max(least);
        // High injection. `t` is 2 / (1 + root).
        let root = ((ibf * self.per_ikf + ibr * self.per_ikr) * 4.0 + 1.0).max(Lanes::all(1e-9));
        let root = root.sqrt();
        let inv = Lanes::all(1.0) / (root * (root + 1.0));
        let t = root * inv * 2.0;
        let dt = -(t * t * (root + 1.0) * inv);
        // Reciprocal of the normalised base charge.
        let iqb = early * t;
        let iqb_u = early_u * t + early * dt * self.per_ikf * g_f;
        let iqb_w = early_w * t + early * dt * self.per_ikr * g_r;
        let net = ibf - ibr;

        let (mut ibe, mut g_be) = (forward * p[3], d_forward * p[3]);
        let (mut ibc, mut g_bc) = (reverse * p[4], d_reverse * p[4]);
        if self.leaky {
            let (leak, slope) = growth(u, p[9]);
            (ibe, g_be) = (ibe + leak * p[5], g_be + slope * p[5]);
            let (leak, slope) = growth(w, p[10]);
            (ibc, g_bc) = (ibc + leak * p[6], g_bc + slope * p[6]);
        }
        let (q_be, c_be) = self.be.charge(u);
        let (q_bc, c_bc) = self.bc.charge(w);
        [
            BranchLanes {
                i: net * iqb,
                gu: g_f * iqb + net * iqb_u,
                gw: net * iqb_w - g_r * iqb,
                q: Lanes::ZERO,
                cu: Lanes::ZERO,
                cw: Lanes::ZERO,
            },
            BranchLanes {
                i: ibe,
                gu: g_be,
                gw: Lanes::ZERO,
                q: q_be + self.tf * ibf * iqb,
                cu: c_be + self.tf * (g_f * iqb + ibf * iqb_u),
                cw: self.tf * ibf * iqb_w,
            },
            BranchLanes {
                i: ibc,
                gu: Lanes::ZERO,
                gw: g_bc,
                q: q_bc + self.tr * ibr,
                cu: Lanes::ZERO,
                cw: c_bc + self.tr * g_r,
            },
        ]
    }
}

/// Shichman-Hodges JFET. Controls: vgs, vgd.
/// Branches: drain-source channel, gate-source, gate-drain.
#[derive(Clone, Debug)]
pub struct Jfet {
    pub vto: f64,
    pub beta: f64,
    pub lambda: f64,
    pub is: f64,
    pub gs: Graded,
    pub gd: Graded,
}

/// Thermal noise of a transistor channel as an equivalent conductance.
/// `on` is the conductance at zero drain voltage, `drop` the drain voltage as a
/// fraction of where it saturates.
fn channel_noise(on: f64, drop: f64) -> f64 {
    let e = (1.0 - drop).max(0.0);
    on * (2.0 / 3.0) * (1.0 + e + e * e) / (1.0 + e)
}

impl Jfet {
    /// Transconductance, and the conductance that makes as much thermal noise as
    /// the channel does.
    pub fn conductance(&self, vgs: f64, vgd: f64) -> (f64, f64) {
        let vds = (vgs - vgd).abs();
        let vov = vgs.max(vgd) - self.vto;
        if vov <= 0.0 {
            return (0.0, 0.0);
        }
        let on = 2.0 * self.beta * vov;
        let drop = (vds / vov).min(1.0);
        (on * drop * (1.0 + self.lambda * vds), channel_noise(on, drop))
    }
}

impl Equations<2, 3> for Jfet {
    // vt, is, critical
    const DERIVED: usize = 3;

    fn derive(&self, t: f64, par: &mut [f64]) {
        par[0] = BOLTZMANN_OVER_Q * t;
        par[1] = scale_is(self.is, t, 1.0, 1.11, 3.0);
        par[2] = critical(par[0], par[1]);
    }

    #[inline]
    fn eval(&self, [vgs, vgd]: [Dual<2>; 2], env: Env, out: &mut [Branch<2>; 3]) {
        let p = env.par;
        // The channel is symmetric: whichever end is lower acts as the source.
        let (ctl, vds, dir) =
            if vgs.v >= vgd.v { (vgs, vgs - vgd, 1.0) } else { (vgd, vgd - vgs, -1.0) };
        let vov = ctl - self.vto;
        if vov.v > 0.0 {
            let shape = if vds.v < vov.v { vds * (vov * 2.0 - vds) } else { vov.sq() };
            out[0].i = shape * (vds * self.lambda + 1.0) * (self.beta * dir);
        }
        let ivt = 1.0 / p[0];
        out[1].i = ((vgs * ivt).exp() - 1.0) * p[1];
        out[1].q = self.gs.at(vgs);
        out[2].i = ((vgd * ivt).exp() - 1.0) * p[1];
        out[2].q = self.gd.at(vgd);
    }

    #[inline]
    fn limit(&self, u: &mut [f64; 2], last: &[f64], env: Env) {
        for k in 0..2 {
            u[k] = limit_junction(u[k], last[k], env.par[0], env.par[2]);
            u[k] = limit_change(u[k], last[k], 2.0 + 2.0 * last[k].abs());
        }
    }
}

/// Vertical power MOSFET without its body diode. Controls: vgs, vds.
/// Branches: drain-source channel, gate-source, gate-drain.
#[derive(Clone, Debug)]
pub struct Mosfet {
    pub vto: f64,
    pub kp: f64,
    pub lambda: f64,
    /// Width of the subthreshold region in volts.
    pub ksub: f64,
    pub cgs: f64,
    pub cgd_max: f64,
    pub cgd_min: f64,
    /// How quickly the gate-drain capacitance collapses, per volt.
    pub cgd_a: f64,
    /// Threshold drift in volts per kelvin.
    pub vto_tc: f64,
}

impl Mosfet {
    /// The conductance that makes as much thermal noise as the channel does.
    pub fn noise_conductance(&self, vgs: f64, vds: f64) -> f64 {
        let vov = vgs.max(vgs - vds) - self.vto;
        if vov <= 0.0 { 0.0 } else { channel_noise(self.kp * vov, (vds.abs() / vov).min(1.0)) }
    }
}

impl Equations<2, 3> for Mosfet {
    // vto, kp
    const DERIVED: usize = 2;

    fn derive(&self, t: f64, par: &mut [f64]) {
        par[0] = self.vto + self.vto_tc * (t - T_NOMINAL);
        par[1] = self.kp * (t / T_NOMINAL).powf(-1.5);
    }

    #[inline]
    fn eval(&self, [vgs, vds]: [Dual<2>; 2], env: Env, out: &mut [Branch<2>; 3]) {
        let vgd = vgs - vds;
        let (ctl, v, dir) = if vds.v >= 0.0 { (vgs, vds, 1.0) } else { (vgd, -vds, -1.0) };
        let vov = ((ctl - env.par[0]) * (1.0 / self.ksub)).softplus() * self.ksub;
        let shape = if v.v < vov.v { v * (vov - v * 0.5) } else { vov.sq() * 0.5 };
        out[0].i = shape * (v * self.lambda + 1.0) * (env.par[1] * dir);
        out[1].q = vgs * self.cgs;
        let e = 1.0 / self.cgd_a;
        let r = (vgd.v * vgd.v + e * e).sqrt();
        let half = 0.5 * (self.cgd_max - self.cgd_min);
        out[2].q = vgd.chain(
            self.cgd_min * vgd.v + half * (vgd.v + r - e),
            self.cgd_min + half * (1.0 + vgd.v / r),
        );
    }

    #[inline]
    fn limit(&self, u: &mut [f64; 2], last: &[f64], env: Env) {
        let over = (last[0] - env.par[0]).abs();
        u[0] = limit_change(u[0], last[0], 0.5 + over);
        u[1] = limit_change(u[1], last[1], 2.0 + 2.0 * last[1].abs());
    }

    fn depends(&self, m: usize, k: usize) -> bool {
        !(m == 1 && k == 1)
    }
}
