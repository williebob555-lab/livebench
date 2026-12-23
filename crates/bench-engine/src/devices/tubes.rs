//! Vacuum tubes after Norman Koren's equations, with grid current.

use super::*;

#[derive(Clone, Debug)]
pub struct Koren {
    pub mu: f64,
    pub ex: f64,
    pub kg1: f64,
    pub kp: f64,
    pub kvb: f64,
    /// Contact potential added to the grid voltage.
    pub vct: f64,
    /// Grid conduction: amperes per volt^1.5, and the voltage where it begins.
    pub grid_k: f64,
    pub grid_on: f64,
}

impl Koren {
    #[inline(always)]
    fn grid<const K: usize>(&self, vgk: Dual<K>) -> Dual<K> {
        // The softplus gives the gradual onset real grids have.
        const SOFT: f64 = 0.08;
        (((vgk - self.grid_on) * (1.0 / SOFT)).softplus() * SOFT).powf(1.5) * self.grid_k
    }
}

fn limit_grid(new: f64, old: f64) -> f64 {
    limit_change(new, old, 1.0 + 0.5 * old.abs())
}
fn limit_plate(new: f64, old: f64) -> f64 {
    limit_change(new, old, 20.0 + 2.0 * old.abs())
}

impl Triode {
    /// Change of plate current per volt on the grid.
    pub fn transconductance(&self, vgk: f64, vpk: f64) -> f64 {
        let mut out = [Branch::default(); 2];
        let env = Env { par: &[], ctl: &[], aux: &[] };
        self.eval([Dual::var(vgk, 0), Dual::var(vpk, 1)], env, &mut out);
        out[0].i.d[0]
    }
}

impl Pentode {
    /// Change of plate current per volt on the grid.
    pub fn transconductance(&self, vgk: f64, vsk: f64, vpk: f64) -> f64 {
        let mut out = [Branch::default(); 3];
        let env = Env { par: &[], ctl: &[], aux: &[] };
        self.eval([Dual::var(vgk, 0), Dual::var(vsk, 1), Dual::var(vpk, 2)], env, &mut out);
        out[0].i.d[0]
    }
}

/// Controls: vgk, vpk. Branches: plate-cathode, grid-cathode.
#[derive(Clone, Debug)]
pub struct Triode(pub Koren);

impl Equations<2, 2> for Triode {
    #[inline]
    fn eval(&self, [vgk, vpk]: [Dual<2>; 2], _env: Env, out: &mut [Branch<2>; 2]) {
        let p = &self.0;
        if vpk.v > 0.0 {
            let root = (vpk.sq() + p.kvb).sqrt();
            let drive = (vgk + p.vct) / root + 1.0 / p.mu;
            let e1 = vpk * (drive * p.kp).softplus() * (1.0 / p.kp);
            out[0].i = e1.powf(p.ex) * (2.0 / p.kg1);
        }
        // A trace of conductance keeps the plate defined below the cathode.
        out[0].i += vpk * 1e-10;
        out[1].i = p.grid(vgk);
    }

    fn limit(&self, u: &mut [f64; 2], last: &[f64], _env: Env) {
        u[0] = limit_grid(u[0], last[0]);
        u[1] = limit_plate(u[1], last[1]);
    }

    fn depends(&self, m: usize, k: usize) -> bool {
        m == 0 || k == 0
    }
}

/// Controls: vg1k, vg2k, vpk. Branches: plate, screen and grid to cathode.
#[derive(Clone, Debug)]
pub struct Pentode {
    pub koren: Koren,
    pub kg2: f64,
}

impl Equations<3, 3> for Pentode {
    #[inline]
    fn eval(&self, [vgk, vsk, vpk]: [Dual<3>; 3], _env: Env, out: &mut [Branch<3>; 3]) {
        let p = &self.koren;
        out[0].i = vpk * 1e-10;
        out[1].i = vsk * 1e-10;
        if vsk.v > 0.0 {
            let drive = (vgk + p.vct) / (vsk + 1e-3) + 1.0 / p.mu;
            let e1 = vsk * (drive * p.kp).softplus() * (1.0 / p.kp);
            let space = e1.powf(p.ex);
            // Fraction of the available current the plate collects.
            let knee = (vpk * (1.0 / p.kvb)).atan();
            if vpk.v > 0.0 {
                out[0].i += space * knee * (2.0 / p.kg1);
            }
            // The screen takes over what a low plate no longer collects.
            let share = if vpk.v > 0.0 {
                Dual::c(1.0) + (Dual::c(1.0) - knee * std::f64::consts::FRAC_2_PI)
            } else {
                Dual::c(2.0)
            };
            out[1].i +=
                (vsk * (1.0 / p.mu) + vgk + p.vct).pos(0.05).powf(1.5) * share * (1.0 / self.kg2);
        }
        out[2].i = p.grid(vgk);
    }

    fn limit(&self, u: &mut [f64; 3], last: &[f64], _env: Env) {
        u[0] = limit_grid(u[0], last[0]);
        u[1] = limit_plate(u[1], last[1]);
        u[2] = limit_plate(u[2], last[2]);
    }

    fn depends(&self, m: usize, k: usize) -> bool {
        match m {
            2 => k == 0,
            _ => true,
        }
    }
}
