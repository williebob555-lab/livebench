//! Finding trigger events.
//!
//! A [`Detector`] is fed the waveform one straight piece at a time and reports
//! the exact, interpolated time of each event. It is small and `Copy`, so its
//! state can be checkpointed for rewinding.

use crate::bus::Wanted;
use crate::source::Segment;
use crate::video::{VideoPoint, VideoStandard, VideoSync};
use serde::{Deserialize, Serialize};

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum Slope {
    Rising,
    Falling,
    Either,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum Polarity {
    Positive,
    Negative,
}

/// How long something must last, in seconds.
#[derive(Clone, Copy, Debug, PartialEq, Serialize, Deserialize)]
#[serde(tag = "is", rename_all = "camelCase")]
pub enum Condition {
    ShorterThan { time: f64 },
    LongerThan { time: f64 },
    Between { min: f64, max: f64 },
}

impl Condition {
    pub fn accepts(self, duration: f64) -> bool {
        match self {
            Self::ShorterThan { time } => duration < time,
            Self::LongerThan { time } => duration > time,
            Self::Between { min, max } => duration >= min && duration <= max,
        }
    }
}

/// What the scope waits for.
#[derive(Clone, Copy, Debug, PartialEq, Serialize, Deserialize)]
#[serde(tag = "type", rename_all = "camelCase")]
pub enum TriggerKind {
    /// The signal passes `level`.
    Edge { slope: Slope, level: f64 },
    /// A pulse of a given width. The event is the edge that ends the pulse.
    Pulse { polarity: Polarity, level: f64, width: Condition },
    /// The signal takes a given time from one level to the other.
    /// The event is when it arrives.
    Transition { slope: Slope, low: f64, high: f64, time: Condition },
    /// A pulse passes the first level but falls back before reaching the second.
    Runt { polarity: Polarity, low: f64, high: f64 },
    /// The signal has not crossed `level` for `time` seconds.
    Timeout { level: f64, time: f64 },
    /// The signal has risen through `level` and then stayed above it for `time` seconds.
    Held { level: f64, time: f64 },
    /// The signal leaves the band between the two levels.
    Window { low: f64, high: f64 },
    /// A given time passes from one edge to the next in the same direction.
    /// The event is the second edge.
    Interval { slope: Slope, level: f64, time: Condition },
    /// A line or field starts in a composite video signal. The sync pulses are below `level`, or
    /// above it if the polarity is negative.
    Video { standard: VideoStandard, polarity: Polarity, level: f64, point: VideoPoint },
    /// Something happens on the bus that is being read. A [`Detector`] never finds it, because it
    /// takes more than one waveform.
    Bus { wanted: Wanted },
}

/// Detects a crossing of `level`, ignoring movement smaller than the hysteresis.
#[derive(Clone, Copy, Debug, PartialEq)]
struct Comparator {
    level: f64,
    hysteresis: f64,
    armed_rise: bool,
    armed_fall: bool,
}

impl Comparator {
    fn new(level: f64, hysteresis: f64) -> Self {
        Self { level, hysteresis: hysteresis.max(0.0), armed_rise: false, armed_fall: false }
    }

    fn arm(&mut self, v: f64) {
        if v < self.level && v <= self.level - self.hysteresis {
            self.armed_rise = true;
        }
        if v > self.level && v >= self.level + self.hysteresis {
            self.armed_fall = true;
        }
    }

    /// Returns the time and direction (`true` is rising) of a crossing.
    /// A straight piece can cross a level only once.
    fn feed(&mut self, s: Segment) -> Option<(f64, bool)> {
        self.arm(s.v0);
        let mut crossing = None;
        if self.armed_rise && s.v0 < self.level && s.v1 >= self.level {
            self.armed_rise = false;
            crossing = Some((s.crossing(self.level), true));
        } else if self.armed_fall && s.v0 > self.level && s.v1 <= self.level {
            self.armed_fall = false;
            crossing = Some((s.crossing(self.level), false));
        }
        self.arm(s.v1);
        crossing
    }
}

/// Finds trigger events in a waveform fed to it in order.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Detector {
    kind: TriggerKind,
    first: Comparator,
    second: Comparator,
    /// When the pulse or transition being timed began.
    since: Option<f64>,
    video: Option<VideoSync>,
}

impl Detector {
    pub fn new(kind: TriggerKind, hysteresis: f64) -> Self {
        let (a, b) = match kind {
            TriggerKind::Edge { level, .. }
            | TriggerKind::Pulse { level, .. }
            | TriggerKind::Timeout { level, .. }
            | TriggerKind::Held { level, .. }
            | TriggerKind::Video { level, .. }
            | TriggerKind::Interval { level, .. } => (level, level),
            TriggerKind::Transition { low, high, .. }
            | TriggerKind::Runt { low, high, .. }
            | TriggerKind::Window { low, high } => (low.min(high), low.max(high)),
            TriggerKind::Bus { .. } => (0.0, 0.0),
        };
        Self {
            kind,
            first: Comparator::new(a, hysteresis),
            second: Comparator::new(b, hysteresis),
            since: None,
            video: match kind {
                TriggerKind::Video { standard, point, .. } => Some(VideoSync::new(standard, point)),
                _ => None,
            },
        }
    }

    pub fn feed(&mut self, s: Segment, mut event: impl FnMut(f64)) {
        match self.kind {
            TriggerKind::Bus { .. } => {}
            TriggerKind::Video { polarity, .. } => {
                let crossing = self.first.feed(s);
                let Some(video) = &mut self.video else { return };
                let enters = |rising| rising == (polarity == Polarity::Negative);
                match crossing {
                    Some((t, rising)) if enters(rising) => {
                        video.enter(t, &mut event);
                        video.stay(s.t1, false, &mut event);
                    }
                    Some((t, _)) => video.stay(t, true, &mut event),
                    None => video.stay(s.t1, false, &mut event),
                }
            }
            TriggerKind::Edge { slope, .. } => {
                if let Some((t, rising)) = self.first.feed(s)
                    && (slope == Slope::Either || (slope == Slope::Rising) == rising)
                {
                    event(t);
                }
            }
            TriggerKind::Pulse { polarity, width, .. } => {
                if let Some((t, rising)) = self.first.feed(s) {
                    if rising == (polarity == Polarity::Positive) {
                        self.since = Some(t);
                    } else if let Some(start) = self.since.take()
                        && width.accepts(t - start)
                    {
                        event(t);
                    }
                }
            }
            TriggerKind::Transition { slope, time, .. } => {
                let (low, high) = (self.first.feed(s), self.second.feed(s));
                let rising = s.v1 >= s.v0;
                let (leave, arrive) = if rising { (low, high) } else { (high, low) };
                if let Some((t, _)) = leave {
                    self.since = Some(t);
                }
                if let Some((t, _)) = arrive
                    && let Some(start) = self.since.take()
                {
                    let wanted = slope == Slope::Either || (slope == Slope::Rising) == rising;
                    if wanted && time.accepts(t - start) {
                        event(t);
                    }
                }
                // Turning back past the level it left from abandons the transition.
                if leave.is_none() && arrive.is_none() && self.since.is_some() {
                    let outside = s.v1 < self.first.level || s.v1 > self.second.level;
                    if outside {
                        self.since = None;
                    }
                }
            }
            TriggerKind::Runt { polarity, .. } => {
                let (low, high) = (self.first.feed(s), self.second.feed(s));
                let positive = polarity == Polarity::Positive;
                let (near, far) = if positive { (low, high) } else { (high, low) };
                if let Some((t, rising)) = near {
                    if rising == positive {
                        self.since = Some(t);
                    } else if self.since.take().is_some() {
                        event(t);
                    }
                }
                if far.is_some() {
                    self.since = None;
                }
            }
            TriggerKind::Window { .. } => {
                let (low, high) = (self.first.feed(s), self.second.feed(s));
                // A straight piece can leave the band only once.
                match (low, high) {
                    (_, Some((t, true))) | (Some((t, false)), _) => event(t),
                    _ => {}
                }
            }
            TriggerKind::Interval { slope, time, .. } => {
                if let Some((t, rising)) = self.first.feed(s)
                    && (slope == Slope::Either || (slope == Slope::Rising) == rising)
                {
                    if self.since.is_some_and(|start| time.accepts(t - start)) {
                        event(t);
                    }
                    self.since = Some(t);
                }
            }
            TriggerKind::Held { time, .. } => {
                if let Some((t, true)) = self.first.feed(s) {
                    self.since = Some(t);
                }
                // It may not get high enough for the comparator to see it fall again.
                let floor = self.first.level - self.first.hysteresis;
                let falls = s.v1 < floor;
                let until = if falls && s.v0 > floor { s.crossing(floor) } else { s.t1 };
                let due = self.since.map(|start| start + time).filter(|due| *due <= until);
                due.into_iter().for_each(&mut event);
                if falls || due.is_some() {
                    self.since = None;
                }
            }
            TriggerKind::Timeout { time, .. } => {
                let start = *self.since.get_or_insert(s.t0);
                let crossing = self.first.feed(s).map(|(t, _)| t);
                let quiet_until = crossing.unwrap_or(s.t1);
                let due = start + time;
                // An infinite start marks a timeout that has already been reported.
                if start.is_finite() && due <= quiet_until {
                    event(due);
                    self.since = Some(f64::INFINITY);
                }
                if let Some(t) = crossing {
                    self.since = Some(t);
                    if t + time <= s.t1 {
                        event(t + time);
                        self.since = Some(f64::INFINITY);
                    }
                }
            }
        }
    }
}
