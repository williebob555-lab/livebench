//! Nonlinear device equations.
//!
//! A device is a set of branches whose current and stored charge depend on a few
//! control quantities. Each control is the difference of two unknowns, normally
//! a voltage between two nodes.

use crate::dual::Dual;

pub mod bank;
pub mod blocks;
pub mod semiconductors;
pub mod tubes;

pub const BOLTZMANN_OVER_Q: f64 = 8.617_333_262e-5;
pub const KELVIN: f64 = 273.15;
/// Temperature at which datasheet and SPICE parameters are given: 27 °C.
pub const T_NOMINAL: f64 = 300.15;

/// Current and stored charge of one branch.
#[derive(Clone, Copy)]
pub struct Branch<const K: usize> {
    pub i: Dual<K>,
    pub q: Dual<K>,
}
impl<const K: usize> Default for Branch<K> {
    #[inline(always)]
    fn default() -> Self {
        Self { i: Dual::c(0.0), q: Dual::c(0.0) }
    }
}

/// Values a device can read besides its controls.
#[derive(Clone, Copy)]
pub struct Env<'a> {
    /// Output of [`Equations::derive`].
    pub par: &'a [f64],
    /// The device's parameters as currently set by the user.
    pub ctl: &'a [f64],
    /// The device's latched states, such as a tripped protection.
    pub aux: &'a [f64],
}

pub trait Equations<const K: usize, const M: usize>: Send + Sync + 'static {
    /// How many temperature-dependent values [`Equations::derive`] produces.
    const DERIVED: usize = 0;

    /// Computes temperature-dependent values. `t` is in kelvin.
    fn derive(&self, _t: f64, _par: &mut [f64]) {}

    fn eval(&self, u: [Dual<K>; K], env: Env, out: &mut [Branch<K>; M]);

    /// Keeps a Newton update within the region where the linearisation means
    /// something. `last` holds the controls of the previous iteration.
    fn limit(&self, _u: &mut [f64; K], _last: &[f64], _env: Env) {}

    /// Whether branch `m` depends on control `k`.
    fn depends(&self, _m: usize, _k: usize) -> bool {
        true
    }
}

pub struct EvalCtx<'a> {
    pub x: &'a [f64],
    pub lim: &'a mut [f64],
    pub par: &'a [f64],
    pub ctl: &'a [f64],
    pub aux: &'a [f64],
    /// Reciprocal of the implicit step, or 0 at DC.
    pub a: f64,
    /// Weight of the static currents: 1, or 0 to collect only capacitances.
    pub static_weight: f64,
    pub hist: &'a [f64],
    pub vals: &'a mut [f64],
    pub slots: &'a [u32],
    pub b: &'a mut [f64],
    pub row_pos: &'a [u32],
    pub limited: bool,
    /// Where devices leave their linearisation for [`Nonlinear::commit`].
    pub tangent: &'a mut [f64],
}

pub struct CommitCtx<'a> {
    pub x: &'a [f64],
    pub lim: &'a mut [f64],
    pub a: f64,
    pub hist: &'a [f64],
    pub q: &'a mut [f64],
    pub iq: &'a mut [f64],
    pub cur: &'a mut [f64],
    /// Linearisations left by the last evaluation.
    pub tangent: &'a [f64],
}

/// Where a device's data lives in the shared arrays.
#[derive(Clone, Copy, Debug, Default)]
pub struct Bases {
    pub entry: usize,
    pub q: usize,
    pub lim: usize,
    pub par: usize,
    pub cur: usize,
    pub ctl: usize,
    pub aux: usize,
    pub tangent: usize,
    pub device: usize,
}

pub trait Nonlinear: Send + Sync {
    fn bases(&self) -> &Bases;
    /// Tells the device where its matrix entries begin.
    fn set_entry(&mut self, entry: usize);
    /// How many temperature-dependent values it has.
    fn derived(&self) -> usize;
    fn pattern(&self) -> Vec<(u32, u32)>;
    /// Unknowns that belong together electrically.
    fn links(&self) -> Vec<(u32, u32)>;
    fn derive(&self, t: f64, par: &mut [f64]);
    fn eval(&self, c: &mut EvalCtx);
    /// Records charges and currents at an accepted solution and returns the
    /// power turned into heat. Uses the linearisation the solution was found
    /// with, so the recorded currents balance exactly at every node.
    fn commit(&self, c: &mut CommitCtx) -> f64;
}

/// A set of equations wired into a circuit.
pub struct Instance<E, const K: usize, const M: usize> {
    pub eq: E,
    pub bases: Bases,
    /// `1.0`, or `-1.0` for the complementary polarity (PNP, P-channel).
    pub sign: f64,
    pub controls: [(u32, u32); K],
    pub branches: [(u32, u32); M],
    /// Branches that are real current paths and therefore produce heat.
    pub heats: [bool; M],
}

impl<E: Equations<K, M>, const K: usize, const M: usize> Instance<E, K, M> {
    /// Collector, base and emitter (or drain, gate and source) if this is wired
    /// like a transistor, with controls be and bc and branches ce, be and bc.
    /// Its matrix entries can then be summed into nine before they are placed.
    #[inline(always)]
    fn transistor(&self) -> Option<[u32; 3]> {
        if K != 2 || M != 3 {
            return None;
        }
        let ((c, e), (b, _)) = (self.branches[0], self.controls[0]);
        let wired =
            self.controls[..] == [(b, e), (b, c)] && self.branches[..] == [(c, e), (b, e), (b, c)];
        wired.then_some([c, b, e])
    }

    #[inline(always)]
    fn controls_at(&self, x: &[f64]) -> [f64; K] {
        let mut u = [0.0; K];
        for k in 0..K {
            let (p, m) = self.controls[k];
            u[k] = self.sign * (x[p as usize] - x[m as usize]);
        }
        u
    }

    #[inline(always)]
    fn evaluate(&self, u: &[f64; K], env: Env) -> [Branch<K>; M] {
        let mut out = [Branch::default(); M];
        let mut duals = [Dual::c(0.0); K];
        for k in 0..K {
            duals[k] = Dual::var(u[k], k);
        }
        self.eq.eval(duals, env, &mut out);
        out
    }
}

impl<E: Equations<K, M>, const K: usize, const M: usize> Nonlinear for Instance<E, K, M> {
    fn bases(&self) -> &Bases {
        &self.bases
    }

    fn set_entry(&mut self, entry: usize) {
        self.bases.entry = entry;
    }

    fn derived(&self) -> usize {
        E::DERIVED
    }

    fn pattern(&self) -> Vec<(u32, u32)> {
        let mut out = Vec::new();
        if let Some(t) = self.transistor() {
            return t.iter().flat_map(|&r| t.map(|c| (r, c))).collect();
        }
        for m in 0..M {
            for k in 0..K {
                if self.eq.depends(m, k) {
                    let ((ra, rb), (p, n)) = (self.branches[m], self.controls[k]);
                    out.extend([(ra, p), (ra, n), (rb, p), (rb, n)]);
                }
            }
        }
        out
    }

    fn links(&self) -> Vec<(u32, u32)> {
        self.controls.iter().chain(&self.branches).copied().collect()
    }

    fn derive(&self, t: f64, par: &mut [f64]) {
        self.eq.derive(t, par);
    }

    fn eval(&self, c: &mut EvalCtx) {
        let bs = &self.bases;
        let raw = self.controls_at(c.x);
        let env = Env {
            par: &c.par[bs.par..bs.par + E::DERIVED],
            ctl: &c.ctl[bs.ctl..],
            aux: &c.aux[bs.aux..],
        };
        let last = &mut c.lim[bs.lim..bs.lim + K];
        let mut u = raw;
        self.eq.limit(&mut u, last, env);
        for k in 0..K {
            if (u[k] - raw[k]).abs() > 1e-9 + 1e-6 * raw[k].abs() {
                c.limited = true;
            }
            last[k] = u[k];
        }
        let out = self.evaluate(&u, env);
        // Per branch, the constant and the slopes of its linearised current.
        let mut offset = [0.0; M];
        let mut slope = [[0.0; K]; M];
        let tangent = &mut c.tangent[bs.tangent..bs.tangent + M * (2 + 2 * K)];
        let hist = &c.hist[bs.q..bs.q + M];
        for m in 0..M {
            let br = &out[m];
            let line = &mut tangent[m * (2 + 2 * K)..(m + 1) * (2 + 2 * K)];
            let (mut i0, mut q0) = (br.i.v, br.q.v);
            for k in 0..K {
                i0 -= br.i.d[k] * u[k];
                q0 -= br.q.d[k] * u[k];
                line[2 + k] = br.i.d[k];
                line[2 + K + k] = br.q.d[k];
                slope[m][k] = c.static_weight * br.i.d[k] + c.a * br.q.d[k];
            }
            line[0] = i0;
            line[1] = q0;
            offset[m] = self.sign * (c.static_weight * i0 + c.a * (q0 - hist[m]));
        }
        if let Some(t) = self.transistor() {
            // Currents into collector and base; the emitter takes the rest.
            let into = [offset[0] - offset[2], offset[1] + offset[2]];
            let by = |k: usize| [slope[0][k] - slope[2][k], slope[1][k] + slope[2][k]];
            let (be, bc) = (by(0), by(1));
            let slots: &[u32; 9] = c.slots[bs.entry..bs.entry + 9].try_into().expect("nine slots");
            let rows = [
                [-bc[0], be[0] + bc[0], -be[0]],
                [-bc[1], be[1] + bc[1], -be[1]],
                [bc[0] + bc[1], -(be[0] + bc[0] + be[1] + bc[1]), be[0] + be[1]],
            ];
            for (s, g) in slots.iter().zip(rows.as_flattened()) {
                c.vals[*s as usize] += g;
            }
            for (t, i) in t.iter().zip([into[0], into[1], -(into[0] + into[1])]) {
                c.b[c.row_pos[*t as usize] as usize] -= i;
            }
            return;
        }
        let mut e = bs.entry;
        for m in 0..M {
            for k in 0..K {
                if !self.eq.depends(m, k) {
                    continue;
                }
                let g = slope[m][k];
                let s: &[u32; 4] = c.slots[e..e + 4].try_into().expect("four slots");
                c.vals[s[0] as usize] += g;
                c.vals[s[1] as usize] -= g;
                c.vals[s[2] as usize] -= g;
                c.vals[s[3] as usize] += g;
                e += 4;
            }
            let (ra, rb) = self.branches[m];
            c.b[c.row_pos[ra as usize] as usize] -= offset[m];
            c.b[c.row_pos[rb as usize] as usize] += offset[m];
        }
    }

    fn commit(&self, c: &mut CommitCtx) -> f64 {
        let bs = &self.bases;
        let u = self.controls_at(c.x);
        c.lim[bs.lim..bs.lim + K].copy_from_slice(&u);
        let tangent = &c.tangent[bs.tangent..bs.tangent + M * (2 + 2 * K)];
        let mut heat = 0.0;
        for m in 0..M {
            let line = &tangent[m * (2 + 2 * K)..(m + 1) * (2 + 2 * K)];
            let (mut i, mut q) = (line[0], line[1]);
            for k in 0..K {
                i += line[2 + k] * u[k];
                q += line[2 + K + k] * u[k];
            }
            let iq = c.a * (q - c.hist[bs.q + m]);
            c.q[bs.q + m] = q;
            c.iq[bs.q + m] = iq;
            c.cur[bs.cur + m] = self.sign * (i + iq);
            if self.heats[m] {
                let (a, b) = self.branches[m];
                heat += self.sign * i * (c.x[a as usize] - c.x[b as usize]);
            }
        }
        heat
    }
}

/// SPICE's junction limiting: large forward steps advance logarithmically.
#[inline(always)]
pub fn limit_junction(new: f64, old: f64, vt: f64, critical: f64) -> f64 {
    if new > critical && (new - old).abs() > 2.0 * vt {
        if old > 0.0 {
            let arg = 1.0 + (new - old) / vt;
            if arg > 0.0 { old + vt * arg.ln() } else { critical }
        } else {
            vt * (new / vt).max(1e-9).ln()
        }
    } else {
        new
    }
}

/// Limits a change to `max` in either direction.
#[inline(always)]
pub fn limit_change(new: f64, old: f64, max: f64) -> f64 {
    new.clamp(old - max, old + max)
}

#[cfg(test)]
mod tests {
    use super::blocks::*;
    use super::semiconductors::*;
    use super::tubes::*;
    use super::*;

    /// Compares every derivative with a finite difference.
    fn check<E: Equations<K, M>, const K: usize, const M: usize>(
        name: &str,
        eq: &E,
        points: &[[f64; K]],
    ) {
        let mut par = vec![0.0; E::DERIVED];
        eq.derive(T_NOMINAL, &mut par);
        let ctl = [5.0, 1.0, 1.0, 0.0];
        let env = Env { par: &par, ctl: &ctl, aux: &[0.0] };
        let at = |u: [f64; K]| {
            let mut out = [Branch::default(); M];
            let mut d = [Dual::c(0.0); K];
            for k in 0..K {
                d[k] = Dual::var(u[k], k);
            }
            eq.eval(d, env, &mut out);
            out
        };
        for u in points {
            let exact = at(*u);
            for k in 0..K {
                let h = 1e-6 * u[k].abs().max(0.1);
                let (mut lo, mut hi) = (*u, *u);
                lo[k] -= h;
                hi[k] += h;
                let (lo, hi) = (at(lo), at(hi));
                for m in 0..M {
                    for (what, a, b, e) in [
                        ("i", lo[m].i.v, hi[m].i.v, exact[m].i.d[k]),
                        ("q", lo[m].q.v, hi[m].q.v, exact[m].q.d[k]),
                    ] {
                        let n = (b - a) / (2.0 * h);
                        let slack =
                            1e-4 * n.abs().max(e.abs()) + 1e-9 * (a.abs() + b.abs()) / h + 1e-22;
                        assert!(
                            (n - e).abs() <= slack,
                            "{name} at {u:?}: d{what}{m}/du{k} is {e}, not {n}"
                        );
                        if !eq.depends(m, k) {
                            assert_eq!(e, 0.0, "{name}: branch {m} depends on control {k}");
                        }
                    }
                }
            }
        }
    }

    #[test]
    fn devices_agree_with_their_derivatives() {
        let mos = Mosfet {
            vto: 2.0,
            kp: 0.2,
            lambda: 5e-3,
            ksub: 0.05,
            cgs: 4e-11,
            cgd_max: 4e-11,
            cgd_min: 4e-12,
            cgd_a: 1.0,
            vto_tc: 0.0,
        };
        check("mosfet", &mos, &[[0.0, 0.01], [3.0, 0.3], [3.0, 8.0], [1.0, -4.0], [5.0, -0.2]]);
        let jfet = Jfet {
            vto: -2.0,
            beta: 1e-3,
            lambda: 5e-3,
            is: 1e-14,
            gs: Graded::new(4e-12, 0.8, 0.5),
            gd: Graded::new(3e-12, 0.8, 0.5),
        };
        check("jfet", &jfet, &[[-1.0, -9.0], [-0.5, -0.7], [-3.0, -1.0], [0.5, 0.3]]);
        let bjt = Bjt {
            is: 1e-14,
            bf: 200.0,
            nf: 1.0,
            per_vaf: 1.0 / 70.0,
            per_ikf: 1.0 / 0.05,
            ise: 1e-14,
            ne: 1.5,
            br: 4.0,
            nr: 1.0,
            per_var: 1.0 / 30.0,
            per_ikr: 1.0 / 0.1,
            isc: 1e-13,
            nc: 1.3,
            be: Graded::new(5e-12, 0.7, 0.3),
            bc: Graded::new(4e-12, 0.6, 0.35),
            tf: 4e-10,
            tr: 1e-8,
            eg: 1.11,
            xti: 3.0,
            xtb: 1.5,
        };
        check("bjt", &bjt, &[[0.65, -5.0], [0.7, 0.6], [-1.0, 0.5], [-2.0, -3.0]]);
        let diode = Diode {
            is: 1e-9,
            n: 1.8,
            bv: 10.0,
            ibv: 1e-3,
            nbv: 2.0,
            junction: Graded::new(4e-12, 0.7, 0.4),
            tt: 1e-8,
            eg: 1.11,
            xti: 3.0,
        };
        check("diode", &diode, &[[0.6], [0.1], [-3.0], [-10.05]]);
        let k = Koren {
            mu: 100.0,
            ex: 1.4,
            kg1: 1060.0,
            kp: 600.0,
            kvb: 300.0,
            vct: 0.0,
            grid_k: 6e-4,
            grid_on: 0.0,
        };
        check(
            "triode",
            &Triode(k.clone()),
            &[[-1.5, 200.0], [0.5, 100.0], [-4.0, 10.0], [0.0, -5.0]],
        );
        check(
            "pentode",
            &Pentode { koren: Koren { mu: 11.0, kvb: 24.0, kp: 60.0, ..k }, kg2: 4200.0 },
            &[[-20.0, 300.0, 250.0], [1.0, 250.0, 20.0], [-5.0, 100.0, -3.0]],
        );
        let op = OpAmp {
            gm: 3e-4,
            i_max: 2e-4,
            cc: 2e-11,
            g_load: 1e-9,
            offset: 0.0,
            headroom_high: 1.5,
            headroom_low: 1.5,
            r_out: 100.0,
            i_short: 0.03,
            i_quiescent: 1e-3,
            v_min: 2.5,
        };
        check(
            "opamp",
            &op,
            &[
                [1e-3, 15.0, 14.0, 30.0],
                [1.0, 28.6, 20.0, 30.0],
                [-0.5, 1.4, 3.0, 30.0],
                [0.1, 1.0, 1.0, 3.2],
            ],
        );
        check(
            "supply",
            &Supply { r_out: 0.005, i_sink: 1e-3, voltage: 0, limit: 1, on: 2 },
            &[[4.9, 0.3], [2.0, 1.1], [6.0, -0.01]],
        );
        check(
            "regulator",
            &Regulator {
                v_ref: 5.0,
                dropout: 2.0,
                i_limit: 1.5,
                r_out: 0.01,
                feedthrough: 2e-4,
                i_bias: 5e-3,
                t_shutdown: 150.0,
            },
            &[[5.0, 5.0, 0.2], [1.0, 4.0, 0.3], [9.0, 5.1, 0.0]],
        );
        check("core", &Core { l_mag: 10.0, flux_sat: 1.0 }, &[[0.2], [-1.3]]);
        check("coil", &SaturatingFlux { l: 1e-3, i_bend: 2.0, residual: 0.05 }, &[[0.5], [-4.0]]);
    }
}
