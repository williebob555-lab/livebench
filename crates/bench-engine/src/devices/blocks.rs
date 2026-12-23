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
        out[2].i = io.pos(eps) * alive;
        out[3].i = (-io).pos(eps) * alive;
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
            2 | 3 => k > 0,
            _ => k == 3,
        }
    }
}

/// Small steady currents that a chip's inputs take or give, as long as it has a supply to drive
/// them. Controls: two inputs and the positive supply, from the negative one. Branches: one for
/// each input, to the negative supply if its current flows in, from the positive one if out.
#[derive(Clone, Debug)]
pub struct InputBias(pub [f64; 2]);

impl Equations<3, 2> for InputBias {
    #[inline]
    fn eval(&self, [a, b, supply]: [Dual<3>; 3], _env: Env, out: &mut [Branch<3>; 2]) {
        let zero = Dual::c(0.0);
        let alive = if supply.v > 0.0 { supply.sat() } else { zero };
        for ((branch, input), amps) in out.iter_mut().zip([a, b]).zip(self.0) {
            // What flows in ends at the negative supply, what flows out comes from the positive
            // one, and neither pulls the input beyond.
            let room = if amps > 0.0 { input } else { supply - input };
            let flows = if room.v > 0.0 { (room * 10.0).sat() } else { zero };
            branch.i = flows * alive * amps.abs();
        }
    }
    fn depends(&self, m: usize, k: usize) -> bool {
        k == m || k == 2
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
    /// Change of the output per change of the input.
    pub feedthrough: f64,
    /// Junction temperature in °C at which it shuts itself down.
    pub t_shutdown: f64,
}

const LEAK: f64 = 1e-6;
const SLOPE: f64 = 2e-6;

impl Equations<3, 3> for Regulator {
    // current limit after thermal shutdown, what is missing to 0 A without any voltages
    const DERIVED: usize = 2;

    fn derive(&self, t: f64, par: &mut [f64]) {
        let over = (t - KELVIN - self.t_shutdown) / 2.0;
        par[0] = self.i_limit * (1e-4 + 1.0 / (1.0 + over.exp()));
        let both = |a: f64, b: f64| a + b - a.hypot(b);
        par[1] = LEAK - SLOPE * both(both(self.v_ref, -self.dropout), par[0]);
    }

    #[inline]
    fn eval(&self, [vio, voa, i]: [Dual<3>; 3], env: Env, out: &mut [Branch<3>; 3]) {
        out[0].i = i;
        // Bias flows only when there is input voltage to drive it.
        let vin = vio + voa;
        let alive = if vin.v > 0.0 { vin.sat() } else { Dual::c(0.0) };
        out[1].i = alive * self.i_bias;
        // A little of whatever the input does comes through.
        let v_ref = alive * (vin - self.v_ref - 5.0) * self.feedthrough + self.v_ref;
        let short_of_voltage = v_ref - voa - i * self.r_out;
        let headroom = vio - self.dropout;
        let f = either(short_of_voltage, headroom, 1e-8);
        let f = either(f, -i + env.par[0], 1e-8);
        // A pass transistor cannot conduct backwards.
        // The last terms are next to zero wherever it regulates. They show the
        // solver the way when nothing but this law decides on the output voltage.
        // Without an input they leave 500 kΩ from there to the output.
        out[2].i = -either(-f, i + LEAK, 1e-10) + f * SLOPE + env.par[1];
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

/// The smaller of two positive quantities, with a rounded corner.
#[inline(always)]
fn lesser<const K: usize>(a: Dual<K>, b: Dual<K>) -> Dual<K> {
    let sum = (a.powi(4) + b.powi(4) + 1e-60).sqrt().sqrt();
    a * b * sum.recip()
}

/// Comparator whose output only pulls down. Controls: differential input, gain
/// node, output and supply, the last three measured from ground. Branches: input
/// stage into the gain node, its load, output, and supply current.
#[derive(Clone, Debug)]
pub struct Comparator {
    /// Input stage transconductance and its maximum current.
    pub gm: f64,
    pub i_max: f64,
    pub c: f64,
    pub g_load: f64,
    pub offset: f64,
    /// Current the output can sink, and its resistance while on.
    pub i_sink: f64,
    pub r_on: f64,
    pub i_quiescent: f64,
    pub v_min: f64,
}

impl Comparator {
    /// The gain node moves between 0 and this many volts.
    const SWING: f64 = 1.0;
}

impl Equations<4, 4> for Comparator {
    #[inline]
    fn eval(&self, [vd, vg, vo, vs]: [Dual<4>; 4], _env: Env, out: &mut [Branch<4>; 4]) {
        let alive = if vs.v > 0.0 { (vs * (1.0 / self.v_min)).sat() } else { Dual::c(0.0) };
        // A higher inverting input turns the output on.
        let drive = (vd + self.offset) * (-self.gm / self.i_max);
        out[0].i = drive.sat() * alive * self.i_max;
        const WIDTH: f64 = 0.02;
        let over = ((vg - Self::SWING) * (1.0 / WIDTH)).softplus();
        let under = (-vg * (1.0 / WIDTH)).softplus();
        out[1].i = (vg - 0.5 * Self::SWING) * self.g_load + (over - under) * (WIDTH * 1e-3);
        out[1].q = vg * self.c;
        let on = ((vg - 0.5 * Self::SWING) * 40.0).softplus() * (1.0 / (20.0 * Self::SWING));
        out[2].i = (vo * (1.0 / (self.r_on * self.i_sink))).sat() * on * alive * self.i_sink;
        out[3].i = alive * self.i_quiescent;
    }

    #[inline]
    fn limit(&self, u: &mut [f64; 4], last: &[f64], _env: Env) {
        u[0] = limit_change(u[0], last[0], 4.0 * self.i_max / self.gm + 0.5 * last[0].abs());
        u[1] = limit_change(u[1], last[1], 0.3);
        for k in 2..4 {
            u[k] = limit_change(u[k], last[k], 2.0 + 0.5 * last[k].abs());
        }
    }

    fn depends(&self, m: usize, k: usize) -> bool {
        match m {
            0 => k == 0 || k == 3,
            1 => k == 1,
            2 => k > 0,
            _ => k == 3,
        }
    }
}

/// Adjustable shunt reference. Controls: reference input, gain node and
/// cathode, all measured from the anode. Branches: input stage into the gain
/// node, its load, and cathode current.
#[derive(Clone, Debug)]
pub struct ShuntReference {
    pub v_ref: f64,
    /// Change of the reference voltage per volt at the cathode.
    pub drift: f64,
    /// Transconductance from the reference input to the cathode.
    pub gm: f64,
    /// Frequency up to which it is that strong.
    pub corner: f64,
    pub i_max: f64,
    /// Current it needs before it regulates.
    pub i_idle: f64,
    /// Lowest cathode voltage it can pull down to.
    pub v_low: f64,
}

impl ShuntReference {
    /// Cathode current per volt at the gain node.
    const STAGE: f64 = 0.1;
    const G_LOAD: f64 = 1e-6;
}

impl Equations<3, 3> for ShuntReference {
    #[inline]
    fn eval(&self, [vr, vg, vk]: [Dual<3>; 3], _env: Env, out: &mut [Branch<3>; 3]) {
        let error = vr - self.v_ref - (vk - self.v_ref) * self.drift;
        let drive = error * (self.gm / Self::STAGE);
        // The input stage gives up beyond a few hundred millivolts.
        const REACH: f64 = 20.0;
        out[0].i = (drive * (1.0 / REACH)).sat() * (REACH * Self::G_LOAD);
        const WIDTH: f64 = 0.02;
        let top = self.i_max / Self::STAGE;
        let over = ((vg - top) * (1.0 / WIDTH)).softplus();
        let under = ((-vg - 0.2) * (1.0 / WIDTH)).softplus();
        out[1].i = vg * Self::G_LOAD + (over - under) * (WIDTH * 1e-3);
        out[1].q = vg * (Self::G_LOAD / (std::f64::consts::TAU * self.corner));
        // Output transistors need room to work in.
        let room = ((vk - self.v_low) * 15.0).softplus();
        let room = room * (room + 1.0).recip();
        let awake = ((vr - 0.9 * self.v_ref) * 25.0).softplus();
        let awake = awake * (awake + 1.0).recip();
        out[2].i = (vg.pos(1e-4) * Self::STAGE + awake * self.i_idle) * room;
    }

    #[inline]
    fn limit(&self, u: &mut [f64; 3], last: &[f64], _env: Env) {
        for k in 0..3 {
            u[k] = limit_change(u[k], last[k], 0.5 + 0.3 * last[k].abs());
        }
    }

    fn depends(&self, m: usize, k: usize) -> bool {
        match m {
            0 => k != 1,
            1 => k == 1,
            _ => true,
        }
    }
}

/// One channel of a driver array: a Darlington pair with its input resistor and
/// the diodes around it. Controls: input, output and common cathode, measured
/// from the emitters. Branches: input, output, and diode to the common cathode.
#[derive(Clone, Debug)]
pub struct Driver {
    pub r_in: f64,
    /// Input voltage at which it begins to conduct.
    pub v_on: f64,
    pub gain: f64,
    /// Voltage left at the output while it conducts, and what each ampere adds.
    pub v_low: f64,
    pub r_low: f64,
}

/// Current of a diode that is not looked at closely.
#[inline(always)]
fn rough_diode<const K: usize>(v: Dual<K>, v_f: f64, r: f64) -> Dual<K> {
    const WIDTH: f64 = 0.05;
    // None at 0 V, or a chip without a supply would make a voltage of its own.
    let idle = (-v_f / WIDTH).exp().ln_1p();
    (((v - v_f) * (1.0 / WIDTH)).softplus() - idle) * (WIDTH / r)
}

impl Equations<3, 3> for Driver {
    #[inline]
    fn eval(&self, [vi, vo, vc]: [Dual<3>; 3], _env: Env, out: &mut [Branch<3>; 3]) {
        out[0].i = rough_diode(vi, self.v_on, self.r_in) - rough_diode(-vi, 0.7, self.r_in);
        let possible = rough_diode(vi, self.v_on, self.r_in) * self.gain;
        let allowed = rough_diode(vo, self.v_low, self.r_low);
        // Below the emitters, the chip's substrate conducts.
        out[1].i = lesser(possible, allowed) - rough_diode(-vo, 0.7, 1.0);
        out[2].i = rough_diode(vo - vc, 0.75, 2.7);
    }

    #[inline]
    fn limit(&self, u: &mut [f64; 3], last: &[f64], _env: Env) {
        for k in 0..3 {
            u[k] = limit_change(u[k], last[k], 1.0 + 0.5 * last[k].abs());
        }
    }

    fn depends(&self, m: usize, k: usize) -> bool {
        match m {
            0 => k == 0,
            1 => k < 2,
            _ => k > 0,
        }
    }
}

/// Transistor driven by light. Controls: the light, as the LED current that
/// makes it, and the voltage across the transistor. Branch: collector current.
#[derive(Clone, Debug)]
pub struct Phototransistor {
    /// Collector current per LED current at 5 mA and 5 V.
    pub transfer: f64,
}

impl Equations<2, 1> for Phototransistor {
    #[inline]
    fn eval(&self, [light, v]: [Dual<2>; 2], _env: Env, out: &mut [Branch<2>; 1]) {
        // The transfer ratio peaks around 15 mA and falls off on both sides.
        const LOW: f64 = 0.8e-3;
        const HIGH: f64 = 60e-3;
        let shape =
            |i: Dual<2>| i * (i + LOW).recip() * ((i * (1.0 / HIGH)).sq() + 1.0).sqrt().recip();
        let at_5_ma = 5.0 / 5.8 / (1.0f64 + (5.0f64 / 60.0).powi(2)).sqrt();
        let light = light.pos(1e-9);
        let possible = light * shape(light) * (self.transfer / at_5_ma);
        let possible = possible * ((v.pos(0.01) - 5.0) * (1.0 / 80.0) + 1.0);
        const WIDTH: f64 = 0.02;
        let allowed = ((v - 0.06) * (1.0 / WIDTH)).softplus() * (WIDTH / 25.0);
        out[0].i = lesser(possible, allowed);
    }

    #[inline]
    fn limit(&self, u: &mut [f64; 2], last: &[f64], _env: Env) {
        u[1] = limit_change(u[1], last[1], 1.0 + 0.5 * last[1].abs());
    }
}

/// An output that pushes more weakly than it pulls. Control and branch: from
/// the voltage it wants to the output.
#[derive(Clone, Debug)]
pub struct Lopsided {
    pub r: f64,
    pub source: f64,
    pub sink: f64,
}

impl Equations<1, 1> for Lopsided {
    #[inline]
    fn eval(&self, [v]: [Dual<1>; 1], _env: Env, out: &mut [Branch<1>; 1]) {
        let most = if v.v > 0.0 { self.source } else { self.sink };
        out[0].i = (v * (1.0 / (self.r * most))).sat() * most;
    }

    #[inline]
    fn limit(&self, u: &mut [f64; 1], last: &[f64], _env: Env) {
        u[0] = limit_change(u[0], last[0], 1.0 + 0.5 * last[0].abs());
    }
}

/// An inverting gate that is held between low and high, as the one beside a crystal is. There it
/// amplifies. Controls: the supply, two inputs and the output, all measured from ground.
/// Branches: supply to output, output to ground.
#[derive(Clone, Debug)]
pub struct AmplifyingGate {
    /// Conductance of the switched on output at 4.5 V.
    pub g: f64,
    /// Whether one high input is enough to pull the output low, as in a NOR gate.
    pub any: bool,
}

impl Equations<4, 2> for AmplifyingGate {
    fn eval(&self, [supply, a, b, y]: [Dual<4>; 4], _env: Env, out: &mut [Branch<4>; 2]) {
        const STEEP: f64 = 32.0;
        if supply.v <= 1.0 {
            return;
        }
        let one = Dual::c(1.0);
        // How far an input counts as low, 0 to 1.
        let low = |v: Dual<4>| {
            let x = (v - supply * 0.5) * (STEEP / supply.v);
            if x.v > 0.0 {
                let e = (-x).exp();
                e / (e + one)
            } else {
                one / (x.exp() + one)
            }
        };
        let (a, b) = (low(a), low(b));
        let up = if self.any { a * b } else { one - (one - a) * (one - b) };
        let down = one - up;
        let g = (supply - 1.0) * (self.g / 3.5);
        out[0].i = g * up * up * up * (supply - y);
        out[1].i = g * down * down * down * y;
    }

    fn limit(&self, u: &mut [f64; 4], last: &[f64], _env: Env) {
        // Between low and high lie a few hundred millivolts.
        for k in 1..3 {
            let near = (last[k] - 0.5 * last[0]).abs();
            u[k] = limit_change(u[k], last[k], 0.1 + 0.8 * near);
        }
    }
}
