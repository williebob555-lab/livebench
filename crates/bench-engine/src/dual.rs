//! Forward-mode automatic differentiation.
//!
//! Device equations are written once, on [`Dual`] numbers. The solver gets the
//! exact derivatives Newton's method needs, so a model can never disagree with
//! its own Jacobian.

use crate::lanes::Lanes;
use std::ops::{Add, AddAssign, Div, Mul, Neg, Sub};

/// `e^x` for `x` up to 700. Zero below -700.
#[inline(always)]
pub fn exp(x: f64) -> f64 {
    if x < -700.0 { 0.0 } else { Lanes([x]).exp().0[0] }
}

/// A value together with its derivative with respect to `K` control quantities.
#[derive(Clone, Copy, Debug)]
pub struct Dual<const K: usize> {
    pub v: f64,
    pub d: [f64; K],
}

impl<const K: usize> Dual<K> {
    #[inline(always)]
    pub fn c(v: f64) -> Self {
        Self { v, d: [0.0; K] }
    }

    /// The `k`-th control quantity itself.
    #[inline(always)]
    pub fn var(v: f64, k: usize) -> Self {
        let mut d = [0.0; K];
        d[k] = 1.0;
        Self { v, d }
    }

    /// Applies a function with value `f` and derivative `df` at `self.v`.
    #[inline(always)]
    pub fn chain(self, f: f64, df: f64) -> Self {
        let mut d = self.d;
        for x in &mut d {
            *x *= df;
        }
        Self { v: f, d }
    }

    #[inline(always)]
    pub fn sqrt(self) -> Self {
        let s = self.v.max(0.0).sqrt();
        self.chain(s, if s > 0.0 { 0.5 / s } else { 0.0 })
    }

    /// `exp`, continued linearly above 80 so that no iterate can overflow.
    #[inline(always)]
    pub fn exp(self) -> Self {
        const MAX: f64 = 80.0;
        if self.v > MAX {
            let e = exp(MAX);
            self.chain(e * (1.0 + self.v - MAX), e)
        } else {
            let e = exp(self.v);
            self.chain(e, e)
        }
    }

    /// `ln(1 + exp(x))`: zero well below 0, `x` well above, smooth between.
    #[inline(always)]
    pub fn softplus(self) -> Self {
        if self.v > 40.0 {
            self
        } else if self.v < -40.0 {
            let e = exp(self.v);
            self.chain(e, e)
        } else {
            let e = exp(self.v);
            self.chain(e.ln_1p(), e / (1.0 + e))
        }
    }

    /// `x / sqrt(1 + x^2)`: a saturating curve with gentle tails.
    #[inline(always)]
    pub fn sat(self) -> Self {
        let r = 1.0 / (1.0 + self.v * self.v).sqrt();
        self.chain(self.v * r, r * r * r)
    }

    #[inline(always)]
    pub fn powf(self, p: f64) -> Self {
        if self.v <= 0.0 {
            return Self::c(0.0);
        }
        let f = self.v.powf(p);
        self.chain(f, p * f / self.v)
    }

    #[inline(always)]
    pub fn powi(self, p: i32) -> Self {
        let f1 = self.v.powi(p - 1);
        self.chain(f1 * self.v, f64::from(p) * f1)
    }

    #[inline(always)]
    pub fn atan(self) -> Self {
        self.chain(self.v.atan(), 1.0 / (1.0 + self.v * self.v))
    }

    #[inline(always)]
    pub fn recip(self) -> Self {
        let r = 1.0 / self.v;
        self.chain(r, -r * r)
    }

    #[inline(always)]
    pub fn sq(self) -> Self {
        self.chain(self.v * self.v, 2.0 * self.v)
    }

    /// Smooth `max(x, 0)` with corner radius `eps`.
    #[inline(always)]
    pub fn pos(self, eps: f64) -> Self {
        let r = (self.v * self.v + eps * eps).sqrt();
        self.chain(0.5 * (self.v + r), 0.5 * (1.0 + self.v / r))
    }
}

impl<const K: usize> Add for Dual<K> {
    type Output = Self;
    #[inline(always)]
    fn add(mut self, o: Self) -> Self {
        self.v += o.v;
        for k in 0..K {
            self.d[k] += o.d[k];
        }
        self
    }
}
impl<const K: usize> AddAssign for Dual<K> {
    #[inline(always)]
    fn add_assign(&mut self, o: Self) {
        *self = *self + o;
    }
}
impl<const K: usize> Sub for Dual<K> {
    type Output = Self;
    #[inline(always)]
    fn sub(mut self, o: Self) -> Self {
        self.v -= o.v;
        for k in 0..K {
            self.d[k] -= o.d[k];
        }
        self
    }
}
impl<const K: usize> Mul for Dual<K> {
    type Output = Self;
    #[inline(always)]
    fn mul(self, o: Self) -> Self {
        let mut d = [0.0; K];
        for k in 0..K {
            d[k] = self.d[k] * o.v + self.v * o.d[k];
        }
        Self { v: self.v * o.v, d }
    }
}
impl<const K: usize> Div for Dual<K> {
    type Output = Self;
    #[inline(always)]
    #[allow(clippy::suspicious_arithmetic_impl)]
    fn div(self, o: Self) -> Self {
        self * o.recip()
    }
}
impl<const K: usize> Neg for Dual<K> {
    type Output = Self;
    #[inline(always)]
    fn neg(self) -> Self {
        self.chain(-self.v, -1.0)
    }
}
impl<const K: usize> Add<f64> for Dual<K> {
    type Output = Self;
    #[inline(always)]
    fn add(mut self, o: f64) -> Self {
        self.v += o;
        self
    }
}
impl<const K: usize> Sub<f64> for Dual<K> {
    type Output = Self;
    #[inline(always)]
    fn sub(mut self, o: f64) -> Self {
        self.v -= o;
        self
    }
}
impl<const K: usize> Mul<f64> for Dual<K> {
    type Output = Self;
    #[inline(always)]
    fn mul(self, o: f64) -> Self {
        self.chain(self.v * o, o)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn derivatives_match_finite_differences() {
        type D = Dual<1>;
        type F = fn(D) -> D;
        let fs: [(&str, F); 10] = [
            ("exp", D::exp),
            ("softplus", D::softplus),
            ("sat", D::sat),
            ("sqrt", D::sqrt),
            ("atan", D::atan),
            ("recip", D::recip),
            ("pow", |x| x.powf(1.5)),
            ("powi", |x| x.powi(5)),
            ("pos", |x| x.pos(0.1)),
            ("product", |x| x * x.exp() / (x + 2.0) - x.sq()),
        ];
        for (name, f) in fs {
            for x in [0.3, 1.1, 2.7] {
                let h = 1e-6;
                let numeric = (f(D::c(x + h)).v - f(D::c(x - h)).v) / (2.0 * h);
                let exact = f(D::var(x, 0)).d[0];
                assert!((numeric - exact).abs() < 1e-5 * exact.abs().max(1.0), "{name} at {x}");
            }
        }
    }
}
