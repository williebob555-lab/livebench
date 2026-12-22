//! Junction devices: diode, Gummel-Poon BJT, JFET and power MOSFET.

use super::*;

/// Depletion charge of a graded junction, continued smoothly past `0.5 * vj`.
#[inline(always)]
fn depletion<const K: usize>(v: Dual<K>, cj: f64, vj: f64, m: f64) -> Dual<K> {
    const FC: f64 = 0.5;
    if cj == 0.0 {
        return Dual::c(0.0);
    }
    if v.v < FC * vj {
        let s = Dual::c(1.0) - v * (1.0 / vj);
        // (1 - (1 - v/vj)^(1-m)) * cj * vj / (1 - m), with one `powf`.
        let p = s.v.powf(-m);
        let q = cj * vj / (1.0 - m) * (1.0 - s.v * p);
        v.chain(q, cj * p)
    } else {
        let f1 = cj * vj / (1.0 - m) * (1.0 - (1.0 - FC).powf(1.0 - m));
        let f2 = (1.0 - FC).powf(1.0 + m);
        let f3 = 1.0 - FC * (1.0 + m);
        let x0 = FC * vj;
        let q = f1 + cj / f2 * (f3 * (v.v - x0) + m / (2.0 * vj) * (v.v * v.v - x0 * x0));
        v.chain(q, cj / f2 * (f3 + m * v.v / vj))
    }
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
    pub cj: f64,
    pub vj: f64,
    pub m: f64,
    pub tt: f64,
    pub eg: f64,
    pub xti: f64,
}

impl Equations<1, 1> for Diode {
    // is, n·Vt, critical voltage, nbv·Vt
    const DERIVED: usize = 4;

    fn derive(&self, t: f64, par: &mut [f64]) {
        let vt = BOLTZMANN_OVER_Q * t;
        par[0] = scale_is(self.is, t, self.n, self.eg, self.xti);
        par[1] = self.n * vt;
        par[2] = critical(par[1], par[0]);
        par[3] = self.nbv * vt;
    }

    #[inline]
    fn eval(&self, [v]: [Dual<1>; 1], env: Env, out: &mut [Branch<1>; 1]) {
        let p = env.par;
        let mut i = ((v * (1.0 / p[1])).exp() - 1.0) * p[0];
        let forward = i;
        if self.bv.is_finite() && v.v < -0.5 * self.bv {
            i = i - ((-v - self.bv) * (1.0 / p[3])).exp() * self.ibv;
        }
        out[0].i = i;
        out[0].q = depletion(v, self.cj, self.vj, self.m) + forward * self.tt;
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
    pub vaf: f64,
    pub ikf: f64,
    pub ise: f64,
    pub ne: f64,
    pub br: f64,
    pub nr: f64,
    pub var: f64,
    pub ikr: f64,
    pub isc: f64,
    pub nc: f64,
    pub cje: f64,
    pub vje: f64,
    pub mje: f64,
    pub cjc: f64,
    pub vjc: f64,
    pub mjc: f64,
    pub tf: f64,
    pub tr: f64,
    pub eg: f64,
    pub xti: f64,
    pub xtb: f64,
}

impl Equations<2, 3> for Bjt {
    // vt, is, bf, br, ise, isc, critical
    const DERIVED: usize = 7;

    fn derive(&self, t: f64, par: &mut [f64]) {
        let r = t / T_NOMINAL;
        let vt = BOLTZMANN_OVER_Q * t;
        let gain = r.powf(self.xtb);
        par[0] = vt;
        par[1] = scale_is(self.is, t, 1.0, self.eg, self.xti);
        par[2] = self.bf * gain;
        par[3] = self.br * gain;
        par[4] = scale_is(self.ise, t, self.ne, self.eg, self.xti) / gain;
        par[5] = scale_is(self.isc, t, self.nc, self.eg, self.xti) / gain;
        par[6] = critical(vt, par[1]);
    }

    #[inline]
    fn eval(&self, [vbe, vbc]: [Dual<2>; 2], env: Env, out: &mut [Branch<2>; 3]) {
        let p = env.par;
        let ivt = 1.0 / p[0];
        let ibf = ((vbe * (ivt / self.nf)).exp() - 1.0) * p[1];
        let ibr = ((vbc * (ivt / self.nr)).exp() - 1.0) * p[1];
        // Base-width modulation, kept positive for wild Newton iterates.
        let early = Dual::c(1.0) - vbc * (1.0 / self.vaf) - vbe * (1.0 / self.var);
        let q1 = if early.v > 0.05 { early.recip() } else { Dual::c(20.0) };
        let q2 = ibf * (1.0 / self.ikf) + ibr * (1.0 / self.ikr);
        let root = (q2 * 4.0 + 1.0).v.max(1e-9);
        let root = (q2 * 4.0).chain(root, 1.0).sqrt();
        let qb = q1 * (root + 1.0) * 0.5;
        let iqb = qb.recip();
        out[0].i = (ibf - ibr) * iqb;
        let mut ibe = ibf * (1.0 / p[2]);
        if self.ise > 0.0 {
            ibe += ((vbe * (ivt / self.ne)).exp() - 1.0) * p[4];
        }
        let mut ibc = ibr * (1.0 / p[3]);
        if self.isc > 0.0 {
            ibc += ((vbc * (ivt / self.nc)).exp() - 1.0) * p[5];
        }
        out[1].i = ibe;
        out[1].q = depletion(vbe, self.cje, self.vje, self.mje) + ibf * iqb * self.tf;
        out[2].i = ibc;
        out[2].q = depletion(vbc, self.cjc, self.vjc, self.mjc) + ibr * self.tr;
    }

    #[inline]
    fn limit(&self, u: &mut [f64; 2], last: &[f64], env: Env) {
        for k in 0..2 {
            u[k] = limit_junction(u[k], last[k], env.par[0], env.par[6]);
        }
    }

    fn depends(&self, _m: usize, _k: usize) -> bool {
        true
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
    pub cgs: f64,
    pub cgd: f64,
    pub pb: f64,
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
        out[1].q = depletion(vgs, self.cgs, self.pb, 0.5);
        out[2].i = ((vgd * ivt).exp() - 1.0) * p[1];
        out[2].q = depletion(vgd, self.cgd, self.pb, 0.5);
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
