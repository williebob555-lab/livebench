//! The oscilloscope: decides which stretches of the waveform are on the screen.

use crate::bus::{Bus, BusSettings, Symbol};
use crate::front_end::Sampling;
use crate::mask::{MaskTest, Tally, Tester};
use crate::source::{Record, Source, segments};
use crate::sweep::{Columns, columns, points};
use crate::trigger::{Detector, TriggerKind};
use serde::{Deserialize, Serialize};
use std::collections::VecDeque;

/// Trigger times kept. Far more than any screen shows; bounds memory.
const MAX_EVENTS: usize = 1 << 20;
/// Detector states kept, so that rewinding does not rescan all history.
const MAX_CHECKPOINTS: usize = 4096;
/// From this width on, an untriggered screen scrolls instead of redrawing.
const ROLL_FROM: f64 = 0.5;
/// Symbols of a bus that are kept.
const MAX_SYMBOLS: usize = 1 << 18;
/// Points across the screen of an averaged trace.
const AVERAGED_POINTS: usize = 4000;
/// Triggers that the trigger rate is taken from.
const RATE_EVENTS: usize = 64;

#[derive(Clone, Copy, Debug, PartialEq, Serialize, Deserialize)]
#[serde(tag = "mode", rename_all = "camelCase")]
pub enum Mode {
    /// Draws without a trigger when none arrives, so there is always a trace.
    Auto,
    /// Draws only on a trigger and otherwise keeps the last trace.
    Normal,
    /// Draws the first trigger after `armed_at`, then keeps it.
    #[serde(rename_all = "camelCase")]
    Single { armed_at: f64 },
    /// Always the most recent stretch, without triggering. Meters read this way.
    Roll,
}

#[derive(Clone, Copy, Debug, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ScopeSettings {
    pub time_per_div: f64,
    pub divisions: f64,
    /// Where the trigger sits on the screen: 0 is the left edge, 1 the right.
    /// Values outside show what happened long before or after the trigger.
    pub trigger_position: f64,
    /// Which channel feeds the trigger.
    pub trigger_channel: usize,
    pub trigger: TriggerKind,
    /// The bus to read, for its own sake or to trigger on.
    #[serde(default)]
    pub bus: Option<BusSettings>,
    /// Volts the signal must move back before it can trigger again.
    pub hysteresis: f64,
    /// Least time between triggers, in seconds.
    pub holdoff: f64,
    pub mode: Mode,
    /// Simulated time at which the user pressed Force Trig, which counts as a trigger if the scope
    /// was waiting for one.
    #[serde(default)]
    pub forced_at: Option<f64>,
    /// Simulated time at which the user pressed Stop, if stopped.
    pub stopped_at: Option<f64>,
    /// Finished sweeps to return, for persistence.
    pub sweeps: usize,
    pub columns: usize,
    /// How the inputs are sampled. Absent to draw every bend of the waveform.
    #[serde(default)]
    pub sampling: Option<Sampling>,
    /// Sweeps that are averaged into the one shown. 0 and 1 show each sweep as it is.
    #[serde(default)]
    pub averages: usize,
}

impl ScopeSettings {
    /// How long after its end a sweep is finished.
    fn delay(&self) -> f64 {
        self.sampling.map_or(0.0, Sampling::delay)
    }

    /// Finished sweeps needed for one screen.
    fn finished(&self) -> usize {
        self.sweeps.max(self.averages).max(1)
    }

    fn width(&self) -> f64 {
        self.time_per_div * self.divisions
    }

    fn before(&self) -> f64 {
        self.width() * self.trigger_position
    }

    fn after(&self) -> f64 {
        self.width() - self.before()
    }

    /// Least time from one trigger to the next.
    fn spacing(&self) -> f64 {
        self.width().max(self.holdoff)
    }

    fn is_valid(&self) -> bool {
        self.width().is_finite()
            && self.width() > 0.0
            && self.trigger_position.is_finite()
            && self.holdoff.is_finite()
            && self.delay().is_finite()
    }

    /// The settings that decide which triggers are accepted.
    fn trigger_key(&self) -> (usize, TriggerKind, Option<BusSettings>, f64, f64) {
        (self.trigger_channel, self.trigger, self.bus, self.hysteresis, self.spacing())
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum Status {
    /// Waiting for a trigger.
    Armed,
    /// Showing triggered sweeps.
    Triggered,
    /// Showing sweeps without a trigger.
    Free,
    /// Scrolling without a trigger.
    Roll,
    Stopped,
}

/// The time range of one sweep.
#[derive(Clone, Copy, Debug, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Acquisition {
    pub from: f64,
    pub to: f64,
    pub trigger: Option<f64>,
    /// False while the beam is still crossing the screen.
    pub complete: bool,
}

#[derive(Clone, Debug, PartialEq)]
pub struct Sweep {
    pub acquisition: Acquisition,
    /// One entry per channel. Channels without a source are empty.
    pub channels: Vec<Columns>,
}

#[derive(Clone, Debug, PartialEq)]
pub struct ScopeFrame {
    pub status: Status,
    /// Newest first. At most one, the first, is incomplete.
    pub sweeps: Vec<Sweep>,
    pub averaged: Option<Averaged>,
}

/// The mean of several sweeps, lined up at their triggers. What repeats stays, and what does not,
/// such as noise, gets smaller.
#[derive(Clone, Debug, PartialEq)]
pub struct Averaged {
    /// Sweeps in the average.
    pub count: usize,
    /// One per channel, at the time of the newest sweep.
    pub traces: Vec<Option<Record>>,
}

pub struct Scope {
    settings: ScopeSettings,
    detector: Detector,
    /// Every event found, and those left after holdoff and dead time.
    events: VecDeque<f64>,
    accepted: VecDeque<f64>,
    /// What the bus said.
    symbols: VecDeque<Symbol>,
    bus: Option<Bus>,
    checkpoints: VecDeque<(f64, Detector, Option<Bus>)>,
    scanned_to: Option<f64>,
    /// The last screen. A finished sweep never changes, so it is not redrawn.
    drawn: Vec<Sweep>,
    /// Finished sweeps at evenly spaced points, for averaging.
    resampled: Vec<(Acquisition, Vec<Vec<f32>>)>,
    tester: Tester,
}

impl Scope {
    pub fn new(settings: ScopeSettings) -> Self {
        Self {
            detector: Detector::new(settings.trigger, settings.hysteresis),
            bus: settings.bus.as_ref().map(Bus::new),
            settings,
            events: VecDeque::new(),
            symbols: VecDeque::new(),
            accepted: VecDeque::new(),
            checkpoints: VecDeque::new(),
            scanned_to: None,
            drawn: Vec::new(),
            resampled: Vec::new(),
            tester: Tester::default(),
        }
    }

    pub fn settings(&self) -> &ScopeSettings {
        &self.settings
    }

    /// Applies new settings. History is searched again if the trigger changed.
    pub fn set_settings(&mut self, settings: ScopeSettings) {
        if settings.trigger_key() == self.settings.trigger_key() {
            if settings.sampling != self.settings.sampling {
                self.redraw();
            } else if (settings.columns, settings.averages)
                != (self.settings.columns, self.settings.averages)
            {
                self.drawn.clear();
            }
            self.settings = settings;
        } else {
            self.tester.restart();
            let tester = std::mem::take(&mut self.tester);
            *self = Self { tester, ..Self::new(settings) };
        }
    }

    /// Tests every triggered sweep from now on, or stops testing.
    pub fn set_mask(&mut self, mask: Option<MaskTest>) {
        self.tester.set_mask(mask);
    }

    /// Results of the mask test at `now`.
    pub fn tally(&self, now: f64) -> Tally {
        self.tester.tally(now)
    }

    /// When the scope stopped, because the user or a failed test stopped it.
    pub fn stopped_at(&self) -> Option<f64> {
        self.settings.stopped_at.into_iter().chain(self.tester.stop()).reduce(f64::min)
    }

    /// Draws every sweep again. Call this when the channels themselves changed.
    pub fn redraw(&mut self) {
        self.drawn.clear();
        self.resampled.clear();
        self.tester.restart();
    }

    /// Forgets everything after `t`. Call this when the past was changed and the
    /// simulation will produce a different future.
    pub fn discard_after(&mut self, t: f64) {
        self.tester.discard_after(t);
        let kept = t - self.settings.delay();
        self.drawn.retain(|s| s.acquisition.to <= kept);
        self.resampled.retain(|(a, _)| a.to <= kept);
        if self.scanned_to.is_none_or(|scanned| scanned <= t) {
            return;
        }
        while self.checkpoints.back().is_some_and(|(at, ..)| *at > t) {
            self.checkpoints.pop_back();
        }
        let (at, detector, bus) = match self.checkpoints.back() {
            Some(&(at, detector, bus)) => (Some(at), detector, bus),
            None => {
                let fresh = Self::new(self.settings);
                (None, fresh.detector, fresh.bus)
            }
        };
        (self.detector, self.bus) = (detector, bus);
        self.scanned_to = at;
        let keep = at.unwrap_or(f64::NEG_INFINITY);
        for list in [&mut self.events, &mut self.accepted] {
            list.truncate(list.partition_point(|&e| e <= keep));
        }
        self.symbols.truncate(self.symbols.partition_point(|s| s.at <= keep));
    }

    /// The screen at simulated time `now`. `channels` are the traces to draw, and
    /// `trigger` is the waveform to trigger on. `bus` are the waveforms of the lines of the bus.
    pub fn frame(
        &mut self,
        channels: &[Option<&dyn Source>],
        trigger: Option<&dyn Source>,
        bus: [Option<&dyn Source>; 2],
        now: f64,
    ) -> ScopeFrame {
        let nothing = ScopeFrame { status: Status::Armed, sweeps: Vec::new(), averaged: None };
        if !self.settings.is_valid() || now.is_nan() {
            return nothing;
        }
        self.scan(trigger, bus);
        let ranges = channels.iter().flatten().filter_map(|s| s.range());
        let Some(start) = ranges.map(|r| r.0).reduce(f64::min) else {
            return nothing;
        };
        self.test(channels, start, now);
        let (status, acquisitions) = self.acquisitions(start, now);
        if self.settings.averages > 1
            && status != Status::Roll
            && acquisitions.iter().any(|a| a.complete)
        {
            return self.average(status, &acquisitions, channels);
        }
        let sweeps: Vec<Sweep> = acquisitions
            .into_iter()
            .map(|acquisition| {
                let same =
                    |s: &&Sweep| s.acquisition == acquisition && s.channels.len() == channels.len();
                if let Some(drawn) = self.drawn.iter().find(same) {
                    return drawn.clone();
                }
                let reduce = |c: &Option<&dyn Source>| {
                    c.map_or_else(Columns::default, |s| self.reduce(s, acquisition, now))
                };
                Sweep { acquisition, channels: channels.iter().map(reduce).collect() }
            })
            .collect();
        self.drawn = sweeps.iter().filter(|s| is_final(channels, s.acquisition)).cloned().collect();
        ScopeFrame { status, sweeps, averaged: None }
    }

    /// Holds sweeps that were not tested yet against the mask.
    fn test(&mut self, channels: &[Option<&dyn Source>], start: f64, now: f64) {
        let after = self.settings.after() + self.settings.delay();
        let end = self.settings.stopped_at.map_or(now, |t| t.min(now));
        if let Mode::Single { .. } = self.settings.mode {
            let (_, caught) = self.acquisitions(start, now);
            let triggers = caught.iter().rev().filter_map(|a| a.trigger);
            let next = triggers.filter(|t| self.tester.tested_to().is_none_or(|last| *t > last));
            let next: Vec<f64> = next.collect();
            return self.tester.test(channels, next.into_iter(), after, end);
        }
        let done = self.tester.tested_to();
        let first = done.map_or(0, |done| self.accepted.partition_point(|&t| t <= done));
        self.tester.test(channels, self.accepted.range(first..).copied(), after, end);
    }

    /// One sweep with the mean of all finished ones. It changes when another one finishes.
    fn average(
        &mut self,
        status: Status,
        acquisitions: &[Acquisition],
        channels: &[Option<&dyn Source>],
    ) -> ScopeFrame {
        let finished = acquisitions.iter().filter(|a| a.complete).take(self.settings.averages);
        let mut kept = Vec::new();
        let mut sums = vec![vec![(0.0, 0u32); AVERAGED_POINTS]; channels.len()];
        let mut newest = None;
        let mut count = 0;
        for &a in finished {
            newest.get_or_insert(a);
            count += 1;
            let known = self
                .resampled
                .iter()
                .position(|(known, traces)| *known == a && traces.len() == channels.len());
            let traces = match known {
                Some(at) => self.resampled.swap_remove(at).1,
                None => channels
                    .iter()
                    .map(|c| c.map_or(Vec::new(), |c| points(c, a.from, a.to, AVERAGED_POINTS)))
                    .collect(),
            };
            for (sums, trace) in sums.iter_mut().zip(&traces) {
                for ((sum, count), v) in sums.iter_mut().zip(trace).filter(|(_, v)| !v.is_nan()) {
                    *sum += f64::from(*v);
                    *count += 1;
                }
            }
            if is_final(channels, a) {
                kept.push((a, traces));
            }
        }
        self.resampled = kept;
        let Some(acquisition) = newest else {
            return ScopeFrame { status, sweeps: Vec::new(), averaged: None };
        };
        let step = (acquisition.to - acquisition.from) / (AVERAGED_POINTS - 1) as f64;
        let traces: Vec<Option<Record>> = sums
            .iter()
            .map(|sums| {
                let mut record = Record::new();
                for (i, (sum, count)) in sums.iter().enumerate().filter(|(_, s)| s.1 > 0) {
                    record.push(acquisition.from + i as f64 * step, sum / f64::from(*count));
                }
                (!record.is_empty()).then_some(record)
            })
            .collect();
        let reduce = |t: &Option<Record>| {
            t.as_ref().map_or_else(Columns::default, |t| {
                columns(t, acquisition.from, acquisition.to, self.settings.columns)
            })
        };
        let sweep = Sweep { acquisition, channels: traces.iter().map(reduce).collect() };
        ScopeFrame { status, sweeps: vec![sweep], averaged: Some(Averaged { count, traces }) }
    }

    /// What the bus said from `from` to `to`, as far as it was certain at `now`.
    pub fn symbols(&self, from: f64, to: f64, now: f64) -> impl Iterator<Item = &Symbol> {
        let first = self.symbols.partition_point(|s| s.at < from);
        self.symbols.range(first..).take_while(move |s| s.at <= now && s.from <= to)
    }

    /// Triggers per second just before `now`, as the counter of a real scope shows. It counts at
    /// the input, so it is right even when the samples are too far apart to tell.
    pub fn trigger_rate(&self, now: f64) -> Option<f64> {
        let seen = self.events.partition_point(|&t| t <= now);
        let recent = self.events.range(seen.saturating_sub(RATE_EVENTS)..seen);
        let (first, last) = (*recent.clone().next()?, *recent.clone().next_back()?);
        let period = (last - first) / (recent.len().checked_sub(1).filter(|&n| n > 0)? as f64);
        (period > 0.0 && now - last < 3.0 * period).then_some(1.0 / period)
    }

    fn reduce(&self, source: &dyn Source, a: Acquisition, now: f64) -> Columns {
        let count = self.settings.columns;
        if a.complete {
            return columns(source, a.from, a.to, count);
        }
        // Only what has happened by `now`, even if retained history goes further.
        let until = Until { source, end: source.known_until(now) };
        columns(&until, a.from, a.to, count)
    }

    /// Searches waveform that has not been searched yet.
    fn scan(&mut self, trigger: Option<&dyn Source>, bus: [Option<&dyn Source>; 2]) {
        let ranges = trigger.iter().chain(bus.iter().flatten()).map(|s| s.range());
        let both = |a: (f64, f64), b: (f64, f64)| (a.0.max(b.0), a.1.min(b.1));
        let Some((start, end)) =
            ranges.collect::<Option<Vec<_>>>().and_then(|r| r.into_iter().reduce(both))
        else {
            return;
        };
        let from = self.scanned_to.unwrap_or(start).max(start);
        let spacing = self.settings.spacing();
        if end > from || self.scanned_to.is_none() {
            let Self { settings, detector, events, accepted, symbols, .. } = self;
            let mut event = |t: f64| {
                if events.back().is_some_and(|&last| t <= last) {
                    return;
                }
                events.push_back(t);
                if accepted.back().is_none_or(|&last| t >= last + spacing) {
                    accepted.push_back(t);
                }
            };
            if let Some(source) = trigger {
                segments(source, from, end, |s| detector.feed(s, &mut event));
            }
            if let Some(reader) = &mut self.bus {
                reader.read(bus, from, end, |symbol, id| {
                    symbols.push_back(symbol);
                    if let TriggerKind::Bus { wanted } = settings.trigger
                        && wanted.accepts(&symbol, id)
                    {
                        event(symbol.at);
                    }
                });
            }
            self.scanned_to = Some(end);
            self.checkpoints.push_back((end, self.detector, self.bus));
        }
        for list in [&mut self.events, &mut self.accepted] {
            let old =
                list.partition_point(|&t| t < start).max(list.len().saturating_sub(MAX_EVENTS));
            list.drain(..old);
        }
        let old = self.symbols.partition_point(|s| s.at < start);
        self.symbols.drain(..old.max(self.symbols.len().saturating_sub(MAX_SYMBOLS)));
        if self.checkpoints.len() > MAX_CHECKPOINTS {
            // Thin out evenly, keeping the newest.
            let newest = self.checkpoints.len() - 1;
            let mut index = 0;
            self.checkpoints.retain(|_| {
                index += 1;
                (newest + 1 - index).is_multiple_of(2)
            });
        }
    }

    /// Which sweeps are visible at `now`, newest first.
    fn acquisitions(&self, start: f64, now: f64) -> (Status, Vec<Acquisition>) {
        let s = &self.settings;
        let stopped_at = self.stopped_at();
        let stopped = stopped_at.is_some_and(|t| t <= now);
        let now = stopped_at.map_or(now, |t| t.min(now));
        let status = |running| if stopped { Status::Stopped } else { running };
        let at = |t: f64| Acquisition {
            from: t - s.before(),
            to: t + s.after(),
            trigger: Some(t),
            complete: t + s.after() + s.delay() <= now,
        };

        if let Mode::Single { armed_at } = s.mode {
            // The part of the screen before the trigger is recorded after arming.
            let ready = armed_at + s.before().max(0.0);
            let forced = s.forced_at.filter(|&t| t >= armed_at).map(|t| t.max(ready));
            let first = self.events.partition_point(|&t| t < ready);
            let mut caught: Vec<Acquisition> = Vec::new();
            let events = with(self.events.range(first..).copied(), forced);
            for t in events.take_while(|&t| t <= now) {
                let spaced = caught
                    .last()
                    .and_then(|a| a.trigger)
                    .is_none_or(|last| t >= last + s.spacing());
                if spaced {
                    caught.push(at(t));
                }
                if caught.len() == s.averages.max(1) {
                    break;
                }
            }
            caught.reverse();
            let done = caught.len() == s.averages.max(1) && caught.iter().all(|a| a.complete);
            return match (caught.is_empty(), done) {
                (true, _) => (status(Status::Armed), caught),
                (_, true) => (Status::Stopped, caught),
                _ => (status(Status::Triggered), caught),
            };
        }

        let end = now - s.delay();
        let newest = Acquisition { from: end - s.width(), to: end, trigger: None, complete: true };
        if s.mode == Mode::Roll {
            return (status(Status::Roll), vec![newest]);
        }

        let seen = self.accepted.partition_point(|&t| t <= now);
        let mut triggered = Vec::new();
        // Pressing Force Trig does nothing while a sweep is being recorded, and a sweep that it
        // started is not interrupted either.
        let forced = s.forced_at.filter(|&f| {
            let before = self.accepted.partition_point(|&t| t <= f);
            f <= now && before.checked_sub(1).is_none_or(|i| f >= self.accepted[i] + s.spacing())
        });
        let free = |t: &f64| forced.is_none_or(|f| *t <= f || *t >= f + s.spacing());
        let newest_first = self.accepted.range(..seen).rev().copied().filter(free);
        // Negated, the times increase.
        for t in with(newest_first.map(|t| -t), forced.map(|t| -t)).map(|t| -t) {
            let sweep = at(t);
            let finished = triggered.iter().filter(|a: &&Acquisition| a.complete).count();
            if finished >= s.finished() {
                break;
            }
            // Only the newest can still be in progress; a trigger position left
            // of the screen can make several wait for data at once.
            if sweep.complete || (triggered.is_empty() && sweep.from < now) {
                triggered.push(sweep);
            }
        }
        // How long the trigger may be late before it counts as missing. Triggers
        // can be a full spacing plus one signal period apart.
        let patience = 2.0 * s.spacing() + s.after().max(0.0);
        let recent = triggered.first().and_then(|a| a.trigger).is_some_and(|t| now - t <= patience);
        if s.mode == Mode::Normal || recent {
            let running = if recent { Status::Triggered } else { Status::Armed };
            return (status(running), triggered);
        }

        let width = s.width();
        if width >= ROLL_FROM {
            return (status(Status::Roll), vec![newest]);
        }
        // Untriggered sweeps follow each other from the start of time, so that
        // the same moment always shows the same screen.
        let current = (now / width).floor();
        let mut free = Vec::new();
        for back in 0..=s.finished() {
            let from = (current - back as f64) * width;
            let complete = from + width + s.delay() <= now;
            if from + width <= start || (!complete && from >= now) {
                continue;
            }
            free.push(Acquisition { from, to: from + width, trigger: None, complete });
        }
        (status(Status::Free), free)
    }
}

/// Increasing times with one more put in its place.
fn with(times: impl Iterator<Item = f64>, extra: Option<f64>) -> impl Iterator<Item = f64> {
    let (mut times, mut extra) = (times.peekable(), extra);
    std::iter::from_fn(move || match extra {
        Some(t) if times.peek().is_none_or(|&next| t <= next) => extra.take(),
        _ => times.next(),
    })
}

/// Whether nothing about a sweep can change any more. History can still be filled in for a signal
/// that was only just connected, so a sweep that starts before its data does is not final.
fn is_final(channels: &[Option<&dyn Source>], a: Acquisition) -> bool {
    let covers = |c: &&dyn Source| c.range().is_some_and(|r| r.0 <= a.from && r.1 >= a.to);
    a.complete && channels.iter().flatten().all(covers)
}

/// A waveform that ends at `end`, however much more is retained.
struct Until<'a> {
    source: &'a dyn Source,
    end: f64,
}

impl Source for Until<'_> {
    fn range(&self) -> Option<(f64, f64)> {
        self.source.range().filter(|r| r.0 <= self.end).map(|(a, b)| (a, b.min(self.end)))
    }

    fn visit(&self, from: f64, to: f64, visit: &mut dyn FnMut(&[f64], &[f32])) {
        let to = to.min(self.end);
        segments(self.source, from, to, |s| visit(&[s.t0, s.t1], &[s.v0 as f32, s.v1 as f32]));
    }
}
