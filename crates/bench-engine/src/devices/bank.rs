//! Transistors evaluated side by side.
//!
//! Amplifier chips and power amplifiers are mostly bipolar transistors, and
//! those are the costliest parts to compute. Taking them [`WIDTH`] at a time
//! lets the processor's vector instructions work on all of them at once.
//! Results are bit-identical whichever instructions are available.

use super::semiconductors::{Bjt, BjtLanes};
use super::{Bases, CommitCtx, EvalCtx, limit_junction};
use crate::lanes::Lanes;

pub const WIDTH: usize = 4;
type L = Lanes<WIDTH>;

/// Values kept per branch between evaluation and commit.
const KEPT: usize = 6;
/// Workspace a bank needs for them.
pub const TANGENTS: usize = 3 * KEPT * WIDTH;

/// Where one transistor sits in the circuit.
#[derive(Clone, Debug)]
pub struct Seat {
    pub bases: Bases,
    pub sign: f64,
    /// Collector, base and emitter.
    pub nodes: [u32; 3],
    pub model: Bjt,
}

pub struct Bank {
    model: BjtLanes<WIDTH>,
    sign: L,
    seats: [Seat; WIDTH],
    /// The seats' bases and nodes again, side by side.
    par: [usize; WIDTH],
    lim: [usize; WIDTH],
    q: [usize; WIDTH],
    nodes: [[usize; WIDTH]; 3],
    /// How many seats are taken; the others repeat the first.
    count: usize,
    tangent: usize,
}

/// Collects `v[at[i] + k]` for every seat `i`.
#[inline(always)]
fn pick(v: &[f64], at: &[usize; WIDTH], k: usize) -> L {
    let mut out = L::ZERO;
    for i in 0..WIDTH {
        out.0[i] = v[at[i] + k];
    }
    out
}

/// [`limit_junction`] where it applies. `p` starts with vt and critical voltage.
#[inline(always)]
fn limit(new: L, old: L, p: &[L; 11]) -> L {
    let jump = p[1].below(new, (new - old).abs(), L::ZERO);
    if !jump.any_above(p[0] * 2.0) {
        return new;
    }
    let mut out = new;
    for i in 0..WIDTH {
        out.0[i] = limit_junction(new.0[i], old.0[i], p[0].0[i], p[1].0[i]);
    }
    out
}

impl Bank {
    /// Takes one to [`WIDTH`] transistors and the position of its workspace.
    pub fn new(seats: &[Seat], tangent: usize) -> Bank {
        let count = seats.len();
        let seats: [Seat; WIDTH] =
            std::array::from_fn(|i| seats.get(i).unwrap_or(&seats[0]).clone());
        Bank {
            model: BjtLanes::gather(seats.each_ref().map(|s| &s.model)),
            sign: Lanes::from_fn(|i| seats[i].sign),
            par: seats.each_ref().map(|s| s.bases.par),
            lim: seats.each_ref().map(|s| s.bases.lim),
            q: seats.each_ref().map(|s| s.bases.q),
            nodes: [0, 1, 2].map(|k| seats.each_ref().map(|s| s.nodes[k] as usize)),
            seats,
            count,
            tangent,
        }
    }

    /// Adds the transistors' linearised currents to the matrix, like
    /// [`super::Nonlinear::eval`].
    pub fn eval(&self, c: &mut EvalCtx) {
        #[cfg(target_arch = "x86_64")]
        if std::is_x86_feature_detected!("avx2") {
            // SAFETY: the processor has what the function requires.
            return unsafe { self.eval_avx2(c) };
        }
        self.eval_lanes(c);
    }

    #[cfg(target_arch = "x86_64")]
    #[target_feature(enable = "avx2")]
    fn eval_avx2(&self, c: &mut EvalCtx) {
        self.eval_lanes(c);
    }

    /// vbe and vbc at a solution.
    #[inline(always)]
    fn controls(&self, x: &[f64]) -> (L, L) {
        let [c, b, e] = &self.nodes;
        let base = pick(x, b, 0);
        ((base - pick(x, e, 0)) * self.sign, (base - pick(x, c, 0)) * self.sign)
    }

    #[inline(always)]
    fn eval_lanes(&self, c: &mut EvalCtx) {
        let (raw_u, raw_w) = self.controls(c.x);
        let mut p = [L::ZERO; 11];
        for (k, p) in p.iter_mut().enumerate() {
            *p = pick(c.par, &self.par, k);
        }

        // Junction limiting only matters far from the solution.
        let (last_u, last_w) = (pick(c.lim, &self.lim, 0), pick(c.lim, &self.lim, 1));
        let (u, w) = (limit(raw_u, last_u, &p), limit(raw_w, last_w, &p));
        for (v, raw) in [(u, raw_u), (w, raw_w)] {
            c.limited |= (v - raw).abs().any_above(raw.abs() * 1e-6 + 1e-9);
        }
        for (i, s) in self.seats[..self.count].iter().enumerate() {
            c.lim[s.bases.lim] = u.0[i];
            c.lim[s.bases.lim + 1] = w.0[i];
        }

        let branches = self.model.eval(&p, u, w);
        let (a, still) = (L::all(c.a), L::all(c.static_weight));
        let (mut offset, mut by_u, mut by_w) = ([L::ZERO; 3], [L::ZERO; 3], [L::ZERO; 3]);
        let kept = &mut c.tangent[self.tangent..self.tangent + TANGENTS];
        for m in 0..3 {
            let b = &branches[m];
            let i0 = b.i - b.gu * u - b.gw * w;
            let q0 = b.q - b.cu * u - b.cw * w;
            let hist = pick(c.hist, &self.q, m);
            offset[m] = (still * i0 + a * (q0 - hist)) * self.sign;
            by_u[m] = still * b.gu + a * b.cu;
            by_w[m] = still * b.gw + a * b.cw;
            let kept = &mut kept[m * KEPT * WIDTH..(m + 1) * KEPT * WIDTH];
            for (to, v) in kept.chunks_exact_mut(WIDTH).zip([i0, q0, b.gu, b.gw, b.cu, b.cw]) {
                to.copy_from_slice(&v.0);
            }
        }
        // Currents into collector and base; the emitter takes the rest.
        let (c_u, c_w) = (by_u[0] - by_u[2], by_w[0] - by_w[2]);
        let (b_u, b_w) = (by_u[1] + by_u[2], by_w[1] + by_w[2]);
        let (into_c, into_b) = (offset[0] - offset[2], offset[1] + offset[2]);
        let entries = [
            -c_w,
            c_u + c_w,
            -c_u,
            -b_w,
            b_u + b_w,
            -b_u,
            c_w + b_w,
            -(c_u + c_w + b_u + b_w),
            c_u + b_u,
        ];
        let into = [into_c, into_b, -(into_c + into_b)];
        for (i, s) in self.seats[..self.count].iter().enumerate() {
            let slots: &[u32; 9] =
                c.slots[s.bases.entry..s.bases.entry + 9].try_into().expect("nine slots");
            for (slot, g) in slots.iter().zip(&entries) {
                c.vals[*slot as usize] += g.0[i];
            }
            for (node, v) in s.nodes.iter().zip(&into) {
                c.b[c.row_pos[*node as usize] as usize] -= v.0[i];
            }
        }
    }

    /// Records charges and currents at an accepted solution, like
    /// [`super::Nonlinear::commit`]. Adds each device's heat, times `weight`, to
    /// `energy`.
    pub fn commit(&self, c: &mut CommitCtx, weight: f64, energy: &mut [f64]) {
        #[cfg(target_arch = "x86_64")]
        if std::is_x86_feature_detected!("avx2") {
            // SAFETY: the processor has what the function requires.
            return unsafe { self.commit_avx2(c, weight, energy) };
        }
        self.commit_lanes(c, weight, energy);
    }

    #[cfg(target_arch = "x86_64")]
    #[target_feature(enable = "avx2")]
    fn commit_avx2(&self, c: &mut CommitCtx, weight: f64, energy: &mut [f64]) {
        self.commit_lanes(c, weight, energy);
    }

    #[inline(always)]
    fn commit_lanes(&self, c: &mut CommitCtx, weight: f64, energy: &mut [f64]) {
        let (u, w) = self.controls(c.x);
        let kept = &c.tangent[self.tangent..self.tangent + TANGENTS];
        let mut power = L::ZERO;
        for (m, across) in [u - w, u, w].into_iter().enumerate() {
            let mut k = [L::ZERO; KEPT];
            let from = &kept[m * KEPT * WIDTH..(m + 1) * KEPT * WIDTH];
            for (k, from) in k.iter_mut().zip(from.chunks_exact(WIDTH)) {
                k.0.copy_from_slice(from);
            }
            let i = k[0] + k[2] * u + k[3] * w;
            let q = k[1] + k[4] * u + k[5] * w;
            let iq = (q - pick(c.hist, &self.q, m)) * c.a;
            let current = (i + iq) * self.sign;
            power = power + i * across;
            for (i, s) in self.seats[..self.count].iter().enumerate() {
                c.q[s.bases.q + m] = q.0[i];
                c.iq[s.bases.q + m] = iq.0[i];
                c.cur[s.bases.cur + m] = current.0[i];
            }
        }
        for (i, s) in self.seats[..self.count].iter().enumerate() {
            c.lim[s.bases.lim] = u.0[i];
            c.lim[s.bases.lim + 1] = w.0[i];
            energy[s.bases.device] += power.0[i] * weight;
        }
    }
}

#[cfg(test)]
mod tests {
    use super::super::semiconductors::Graded;
    use super::super::{Equations, T_NOMINAL};
    use super::*;

    /// Matrix, right-hand side and kept values after evaluating three different
    /// transistors in a bank.
    fn run(bank: &Bank, par: &[f64], eval: impl Fn(&Bank, &mut EvalCtx)) -> [Vec<f64>; 3] {
        let (mut vals, mut b, mut tangent) =
            (vec![0.0; 28], vec![0.0; 10], vec![0.0; bank.tangent + TANGENTS]);
        let mut lim = [0.66, -4.0, 0.7, 0.5, -0.4, -3.0];
        eval(
            bank,
            &mut EvalCtx {
                x: &[0.0, 9.0, 0.66, 0.0, 0.62, 0.7, 0.01, -4.0, -0.3, 0.1],
                lim: &mut lim,
                par,
                ctl: &[],
                aux: &[],
                a: 3e5,
                static_weight: 1.0,
                hist: &[1e-12; 9],
                vals: &mut vals,
                slots: &(1..=27).collect::<Vec<_>>(),
                b: &mut b,
                row_pos: &(0..10).collect::<Vec<_>>(),
                limited: false,
                tangent: &mut tangent,
            },
        );
        [vals, b, tangent]
    }

    #[test]
    fn results_do_not_depend_on_the_instructions_used() {
        let mut par = vec![0.0; 33];
        let seats: Vec<Seat> = (0..3)
            .map(|i| {
                let scale = 1.0 + i as f64;
                let model = Bjt {
                    is: 1e-14 * scale,
                    bf: 200.0,
                    nf: 1.0,
                    per_vaf: 0.01,
                    per_ikf: 20.0,
                    ise: 1e-14,
                    ne: 1.5,
                    br: 4.0,
                    nr: 1.0,
                    per_var: 0.02,
                    per_ikr: 10.0,
                    isc: 1e-13,
                    nc: 1.3,
                    be: Graded::new(5e-12, 0.7, 0.3),
                    bc: Graded::new(4e-12 * scale, 0.6, 0.35),
                    tf: 4e-10,
                    tr: 1e-8,
                    eg: 1.11,
                    xti: 3.0,
                    xtb: 1.5,
                };
                model.derive(T_NOMINAL + scale, &mut par[11 * i..11 * i + 11]);
                let bases =
                    Bases { entry: 9 * i, q: 3 * i, lim: 2 * i, par: 11 * i, ..Bases::default() };
                let n = 3 * i as u32;
                let sign = if i == 2 { -1.0 } else { 1.0 };
                Seat { bases, sign, nodes: [n + 1, n + 2, n + 3], model }
            })
            .collect();
        let bank = Bank::new(&seats, 0);
        let bits = |r: [Vec<f64>; 3]| r.map(|v| v.iter().map(|x| x.to_bits()).collect::<Vec<_>>());
        let best = bits(run(&bank, &par, |b, c| b.eval(c)));
        let plain = bits(run(&bank, &par, |b, c| b.eval_lanes(c)));
        assert_eq!(best, plain);
        assert!(plain[0].iter().filter(|b| **b != 0).count() > 20);
    }
}
