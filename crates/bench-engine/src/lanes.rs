//! Arithmetic on several numbers at once.
//!
//! Every operation is a loop over a fixed number of lanes, which the compiler
//! turns into vector instructions. Vector or not, the results have the same
//! bits: only additions, multiplications, divisions and square roots are used,
//! and those are exactly rounded everywhere. The same goes for [`Lanes::exp`]
//! and [`Lanes::ln`], unlike those of the system's maths library.

use std::ops::{Add, Div, Mul, Neg, Sub};

#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Lanes<const N: usize>(pub [f64; N]);

const LN2_HIGH: f64 = 6.931_471_803_691_238e-1;
const LN2_LOW: f64 = 1.908_214_929_270_587_7e-10;

impl<const N: usize> Lanes<N> {
    pub const ZERO: Self = Self([0.0; N]);

    #[inline(always)]
    pub fn all(v: f64) -> Self {
        Self([v; N])
    }

    #[inline(always)]
    pub fn from_fn(f: impl FnMut(usize) -> f64) -> Self {
        Self(std::array::from_fn(f))
    }

    #[inline(always)]
    fn map(self, f: impl Fn(f64) -> f64) -> Self {
        let mut out = self.0;
        for v in &mut out {
            *v = f(*v);
        }
        Self(out)
    }

    #[inline(always)]
    fn zip(self, o: Self, f: impl Fn(f64, f64) -> f64) -> Self {
        let mut out = self.0;
        for i in 0..N {
            out[i] = f(out[i], o.0[i]);
        }
        Self(out)
    }

    #[inline(always)]
    pub fn max(self, o: Self) -> Self {
        self.zip(o, |a, b| if a > b { a } else { b })
    }
    #[inline(always)]
    pub fn min(self, o: Self) -> Self {
        self.zip(o, |a, b| if a < b { a } else { b })
    }
    #[inline(always)]
    pub fn abs(self) -> Self {
        self.map(f64::abs)
    }
    #[inline(always)]
    pub fn sqrt(self) -> Self {
        self.map(f64::sqrt)
    }

    /// Per lane, `yes` where `self < limit` and `no` elsewhere.
    #[inline(always)]
    pub fn below(self, limit: Self, yes: Self, no: Self) -> Self {
        let mut out = no.0;
        for i in 0..N {
            out[i] = if self.0[i] < limit.0[i] { yes.0[i] } else { out[i] };
        }
        Self(out)
    }

    #[inline(always)]
    pub fn any_above(self, limit: Self) -> bool {
        let mut any = false;
        for i in 0..N {
            any |= self.0[i] > limit.0[i];
        }
        any
    }

    /// `e^x` within a few units in the last place, for `x` between -700 and 700.
    #[inline(always)]
    pub fn exp(self) -> Self {
        // Adding this pushes the integer part into the low bits of the mantissa.
        const SHIFT: f64 = 6_755_399_441_055_744.0;
        let k = self * std::f64::consts::LOG2_E + SHIFT;
        let scale = k.map(|k| f64::from_bits((k.to_bits() << 52).wrapping_add(1023 << 52)));
        let k = k - SHIFT;
        let r = self - k * LN2_HIGH - k * LN2_LOW;
        // Taylor series to r^13, summed in pairs so that the processor can work
        // on several at once.
        let r2 = r * r;
        let r4 = r2 * r2;
        let a = r + 1.0;
        let b = r * (1.0 / 6.0) + 1.0 / 2.0;
        let c = r * (1.0 / 120.0) + 1.0 / 24.0;
        let d = r * (1.0 / 5040.0) + 1.0 / 720.0;
        let e = r * (1.0 / 362_880.0) + 1.0 / 40_320.0;
        let f = r * (1.0 / 39_916_800.0) + 1.0 / 3_628_800.0;
        let g = r * (1.0 / 6_227_020_800.0) + 1.0 / 479_001_600.0;
        (a + r2 * b + r4 * ((c + r2 * d) + r4 * ((e + r2 * f) + r4 * g))) * scale
    }

    /// Natural logarithm of positive, normal numbers.
    #[inline(always)]
    pub fn ln(self) -> Self {
        // Split into 2^k · m with m between √½ and √2.
        const SQRT_HALF: u64 = 0x3FE6_A09E_667F_3BCD;
        // An exponent placed in the low bits of 2^52 becomes a number by
        // subtracting 2^52, without an integer conversion.
        const TWO_52: u64 = 0x4330_0000_0000_0000;
        const BIAS: u64 = 1023;
        let exponent =
            |x: f64| (x.to_bits().wrapping_sub(SQRT_HALF).wrapping_add(BIAS << 52)) >> 52;
        let k = self
            .map(|x| f64::from_bits(exponent(x) | TWO_52) - (f64::from_bits(TWO_52) + BIAS as f64));
        let m = self.map(|x| {
            f64::from_bits(x.to_bits().wrapping_sub(exponent(x).wrapping_sub(BIAS) << 52))
        });
        let f = (m - 1.0) / (m + 1.0);
        let z = f * f;
        let w = z * z;
        let pair = |a: f64, b: f64| z * (1.0 / b) + 1.0 / a;
        let odd = pair(3.0, 5.0)
            + w * (pair(7.0, 9.0)
                + w * (pair(11.0, 13.0) + w * (pair(15.0, 17.0) + w * pair(19.0, 21.0))));
        k * LN2_HIGH + (f * 2.0 + (f * 2.0 * z * odd + k * LN2_LOW))
    }
}

macro_rules! operator {
    ($trait:ident, $method:ident, $op:tt) => {
        impl<const N: usize> $trait for Lanes<N> {
            type Output = Self;
            #[inline(always)]
            fn $method(self, o: Self) -> Self {
                self.zip(o, |a, b| a $op b)
            }
        }
        impl<const N: usize> $trait<f64> for Lanes<N> {
            type Output = Self;
            #[inline(always)]
            fn $method(self, o: f64) -> Self {
                self.map(|a| a $op o)
            }
        }
    };
}
operator!(Add, add, +);
operator!(Sub, sub, -);
operator!(Mul, mul, *);
operator!(Div, div, /);

impl<const N: usize> Neg for Lanes<N> {
    type Output = Self;
    #[inline(always)]
    fn neg(self) -> Self {
        self.map(|a| -a)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn exp_and_ln_match_the_maths_library() {
        for i in -70_000..70_000 {
            let x = f64::from(i) * 0.009_997;
            let (got, want) = (Lanes([x]).exp().0[0], x.exp());
            assert!((got / want - 1.0).abs() < 1e-15, "exp({x}) = {got}, not {want}");
            let y = f64::from(i + 70_001) * 1.7e-3;
            let (got, want) = (Lanes([y]).ln().0[0], y.ln());
            assert!((got - want).abs() <= 4e-16 * want.abs().max(0.3), "ln({y}) = {got}");
        }
        assert_eq!((Lanes([0.0]).exp().0, Lanes([1.0]).ln().0), ([1.0], [0.0]));
        assert!(Lanes([f64::NAN]).exp().0[0].is_nan());
    }
}
