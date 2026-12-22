//! Behavioural blocks: op-amp, bench supply, regulator and magnetic cores.

use super::*;

/// Smooth `min(a, b)` in the form `a + b - sqrt(a² + b² + e)`, zero exactly
/// where one of them is zero and the other positive. This expresses "whichever
/// limit is reached first" without a mode switch the solver could trip over.
#[inline(always)]
fn either<const K: usize>(a: Dual<K>, b: Dual<K>, eps: f64) -> Dual<K> {
    a + b - (a.sq() + b.sq() + eps).sqrt()
}

/// Op-amp with real supply pins. Controls: differential input, gain node,
/// output and positive supply, the last three measured from the negative supply.
/// Branches: input stage into the gain node, gain node load, output from the
/// positive supply, output to the negative supply, quiescent current.
#[derive(Clone, Debug)]
pub struct OpAmp {
    /// Input stage transconductance and its maximum current (slew limit).
    pub gm: f64,
    pub i_max: f64,
    /// Compensation capacitor and DC load at the gain node.
    pub cc: f64,
    pub g_load: f64,
    pub offset: f64,
    /// How close the output gets to each supply.
    pub headroom_high: f64,
    pub headroom_low: f64,
    pub r_out: f64,
    pub i_short: f64,
    pub i_quiescent: f64,
    /// Supply below which the part is not operating.
    pub v_min: f64,
}

impl Equations<4, 5> for OpAmp {
    #[inline]
    fn eval(&self, [vd, vg, vo, vs]: [Dual<4>; 4], _env: Env, out: &mut [Branch<4>; 5]) {
        // Everything fades out smoothly as the supply disappears.
        let alive = if vs.v > 0.0 {
            let r = vs * (1.0 / self.v_min);
            (r.sq() + 1e-12).sqrt().sat()
        } else {
            Dual::c(0.0)
        };
        let drive = (vd + self.offset) * (self.gm / self.i_max);
        out[0].i = drive.sat() * alive * self.i_max;

        let mid = vs * 0.5;
        let from_mid = vg - mid;
        const CLAMP_WIDTH: f64 = 0.02;
        const CLAMP_G: f64 = 0.05;
        let high = (mid - self.headroom_high).pos(0.05);
        let low = -(mid - self.headroom_low).pos(0.05);
        let over = ((from_mid - high) * (1.0 / CLAMP_WIDTH)).softplus();
        let under = ((low - from_mid) * (1.0 / CLAMP_WIDTH)).softplus();
        out[1].i = from_mid * self.g_load + (over - under) * (CLAMP_WIDTH * CLAMP_G);
        out[1].q = from_mid * self.cc;

        let wanted = (vg - vo) * (1.0 / (self.r_out * self.i_short));
        let io = wanted.sat() * self.i_short;
        let eps = 0.02 * self.i_quiescent;
        out[2].i = io.pos(eps);
        out[3].i = (-io).pos(eps);
        out[4].i = alive * self.i_quiescent;
    }

    #[inline]
    fn limit(&self, u: &mut [f64; 4], last: &[f64], _env: Env) {
        let linear = self.i_max / self.gm;
        u[0] = limit_change(u[0], last[0], 4.0 * linear + 0.5 * last[0].abs());
        // Do not let the gain node or output jump by more than the supply.
        let span = 2.0 + 0.5 * last[3].abs();
        for k in 1..4 {
            u[k] = limit_change(u[k], last[k], span);
        }
    }

    fn depends(&self, m: usize, k: usize) -> bool {
        match m {
            0 => k == 0 || k == 3,
            1 => k == 1 || k == 3,
            2 | 3 => k == 1 || k == 2,
            _ => k == 3,
        }
    }
}

/// Bench supply. The first latched state is the over-current trip. Controls: output voltage, output current.
/// Branches: the current into the plus terminal, and the regulation law.
#[derive(Clone, Debug)]
pub struct Supply {
    pub r_out: f64,
    /// Current the output can absorb when something pushes back.
    pub i_sink: f64,
    /// Positions of voltage, current limit and on/off among the parameters.
    pub voltage: usize,
    pub limit: usize,
    pub on: usize,
}

impl Equations<2, 2> for Supply {
    #[inline]
    fn eval(&self, [v, i]: [Dual<2>; 2], env: Env, out: &mut [Branch<2>; 2]) {
        out[0].i = i;
        if env.ctl[self.on] < 0.5 || env.aux[0] > 0.5 {
            out[1].i = i;
            return;
        }
        let short_of_voltage = -v - i * self.r_out + env.ctl[self.voltage];
        let spare_current = -i + env.ctl[self.limit];
        let f = either(short_of_voltage, spare_current, 1e-10);
        out[1].i = -either(-f, i + self.i_sink, 1e-10);
    }
}

/// Three-terminal series regulator. Controls: input-output, output-adjust and
/// pass current. Branches: pass current, bias current, regulation law.
#[derive(Clone, Debug)]
pub struct Regulator {
    pub v_ref: f64,
    pub dropout: f64,
    pub i_limit: f64,
    pub r_out: f64,
    pub i_bias: f64,
    /// Junction temperature in °C at which it shuts itself down.
    pub t_shutdown: f64,
}

impl Equations<3, 3> for Regulator {
    // current limit after thermal shutdown
    const DERIVED: usize = 1;

    fn derive(&self, t: f64, par: &mut [f64]) {
        let over = (t - KELVIN - self.t_shutdown) / 2.0;
        par[0] = self.i_limit * (1e-4 + 1.0 / (1.0 + over.exp()));
    }

    #[inline]
    fn eval(&self, [vio, voa, i]: [Dual<3>; 3], env: Env, out: &mut [Branch<3>; 3]) {
        out[0].i = i;
        // Bias flows only when there is input voltage to drive it.
        let vin = vio + voa;
        out[1].i = if vin.v > 0.0 { vin.sat() * self.i_bias } else { Dual::c(0.0) };
        let short_of_voltage = -voa - i * self.r_out + self.v_ref;
        let headroom = vio - self.dropout;
        let f = either(short_of_voltage, headroom, 1e-8);
        let f = either(f, -i + env.par[0], 1e-8);
        // A pass transistor cannot conduct backwards.
        out[2].i = -either(-f, i + 1e-6, 1e-10);
    }

    fn limit(&self, u: &mut [f64; 3], last: &[f64], _env: Env) {
        for k in 0..2 {
            u[k] = limit_change(u[k], last[k], 5.0 + last[k].abs());
        }
    }
}

/// Inductor whose core saturates. Control: current. Branch: flux.
#[derive(Clone, Debug)]
pub struct SaturatingFlux {
    pub l: f64,
    /// Current scale of the bend.
    pub i_bend: f64,
    /// Inductance left when fully saturated, as a fraction.
    pub residual: f64,
}

impl Equations<1, 1> for SaturatingFlux {
    #[inline]
    fn eval(&self, [i]: [Dual<1>; 1], _env: Env, out: &mut [Branch<1>; 1]) {
        let core = (i * (1.0 / self.i_bend)).sat() * (self.i_bend * (1.0 - self.residual));
        out[0].q = -(core + i * self.residual) * self.l;
    }
    fn limit(&self, u: &mut [f64; 1], last: &[f64], _env: Env) {
        u[0] = limit_change(u[0], last[0], self.i_bend + last[0].abs());
    }
}

/// Transformer core. Control: flux linkage of the primary. Branch: the
/// magnetising current it takes, referred to the primary.
#[derive(Clone, Debug)]
pub struct Core {
    pub l_mag: f64,
    /// Flux linkage at which the magnetising current has doubled.
    pub flux_sat: f64,
}

impl Equations<1, 1> for Core {
    #[inline]
    fn eval(&self, [flux]: [Dual<1>; 1], _env: Env, out: &mut [Branch<1>; 1]) {
        let bend = (flux * (1.0 / self.flux_sat)).powi(8);
        out[0].i = flux * (bend + 1.0) * (1.0 / self.l_mag);
    }
    fn limit(&self, u: &mut [f64; 1], last: &[f64], _env: Env) {
        u[0] = limit_change(u[0], last[0], 0.5 * self.flux_sat + 0.5 * last[0].abs());
    }
}
