//! Spectrum, harmonics and distortion.

use crate::source::Source;
use crate::sweep::averages;
use serde::{Deserialize, Serialize};
use std::f64::consts::{PI, TAU};

/// Trade-off between separating close tones and reading levels accurately.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum Window {
    /// Good general choice.
    Hann,
    /// Reads levels most accurately, separates tones least.
    FlatTop,
    /// Shows small tones beside large ones. Best for distortion.
    BlackmanHarris,
    /// No window. Only right when the record holds whole cycles.
    Rectangular,
}

impl Window {
    fn coefficients(self) -> &'static [f64] {
        match self {
            Self::Hann => &[0.5, 0.5],
            Self::FlatTop => &[
                0.21557895,
                0.41663158,
                0.277263158,
                0.083578947,
                0.006947368,
            ],
            Self::BlackmanHarris => &[0.35875, 0.48829, 0.14128, 0.01168],
            Self::Rectangular => &[1.0],
        }
    }

    fn at(self, x: f64) -> f64 {
        let mut sign = 1.0;
        let mut sum = 0.0;
        for (k, c) in self.coefficients().iter().enumerate() {
            sum += sign * c * (TAU * k as f64 * x).cos();
            sign = -sign;
        }
        sum
    }

    /// Bins on each side of a tone that belong to it. Four more than the main
    /// lobe, because the nearest side lobes of a Hann window are only 31 dB down.
    fn half_width(self) -> usize {
        self.coefficients().len() + 4
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SpectrumSettings {
    pub window: Window,
    /// Highest frequency wanted, in hertz.
    pub max_frequency: f64,
    /// Base-2 logarithm of the transform length, 8 to 18.
    pub size_log2: u32,
}

impl Default for SpectrumSettings {
    fn default() -> Self {
        Self {
            window: Window::BlackmanHarris,
            max_frequency: 24_000.0,
            size_log2: 14,
        }
    }
}

impl SpectrumSettings {
    fn size(&self) -> usize {
        1 << self.size_log2.clamp(8, 18)
    }

    /// Sampling at four times the highest wanted frequency leaves the band that
    /// folds back onto the display well attenuated by the averaging.
    fn sample_rate(&self) -> f64 {
        4.0 * self.max_frequency
    }

    /// Length of waveform one spectrum needs, in seconds.
    pub fn duration(&self) -> f64 {
        self.size() as f64 / self.sample_rate()
    }
}

#[derive(Clone, Debug, PartialEq)]
pub struct Spectrum {
    /// Hertz between bins.
    pub resolution: f64,
    /// RMS value of the tone in each bin, from 0 Hz to the highest frequency.
    pub magnitude: Vec<f32>,
    pub distortion: Option<Distortion>,
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Distortion {
    pub fundamental: f64,
    /// RMS value of the fundamental.
    pub level: f64,
    /// Total harmonic distortion as a fraction of the fundamental.
    pub thd: f64,
    /// Harmonics and everything else except DC, as a fraction of the fundamental.
    pub thd_plus_noise: f64,
    /// RMS of harmonic 2, 3 and so on, as far as they fit below the highest frequency.
    pub harmonics: Vec<f64>,
}

/// Spectrum of the waveform that ends at `end`, or `None` without enough history.
pub fn spectrum(source: &dyn Source, end: f64, settings: &SpectrumSettings) -> Option<Spectrum> {
    if !(settings.max_frequency.is_finite() && settings.max_frequency > 0.0) {
        return None;
    }
    let n = settings.size();
    let samples = averages(source, end - settings.duration(), end, n)?;
    let window: Vec<f64> = (0..n)
        .map(|i| settings.window.at(i as f64 / n as f64))
        .collect();
    let gain: f64 = window.iter().sum();
    let noise_bandwidth = n as f64 * window.iter().map(|w| w * w).sum::<f64>() / (gain * gain);

    let mut re: Vec<f64> = samples.iter().zip(&window).map(|(s, w)| s * w).collect();
    let mut im = vec![0.0; n];
    fft(&mut re, &mut im);

    let resolution = settings.sample_rate() / n as f64;
    let bins = n / 4 + 1;
    let power: Vec<f64> = (0..bins)
        .map(|k| {
            // Averaging over a sample interval attenuates high frequencies by a
            // known amount, which is undone here.
            let x = PI * k as f64 / n as f64;
            let droop = if k == 0 { 1.0 } else { x.sin() / x };
            let one_sided = if k == 0 { 1.0 } else { 2.0 };
            one_sided * (re[k] * re[k] + im[k] * im[k]) / (gain * droop).powi(2)
        })
        .collect();

    Some(Spectrum {
        resolution,
        distortion: distortion(&power, resolution, settings.window, noise_bandwidth),
        magnitude: power.iter().map(|p| p.sqrt() as f32).collect(),
    })
}

fn distortion(power: &[f64], resolution: f64, window: Window, nbw: f64) -> Option<Distortion> {
    let half = window.half_width();
    let band = |centre: usize| {
        let range = centre.saturating_sub(half)..(centre + half + 1).min(power.len());
        range.map(|k| power[k]).sum::<f64>() / nbw
    };
    // Skip the bins that DC leaks into.
    let first = half + 1;
    let peak = (first..power.len()).max_by(|&a, &b| power[a].total_cmp(&power[b]))?;
    let level = band(peak);
    let total: f64 = power[first..].iter().sum::<f64>() / nbw;
    // Without a dominant tone, distortion has no meaning.
    // Neither does a tone at the level of rounding errors beside the DC.
    if level <= 1e-24 + 1e-13 * power[0] || level < 0.25 * total || peak < 2 * half {
        return None;
    }
    let near = peak - half..(peak + half + 1).min(power.len());
    let weight: f64 = near.clone().map(|k| power[k]).sum();
    let centre = near.map(|k| k as f64 * power[k]).sum::<f64>() / weight;

    let harmonics: Vec<f64> = (2..)
        .map(|h| (h as f64 * centre).round() as usize)
        .take_while(|&k| k + half < power.len())
        .take(20)
        .map(|k| band(k).sqrt())
        .collect();
    let harmonic_power: f64 = harmonics.iter().map(|h| h * h).sum();
    Some(Distortion {
        fundamental: centre * resolution,
        level: level.sqrt(),
        thd: (harmonic_power / level).sqrt(),
        thd_plus_noise: ((total - level).max(0.0) / level).sqrt(),
        harmonics,
    })
}

/// In-place radix-2 transform. The length must be a power of two.
fn fft(re: &mut [f64], im: &mut [f64]) {
    let n = re.len();
    debug_assert!(n.is_power_of_two() && im.len() == n);
    let shift = usize::BITS - n.trailing_zeros();
    for i in 1..n {
        let j = i.reverse_bits() >> shift;
        if i < j {
            re.swap(i, j);
            im.swap(i, j);
        }
    }
    let twiddles: Vec<(f64, f64)> = (0..n / 2)
        .map(|k| {
            let angle = -TAU * k as f64 / n as f64;
            (angle.cos(), angle.sin())
        })
        .collect();
    let mut half = 1;
    while half < n {
        let stride = n / (2 * half);
        for block in (0..n).step_by(2 * half) {
            for k in 0..half {
                let (wr, wi) = twiddles[k * stride];
                let (a, b) = (block + k, block + k + half);
                let (xr, xi) = (re[b] * wr - im[b] * wi, re[b] * wi + im[b] * wr);
                (re[b], im[b]) = (re[a] - xr, im[a] - xi);
                (re[a], im[a]) = (re[a] + xr, im[a] + xi);
            }
        }
        half *= 2;
    }
}
