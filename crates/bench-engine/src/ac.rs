//! Small-signal analysis: how a circuit responds to each frequency.

use crate::devices::EvalCtx;
use crate::error::EngineError;
use crate::netlist::Net;
use crate::sim::Simulation;
use crate::solver::{Conductances, stamp_linear};
use serde::Serialize;
use std::f64::consts::TAU;
use std::ops::{Add, Div, Mul, Sub};

/// Gain and phase at one frequency.
#[derive(Clone, Copy, Debug, Serialize)]
pub struct Response {
    pub frequency: f64,
    /// Output amplitude for an input amplitude of 1.
    pub gain: f64,
    /// Phase shift in degrees, -180 to 180.
    pub phase: f64,
}

#[derive(Clone, Copy)]
struct C(f64, f64);
impl Add for C {
    type Output = C;
    fn add(self, o: C) -> C {
        C(self.0 + o.0, self.1 + o.1)
    }
}
impl Sub for C {
    type Output = C;
    fn sub(self, o: C) -> C {
        C(self.0 - o.0, self.1 - o.1)
    }
}
impl Mul for C {
    type Output = C;
    fn mul(self, o: C) -> C {
        C(self.0 * o.0 - self.1 * o.1, self.0 * o.1 + self.1 * o.0)
    }
}
impl Div for C {
    type Output = C;
    fn div(self, o: C) -> C {
        let d = o.0 * o.0 + o.1 * o.1;
        C((self.0 * o.0 + self.1 * o.1) / d, (self.1 * o.0 - self.0 * o.1) / d)
    }
}

/// Solves a dense complex system in place by elimination with pivoting.
fn solve(a: &mut [C], b: &mut [C], n: usize) -> bool {
    for k in 0..n {
        let size = |c: C| c.0.abs() + c.1.abs();
        let p =
            (k..n).max_by(|&i, &j| size(a[i * n + k]).total_cmp(&size(a[j * n + k]))).unwrap_or(k);
        if size(a[p * n + k]) < 1e-300 {
            return false;
        }
        if p != k {
            for j in 0..n {
                a.swap(k * n + j, p * n + j);
            }
            b.swap(k, p);
        }
        for i in k + 1..n {
            if size(a[i * n + k]) == 0.0 {
                continue;
            }
            let m = a[i * n + k] / a[k * n + k];
            for j in k + 1..n {
                a[i * n + j] = a[i * n + j] - m * a[k * n + j];
            }
            b[i] = b[i] - m * b[k];
        }
    }
    for k in (0..n).rev() {
        let mut y = b[k];
        for j in k + 1..n {
            y = y - a[k * n + j] * b[j];
        }
        b[k] = y / a[k * n + k];
    }
    true
}

impl Simulation {
    /// Response from a source device to the voltage between two nets, for small
    /// signals around the settled state. Every other source stays still.
    pub fn frequency_response(
        &self,
        source: &str,
        output: (Net, Net),
        frequencies: &[f64],
    ) -> Result<Vec<Response>, EngineError> {
        let s = self.settled()?;
        let c = &*s.circuit;
        let device = *c
            .index
            .get(source)
            .ok_or_else(|| EngineError::UnknownDevice { device: source.into() })?;
        let drive = c
            .vsources
            .iter()
            .find(|v| v.device == device)
            .ok_or_else(|| EngineError::NotAPort { device: source.into() })?;
        let unknown =
            |net: Net| c.net_unknown.get(&net).copied().ok_or(EngineError::UnknownNet { net });
        let (plus, minus) = (unknown(output.0)? as usize, unknown(output.1)? as usize);

        // Conductances and capacitances, collected separately.
        let count = c.entries.len();
        let mut g = Conductances::default();
        g.update(&s);
        let g = g.values;
        let slots: Vec<u32> = (1..=count as u32).collect();
        let collect = |a: f64, weight: f64| {
            let mut vals = vec![0.0; count + 1];
            stamp_linear(c, &g, a, |e, v| vals[e + 1] += v);
            if weight == 0.0 {
                // What does not scale with `a` is not a capacitance.
                stamp_linear(c, &g, 0.0, |e, v| vals[e + 1] -= v);
            }
            let mut ctx = EvalCtx {
                x: &s.x,
                lim: &mut s.lim.clone(),
                par: &s.par,
                ctl: &s.ctl,
                aux: &s.aux,
                a,
                static_weight: weight,
                hist: &vec![0.0; c.nq],
                vals: &mut vals,
                slots: &slots[c.linear_entries..],
                b: &mut vec![0.0; c.n + 1],
                row_pos: &(0..=c.n as u32).collect::<Vec<_>>(),
                limited: false,
                tangent: &mut vec![0.0; c.tangents],
            };
            c.evaluate(&mut ctx);
            vals
        };
        let conductance = collect(0.0, 1.0);
        let capacitance = collect(1.0, 0.0);

        let n = c.n;
        let mut a = vec![C(0.0, 0.0); n * n];
        let mut b = vec![C(0.0, 0.0); n];
        frequencies
            .iter()
            .map(|&f| {
                let w = TAU * f;
                a.fill(C(0.0, 0.0));
                for (e, &(r, k)) in c.entries.iter().enumerate() {
                    if r != 0 && k != 0 {
                        let i = (r as usize - 1) * n + k as usize - 1;
                        a[i] = a[i] + C(conductance[e + 1], w * capacitance[e + 1]);
                    }
                }
                for k in &c.resonators {
                    let y = C(1.0, 0.0) / C(k.r, w * k.l - 1.0 / (w * k.c));
                    for (r, k, y) in [
                        (k.a, k.a, y),
                        (k.b, k.b, y),
                        (k.a, k.b, C(-y.0, -y.1)),
                        (k.b, k.a, C(-y.0, -y.1)),
                    ] {
                        if r != 0 && k != 0 {
                            let i = (r as usize - 1) * n + k as usize - 1;
                            a[i] = a[i] + y;
                        }
                    }
                }
                b.fill(C(0.0, 0.0));
                b[drive.branch as usize - 1] = C(1.0, 0.0);
                if !solve(&mut a, &mut b, n) {
                    return Err(EngineError::Undetermined { nets: vec![], devices: vec![] });
                }
                let at = |u: usize| if u == 0 { C(0.0, 0.0) } else { b[u - 1] };
                let v = at(plus) - at(minus);
                Ok(Response {
                    frequency: f,
                    gain: v.0.hypot(v.1),
                    phase: v.1.atan2(v.0).to_degrees(),
                })
            })
            .collect()
    }
}
