//! The oscilloscope: decides which stretches of the waveform are on the screen.

use crate::source::{Source, segments};
use crate::sweep::{Columns, columns};
use crate::trigger::{Detector, TriggerKind};
use serde::{Deserialize, Serialize};
use std::collections::VecDeque;

/// Trigger times kept. Far more than any screen shows; bounds memory.
const MAX_EVENTS: usize = 1 << 20;
/// Detector states kept, so that rewinding does not rescan all history.
const MAX_CHECKPOINTS: usize = 4096;
/// From this width on, an untriggered screen scrolls instead of redrawing.
const ROLL_FROM: f64 = 0.5;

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
    pub divisions: u32,
    /// Where the trigger sits on the screen: 0 is the left edge, 1 the right.
    /// Values outside show what happened long before or after the trigger.
    pub trigger_position: f64,
    /// Which channel feeds the trigger.
    pub trigger_channel: usize,
    pub trigger: TriggerKind,
    /// Volts the signal must move back before it can trigger again.
    pub hysteresis: f64,
    /// Least time between triggers, in seconds.
    pub holdoff: f64,
    pub mode: Mode,
    /// Simulated time at which the user pressed Stop, if stopped.
    pub stopped_at: Option<f64>,
    /// Finished sweeps to return, for persistence.
    pub sweeps: usize,
    pub columns: usize,
}

impl ScopeSettings {
    fn width(&self) -> f64 {
        self.time_per_div * f64::from(self.divisions)
    }

    fn before(&self) -> f64 {
        self.width() * self.trigger_position
    }

    fn after(&self) -> f64 {
        self.width() - self.before()
    }

    fn is_valid(&self) -> bool {
        self.width().is_finite()
            && self.width() > 0.0
            && self.trigger_position.is_finite()
            && self.holdoff.is_finite()
    }

    /// The settings that decide which triggers are accepted.
    fn trigger_key(&self) -> (usize, TriggerKind, f64, f64) {
        (
            self.trigger_channel,
            self.trigger,
            self.hysteresis,
            self.width().max(self.holdoff),
        )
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
}

pub struct Scope {
    settings: ScopeSettings,
    detector: Detector,
    /// Every event found, and those left after holdoff and dead time.
    events: VecDeque<f64>,
    accepted: VecDeque<f64>,
    checkpoints: VecDeque<(f64, Detector)>,
    scanned_to: Option<f64>,
    /// The last screen. A finished sweep never changes, so it is not redrawn.
    drawn: Vec<Sweep>,
}

impl Scope {
    pub fn new(settings: ScopeSettings) -> Self {
        Self {
            detector: Detector::new(settings.trigger, settings.hysteresis),
            settings,
            events: VecDeque::new(),
            accepted: VecDeque::new(),
            checkpoints: VecDeque::new(),
            scanned_to: None,
            drawn: Vec::new(),
        }
    }

    pub fn settings(&self) -> &ScopeSettings {
        &self.settings
    }

    /// Applies new settings. History is searched again if the trigger changed.
    pub fn set_settings(&mut self, settings: ScopeSettings) {
        if settings.trigger_key() == self.settings.trigger_key() {
            if settings.columns != self.settings.columns {
                self.drawn.clear();
            }
            self.settings = settings;
        } else {
            *self = Self::new(settings);
        }
    }

    /// Draws every sweep again. Call this when the channels themselves changed.
    pub fn redraw(&mut self) {
        self.drawn.clear();
    }

    /// Forgets everything after `t`. Call this when the past was changed and the
    /// simulation will produce a different future.
    pub fn discard_after(&mut self, t: f64) {
        self.drawn.retain(|s| s.acquisition.to <= t);
        if self.scanned_to.is_none_or(|scanned| scanned <= t) {
            return;
        }
        while self.checkpoints.back().is_some_and(|(at, _)| *at > t) {
            self.checkpoints.pop_back();
        }
        let (at, detector) = match self.checkpoints.back() {
            Some(&(at, detector)) => (Some(at), detector),
            None => (
                None,
                Detector::new(self.settings.trigger, self.settings.hysteresis),
            ),
        };
        self.detector = detector;
        self.scanned_to = at;
        let keep = at.unwrap_or(f64::NEG_INFINITY);
        for list in [&mut self.events, &mut self.accepted] {
            list.truncate(list.partition_point(|&e| e <= keep));
        }
    }

    /// The screen at simulated time `now`. `channels` are the traces to draw, and
    /// `trigger` is the waveform to trigger on.
    pub fn frame(
        &mut self,
        channels: &[Option<&dyn Source>],
        trigger: Option<&dyn Source>,
        now: f64,
    ) -> ScopeFrame {
        let nothing = ScopeFrame {
            status: Status::Armed,
            sweeps: Vec::new(),
        };
        if !self.settings.is_valid() || now.is_nan() {
            return nothing;
        }
        if let Some(source) = trigger {
            self.scan(source);
        }
        let ranges = channels.iter().flatten().filter_map(|s| s.range());
        let Some(start) = ranges.map(|r| r.0).reduce(f64::min) else {
            return nothing;
        };
        let (status, acquisitions) = self.acquisitions(start, now);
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
                Sweep {
                    acquisition,
                    channels: channels.iter().map(reduce).collect(),
                }
            })
            .collect();
        // History can still be filled in for a signal that was only just
        // connected, so a sweep that starts before its data does is not final.
        let covered = |s: &&Sweep| {
            s.acquisition.complete
                && channels.iter().flatten().all(|c| {
                    c.range().is_some_and(|(from, to)| {
                        from <= s.acquisition.from && to >= s.acquisition.to
                    })
                })
        };
        self.drawn = sweeps.iter().filter(covered).cloned().collect();
        ScopeFrame { status, sweeps }
    }

    fn reduce(&self, source: &dyn Source, a: Acquisition, now: f64) -> Columns {
        let count = self.settings.columns;
        if a.complete {
            return columns(source, a.from, a.to, count);
        }
        // Only what has happened by `now`, even if retained history goes further.
        let until = Until { source, end: now };
        columns(&until, a.from, a.to, count)
    }

    /// Searches waveform that has not been searched yet.
    fn scan(&mut self, source: &dyn Source) {
        let Some((start, end)) = source.range() else {
            return;
        };
        let from = self.scanned_to.unwrap_or(start).max(start);
        let spacing = self.settings.width().max(self.settings.holdoff);
        if end > from || self.scanned_to.is_none() {
            let Self {
                detector,
                events,
                accepted,
                ..
            } = self;
            segments(source, from, end, |s| {
                detector.feed(s, |t| {
                    if events.back().is_some_and(|&last| t <= last) {
                        return;
                    }
                    events.push_back(t);
                    if accepted.back().is_none_or(|&last| t >= last + spacing) {
                        accepted.push_back(t);
                    }
                });
            });
            self.scanned_to = Some(end);
            self.checkpoints.push_back((end, self.detector));
        }
        for list in [&mut self.events, &mut self.accepted] {
            let old = list
                .partition_point(|&t| t < start)
                .max(list.len().saturating_sub(MAX_EVENTS));
            list.drain(..old);
        }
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
        let stopped = s.stopped_at.is_some_and(|t| t <= now);
        let now = s.stopped_at.map_or(now, |t| t.min(now));
        let status = |running| if stopped { Status::Stopped } else { running };
        let at = |t: f64| Acquisition {
            from: t - s.before(),
            to: t + s.after(),
            trigger: Some(t),
            complete: t + s.after() <= now,
        };

        if let Mode::Single { armed_at } = s.mode {
            // The part of the screen before the trigger is recorded after arming.
            let ready = armed_at + s.before().max(0.0);
            let first = self.events.partition_point(|&t| t < ready);
            return match self.events.get(first).filter(|&&t| t <= now) {
                Some(&t) if at(t).complete => (Status::Stopped, vec![at(t)]),
                Some(&t) => (status(Status::Triggered), vec![at(t)]),
                None => (status(Status::Armed), Vec::new()),
            };
        }

        let newest = Acquisition {
            from: now - s.width(),
            to: now,
            trigger: None,
            complete: true,
        };
        if s.mode == Mode::Roll {
            return (status(Status::Roll), vec![newest]);
        }

        let seen = self.accepted.partition_point(|&t| t <= now);
        let mut triggered = Vec::new();
        for &t in self.accepted.range(..seen).rev() {
            let sweep = at(t);
            let finished = triggered
                .iter()
                .filter(|a: &&Acquisition| a.complete)
                .count();
            if finished >= s.sweeps.max(1) {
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
        let patience = 2.0 * s.width().max(s.holdoff) + s.after().max(0.0);
        let recent = triggered
            .first()
            .and_then(|a| a.trigger)
            .is_some_and(|t| now - t <= patience);
        if s.mode == Mode::Normal || recent {
            let running = if recent {
                Status::Triggered
            } else {
                Status::Armed
            };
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
        for back in 0..=s.sweeps.max(1) {
            let from = (current - back as f64) * width;
            let complete = from + width <= now;
            if from + width <= start || (!complete && from >= now) {
                continue;
            }
            free.push(Acquisition {
                from,
                to: from + width,
                trigger: None,
                complete,
            });
        }
        (status(Status::Free), free)
    }
}

/// A waveform that ends at `end`, however much more is retained.
struct Until<'a> {
    source: &'a dyn Source,
    end: f64,
}

impl Source for Until<'_> {
    fn range(&self) -> Option<(f64, f64)> {
        self.source
            .range()
            .filter(|r| r.0 <= self.end)
            .map(|(a, b)| (a, b.min(self.end)))
    }

    fn visit(&self, from: f64, to: f64, visit: &mut dyn FnMut(&[f64], &[f32])) {
        let to = to.min(self.end);
        segments(self.source, from, to, |s| {
            visit(&[s.t0, s.t1], &[s.v0 as f32, s.v1 as f32])
        });
    }
}
