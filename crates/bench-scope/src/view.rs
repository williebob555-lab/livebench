//! A complete oscilloscope screen for the user interface.
//!
//! One [`ScopeView`] exists per oscilloscope on the bench. The caller passes the
//! inputs' waveforms and gets bytes, which `packages/protocol/src/scope.ts`
//! decodes. Little-endian, a multiple of eight bytes long:
//!
//! ```text
//!   0  u32  length of this section in bytes
//!   4  u32  status: 0 armed, 1 triggered, 2 free, 3 roll, 4 stopped
//!   8  u32  channels C (the inputs, then the maths channel if there is one)
//!  12  u32  columns N
//!  16  u32  sweeps S
//!  20  u32  spectrum bins B, 0 without a spectrum
//!  24  u32  harmonics H
//!  28  u32  measurement fields M
//!  32  f64  phase of input 2 relative to input 1 in degrees, or NaN
//!  40  f64  spectrum resolution in Hz, or NaN
//!  48  f64  fundamental, level, THD, THD+N, or NaN each
//!  80  f64  sweeps in the average, 0 without averaging
//!  88  f64  triggers per second, or NaN
//!  96  f64  symbols read from the bus within the newest finished sweep, Y
//! 104  f64  sweeps tested against the mask, and how many of them failed
//! 120  f64  H harmonic levels
//!      f64  C x M measurements, NaN where absent
//!           S times: f64 from, to, trigger or NaN; f64 1 if complete, else 0
//!          Y times: f64 from, to; u32 kind, value, bits, flags
//!      f32  B magnitudes
//!      f32  S x C x N (min, max) pairs, NaN where there is no data
//!           zero to seven bytes of padding
//! ```

use crate::bus::{Fault, Symbol};
use crate::front_end::{FrontEnd, Limited, Sampling};
use crate::mask::MaskTest;
use crate::measure::{Measurements, Span, measure, phase_degrees};
use crate::scope::{Scope, ScopeSettings, Status};
use crate::source::{MathOp, Record, Source};
use crate::spectrum::{Spectrum, SpectrumSettings, spectrum};
use crate::trigger::TriggerKind;
use serde::{Deserialize, Serialize};

const MEASUREMENT_FIELDS: usize = 22;
/// More symbols than anyone can read on one screen are left out.
const MAX_SYMBOLS: usize = 1000;

#[derive(Clone, Copy, Debug, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ChannelInput {
    pub on: bool,
    /// Multiplies the voltage at the scope's amplifier. The probe factor the user
    /// told the scope about, negative when the channel is inverted.
    pub gain: f64,
    /// Limits of the input, in volts after `gain`. Absent for an ideal one.
    #[serde(default)]
    pub front_end: Option<FrontEnd>,
}

impl ChannelInput {
    /// What the trigger sees: it is analogue, so it knows nothing of the converter's steps, and it
    /// works with the trace switched off too.
    fn before_converter(&self) -> Self {
        let front_end = self.front_end.map(|f| FrontEnd { step: 0.0, ..f });
        Self { on: true, front_end, ..*self }
    }

    fn read<'a>(
        &self,
        source: &'a dyn Source,
        channel: usize,
        sampling: Option<Sampling>,
    ) -> Limited<Scaled<'a>> {
        let front_end = self.front_end.unwrap_or(FrontEnd::IDEAL);
        Limited { source: Scaled { source, gain: self.gain }, front_end, sampling, channel }
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MathInput {
    pub op: MathOp,
    pub a: usize,
    pub b: usize,
}

#[derive(Clone, Copy, Debug, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct FrequencyRequest {
    pub channel: usize,
    pub settings: SpectrumSettings,
}

/// What the pattern trigger wants of one input.
#[derive(Clone, Copy, Debug, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PatternInput {
    /// Whether the input has to be above `level` or below it.
    pub high: bool,
    pub level: f64,
    pub volts_per_div: f64,
}

/// What the user interface asks of one oscilloscope.
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ScopeRequest {
    pub settings: ScopeSettings,
    pub channels: Vec<ChannelInput>,
    /// Trigger on several inputs at once instead of on `trigger_channel`. `None` for an input that
    /// does not matter. The trigger then sees by how many divisions the input that is furthest off
    /// meets its condition, so the pattern begins where that rises through 0.
    #[serde(default)]
    pub pattern: Option<Vec<Option<PatternInput>>>,
    #[serde(default)]
    pub mask: Option<MaskTest>,
    pub math: Option<MathInput>,
    pub spectrum: Option<FrequencyRequest>,
}

impl ScopeRequest {
    /// The inputs that the trigger listens to, by channel.
    fn trigger_inputs(&self) -> Vec<(usize, ChannelInput, Option<PatternInput>)> {
        let input = |i: usize| self.channels.get(i).map(ChannelInput::before_converter);
        if matches!(self.settings.trigger, TriggerKind::Bus { .. }) {
            return Vec::new();
        }
        match &self.pattern {
            None => {
                let i = self.settings.trigger_channel;
                input(i).map(|c| (i, c, None)).into_iter().collect()
            }
            Some(pattern) => pattern
                .iter()
                .enumerate()
                .filter_map(|(i, p)| Some((i, input(i)?, Some((*p)?))))
                .collect(),
        }
    }

    /// The input of each line of the bus.
    fn bus_inputs(&self) -> [Option<(usize, ChannelInput)>; 2] {
        self.settings.bus.map_or([None; 2], |bus| {
            bus.lines.map(|line| {
                let i = line?.channel;
                Some((i, self.channels.get(i)?.before_converter()))
            })
        })
    }
}

pub struct ScopeView {
    request: ScopeRequest,
    scope: Scope,
    /// Results for a finished sweep and for a spectrum's end time, kept because
    /// they only change when a new one arrives.
    readings: Option<((f64, f64), Readings)>,
    spectrum: Option<(f64, Option<Spectrum>)>,
}

#[derive(Clone)]
struct Readings {
    measured: Vec<Option<Measurements>>,
    phase: Option<f64>,
}

impl ScopeView {
    pub fn new(request: ScopeRequest) -> Self {
        let mut scope = Scope::new(request.settings);
        scope.set_mask(request.mask.clone());
        Self { request, scope, readings: None, spectrum: None }
    }

    pub fn set_request(&mut self, request: ScopeRequest) {
        let same = self.request.trigger_inputs() == request.trigger_inputs()
            && self.request.bus_inputs() == request.bus_inputs();
        if same {
            self.scope.set_settings(request.settings);
        } else {
            // The trigger sees a different signal, so search again.
            self.scope = Scope::new(request.settings);
        }
        if self.request.channels != request.channels || self.request.math != request.math {
            self.scope.redraw();
        }
        self.scope.set_mask(request.mask.clone());
        (self.readings, self.spectrum) = (None, None);
        self.request = request;
    }

    /// Call when the past was changed and everything after `t` is recomputed.
    pub fn discard_after(&mut self, t: f64) {
        self.scope.discard_after(t);
        self.readings.take_if(|((_, to), _)| *to > t);
        self.spectrum.take_if(|(end, _)| *end > t);
    }

    /// Appends the screen at simulated time `now` to `out`. `inputs` are the
    /// voltages at the scope's amplifiers, in channel order.
    pub fn render(&mut self, inputs: &[Option<&dyn Source>], now: f64, out: &mut Vec<u8>) {
        let request = &self.request;
        let sampling = request.settings.sampling;
        let scaled: Vec<Option<Limited<Scaled>>> = request
            .channels
            .iter()
            .enumerate()
            .map(|(i, c)| {
                let source = inputs.get(i).copied().flatten().filter(|_| c.on)?;
                Some(c.read(source, i, sampling))
            })
            .collect();
        // The maths channel may use an input whose own trace is off.
        let operand = |i: usize| {
            let source = inputs.get(i).copied().flatten()?;
            Some(request.channels.get(i)?.read(source, i, sampling))
        };
        let math = request.math.map(|m| Math { op: m.op, a: operand(m.a), b: operand(m.b) });

        let mut channels: Vec<Option<&dyn Source>> =
            scaled.iter().map(|c| c.as_ref().map(|c| c as &dyn Source)).collect();
        if let Some(math) = &math {
            channels.push(math.is_ready().then_some(math as &dyn Source));
        }
        // Every input that matters has to be there.
        let listened: Option<Vec<Listened>> = request
            .trigger_inputs()
            .into_iter()
            .map(|(i, input, pattern)| {
                let source = input.read(inputs.get(i).copied().flatten()?, i, None);
                Some(Listened { source, pattern })
            })
            .collect();
        let listened = Pattern(listened.unwrap_or_default());
        let trigger = (!listened.0.is_empty()).then_some(&listened as &dyn Source);

        let bus = request.bus_inputs().map(|line| {
            let (i, input) = line?;
            Some(input.read(inputs.get(i).copied().flatten()?, i, None))
        });
        let bus = [&bus[0], &bus[1]].map(|line| line.as_ref().map(|l| l as &dyn Source));

        let frame = self.scope.frame(&channels, trigger, bus, now);
        let shown = frame.sweeps.iter().find(|s| s.acquisition.complete).or(frame.sweeps.first());
        // What an averaging scope measures is the average.
        let averaged = frame.averaged.as_ref();
        let measurable: Vec<Option<&dyn Source>> = match averaged {
            Some(a) => a.traces.iter().map(|t| t.as_ref().map(|t| t as &dyn Source)).collect(),
            None => channels.clone(),
        };
        let window = shown.map(|s| (s.acquisition.from, s.acquisition.to.min(now)));
        let covers = |c: &&dyn Source, (from, to): (f64, f64)| {
            c.range().is_some_and(|r| r.0 <= from && r.1 >= to)
        };
        let readings = match (&self.readings, window) {
            (Some((kept, readings)), Some(window)) if *kept == window => readings.clone(),
            (_, None) => Readings { measured: vec![None; channels.len()], phase: None },
            (_, Some((from, to))) => {
                let trace = |i: usize| measurable.get(i).copied().flatten();
                let both = trace(0).zip(trace(1));
                let readings = Readings {
                    measured: measurable
                        .iter()
                        .map(|c| c.and_then(|c| measure(c, from, to)))
                        .collect(),
                    phase: both
                        .filter(|_| request.channels.len() > 1)
                        .and_then(|(a, b)| phase_degrees(a, b, from, to)),
                };
                let last = channels.iter().flatten().all(|c| covers(c, (from, to)));
                self.readings = last.then(|| ((from, to), readings.clone()));
                readings
            }
        };
        let Readings { measured, phase } = readings;

        let end = self.scope.stopped_at().map_or(now, |t| t.min(now));
        let spectrum = request.spectrum.and_then(|r| {
            // The spectrum has its own sample rate, so that no tone shows up in the wrong place.
            let input = request.channels.get(r.channel).filter(|c| c.on)?;
            let source = inputs.get(r.channel).copied().flatten()?;
            let source = &input.read(source, r.channel, None) as &dyn Source;
            // Overlapping spectra on a fixed grid in time, so that the same
            // moment always shows the same one.
            let step = r.settings.duration() / 8.0;
            let end = (end / step).floor() * step;
            if let Some((at, kept)) = &self.spectrum
                && *at == end
            {
                return kept.clone();
            }
            let fresh = spectrum(source, end, &r.settings);
            let window = (end - r.settings.duration(), end);
            self.spectrum = covers(&source, window).then(|| (end, fresh.clone()));
            fresh
        });
        let symbols: Vec<Symbol> = window.map_or_else(Vec::new, |(from, to)| {
            self.scope.symbols(from, to, end).take(MAX_SYMBOLS).copied().collect()
        });
        let distortion = spectrum.as_ref().and_then(|s| s.distortion.as_ref());

        let start = out.len();
        let u32s = [
            0,
            match frame.status {
                Status::Armed => 0,
                Status::Triggered => 1,
                Status::Free => 2,
                Status::Roll => 3,
                Status::Stopped => 4,
            },
            channels.len() as u32,
            request.settings.columns as u32,
            frame.sweeps.len() as u32,
            spectrum.as_ref().map_or(0, |s| s.magnitude.len() as u32),
            distortion.map_or(0, |d| d.harmonics.len() as u32),
            MEASUREMENT_FIELDS as u32,
        ];
        out.extend(u32s.iter().flat_map(|v| v.to_le_bytes()));
        let mut f64s = |values: &[f64]| out.extend(values.iter().flat_map(|v| v.to_le_bytes()));
        f64s(&[phase.unwrap_or(f64::NAN)]);
        f64s(&[spectrum.as_ref().map_or(f64::NAN, |s| s.resolution)]);
        f64s(
            &distortion
                .map_or([f64::NAN; 4], |d| [d.fundamental, d.level, d.thd, d.thd_plus_noise]),
        );
        f64s(&[averaged.map_or(0.0, |a| a.count as f64)]);
        f64s(&[self.scope.trigger_rate(end).unwrap_or(f64::NAN)]);
        f64s(&[symbols.len() as f64]);
        let tally = self.scope.tally(end);
        f64s(&[f64::from(tally.tested), f64::from(tally.failed)]);
        f64s(distortion.map_or(&[], |d| &d.harmonics));
        for m in &measured {
            f64s(&m.as_ref().map_or([f64::NAN; MEASUREMENT_FIELDS], fields));
        }
        for sweep in &frame.sweeps {
            let a = sweep.acquisition;
            let complete = f64::from(u8::from(a.complete));
            f64s(&[a.from, a.to, a.trigger.unwrap_or(f64::NAN), complete]);
        }
        for s in &symbols {
            out.extend([s.from, s.to].iter().flat_map(|v| v.to_le_bytes()));
            let words = [s.kind as u32, s.value, s.bits, flags(s)];
            out.extend(words.iter().flat_map(|v| v.to_le_bytes()));
        }
        let mut f32s = |v: f32| out.extend(v.to_le_bytes());
        spectrum.iter().flat_map(|s| &s.magnitude).for_each(|v| f32s(*v));
        for channel in frame.sweeps.iter().flat_map(|s| &s.channels) {
            for i in 0..request.settings.columns {
                f32s(channel.min.get(i).copied().unwrap_or(f32::NAN));
                f32s(channel.max.get(i).copied().unwrap_or(f32::NAN));
            }
        }
        while !(out.len() - start).is_multiple_of(8) {
            out.push(0);
        }
        let length = (out.len() - start) as u32;
        out[start..start + 4].copy_from_slice(&length.to_le_bytes());
    }
}

/// The fault, counted from 1, and 8 for a CAN frame that asks for data.
fn flags(s: &Symbol) -> u32 {
    let fault = match s.fault {
        None => 0,
        Some(Fault::Parity) => 1,
        Some(Fault::Framing) => 2,
        Some(Fault::NoAcknowledge) => 3,
        Some(Fault::Stuffing) => 4,
        Some(Fault::Checksum) => 5,
    };
    fault + if s.remote { 8 } else { 0 }
}

/// The order is part of the format.
fn fields(m: &Measurements) -> [f64; MEASUREMENT_FIELDS] {
    let or_nan = |v: Option<f64>| v.unwrap_or(f64::NAN);
    let from = |s: Option<Span>| or_nan(s.map(|s| s.from));
    let to = |s: Option<Span>| or_nan(s.map(|s| s.to));
    [
        m.min,
        m.max,
        m.top,
        m.base,
        m.mean,
        m.rms,
        m.ac_rms,
        or_nan(m.frequency),
        or_nan(m.period),
        or_nan(m.duty),
        or_nan(m.rise_time),
        or_nan(m.fall_time),
        m.overshoot,
        f64::from(m.cycles),
        from(m.cycles_span),
        to(m.cycles_span),
        from(m.period_span),
        to(m.period_span),
        from(m.rise_span),
        to(m.rise_span),
        from(m.fall_span),
        to(m.fall_span),
    ]
}

pub(crate) struct Scaled<'a> {
    source: &'a dyn Source,
    gain: f64,
}

impl Source for Scaled<'_> {
    fn range(&self) -> Option<(f64, f64)> {
        self.source.range()
    }

    fn visit(&self, from: f64, to: f64, visit: &mut dyn FnMut(&[f64], &[f32])) {
        if self.gain == 1.0 {
            return self.source.visit(from, to, visit);
        }
        let mut scaled = Vec::new();
        self.source.visit(from, to, &mut |times, values| {
            scaled.clear();
            scaled.extend(values.iter().map(|v| v * self.gain as f32));
            visit(times, &scaled);
        });
    }
}

/// An input as the trigger sees it.
struct Listened<'a> {
    source: Limited<Scaled<'a>>,
    pattern: Option<PatternInput>,
}

impl Source for Listened<'_> {
    fn range(&self) -> Option<(f64, f64)> {
        self.source.range()
    }

    fn visit(&self, from: f64, to: f64, visit: &mut dyn FnMut(&[f64], &[f32])) {
        let Some(p) = self.pattern else {
            return self.source.visit(from, to, visit);
        };
        let scale = if p.high { 1.0 } else { -1.0 } / p.volts_per_div;
        let mut margins = Vec::new();
        self.source.visit(from, to, &mut |times, values| {
            margins.clear();
            margins.extend(values.iter().map(|&v| ((f64::from(v) - p.level) * scale) as f32));
            visit(times, &margins);
        });
    }
}

/// How well all inputs of a pattern meet their conditions at the same time.
struct Pattern<'a>(Vec<Listened<'a>>);

impl Source for Pattern<'_> {
    fn range(&self) -> Option<(f64, f64)> {
        let ranges: Option<Vec<_>> = self.0.iter().map(Source::range).collect();
        let shared = |a: (f64, f64), b: (f64, f64)| (a.0.max(b.0), a.1.min(b.1));
        ranges?.into_iter().reduce(shared).filter(|(from, to)| from <= to)
    }

    fn visit(&self, from: f64, to: f64, visit: &mut dyn FnMut(&[f64], &[f32])) {
        match &self.0[..] {
            [] => {}
            [one] => one.visit(from, to, visit),
            [first, second, rest @ ..] => {
                let both = Record::lowest(first, second, from, to);
                let worst = rest.iter().fold(both, |w, next| Record::lowest(&w, next, from, to));
                worst.visit(from, to, visit);
            }
        }
    }
}

struct Math<'a> {
    op: MathOp,
    a: Option<Limited<Scaled<'a>>>,
    b: Option<Limited<Scaled<'a>>>,
}

impl Math<'_> {
    fn is_ready(&self) -> bool {
        self.a.is_some() && self.b.is_some()
    }
}

impl Source for Math<'_> {
    fn known_until(&self, t: f64) -> f64 {
        [&self.a, &self.b].into_iter().flatten().map(|s| s.known_until(t)).fold(t, f64::min)
    }

    fn range(&self) -> Option<(f64, f64)> {
        let (a, b) = (self.a.as_ref()?.range()?, self.b.as_ref()?.range()?);
        Some((a.0.max(b.0), a.1.min(b.1))).filter(|(from, to)| from <= to)
    }

    fn visit(&self, from: f64, to: f64, visit: &mut dyn FnMut(&[f64], &[f32])) {
        if let (Some(a), Some(b)) = (&self.a, &self.b) {
            Record::combined(a, b, self.op, from, to).visit(from, to, visit);
        }
    }
}
