//! The controls of time.

use crate::bench::{Bench, LIVE_STEP, Running};
use bench_engine::EngineError;
use serde::Deserialize;
use std::time::{Duration, Instant};

pub const SLOWEST: f64 = 1e-9;
/// Time between two looks at the clock while playing.
const REST: Duration = Duration::from_millis(2);
/// Longest time to compute before answering requests.
const SLICE: Duration = Duration::from_millis(4);
/// Longest time to look for an event.
const SEARCH: Duration = Duration::from_secs(1);
/// Solver steps between two readings for the averages. They vary, so that a steady tone is not
/// always caught at the same few points of its period.
const STRIDES: [u64; 4] = [5, 8, 11, 7];
const DISPLAY_RATE: f64 = 60.0;
const FINEST_STEP: f64 = 1e-12;

#[derive(Clone, Copy, Debug, PartialEq, Eq, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum Direction {
    Forward,
    Backward,
}

#[derive(Clone, Copy, Debug, PartialEq, Deserialize)]
#[serde(tag = "kind", rename_all = "camelCase")]
pub enum StepUnit {
    Solver,
    Duration {
        seconds: f64,
    },
    /// To the next moment that is a whole number of spacings from the start of time, as the marks
    /// of a ruler are.
    Mark {
        spacing: f64,
    },
    /// A waveform corner, a switching part or a failure.
    Event,
}

pub(crate) struct Transport {
    pub playing: bool,
    pub backward: bool,
    /// Simulated seconds per real second.
    pub speed: f64,
    /// The speed that the computer manages.
    pub achieved: f64,
    /// Where time should be by now, without a speaker to set the pace.
    goal: f64,
    ticked: Option<Instant>,
    measured: Measured,
    stride: usize,
}

struct Measured {
    since: Option<Instant>,
    simulated: f64,
}

impl Default for Transport {
    fn default() -> Self {
        Self {
            playing: false,
            backward: false,
            speed: 1.0,
            achieved: 0.0,
            goal: 0.0,
            ticked: None,
            measured: Measured { since: None, simulated: 0.0 },
            stride: 0,
        }
    }
}

impl Transport {
    /// Goes on from `time`.
    pub fn jumped(&mut self, time: f64) {
        self.goal = time;
    }

    fn stride(&mut self) -> u64 {
        self.stride = (self.stride + 1) % STRIDES.len();
        STRIDES[self.stride]
    }

    fn measure(&mut self, now: Instant, simulated: f64) {
        self.measured.simulated += simulated;
        let since = *self.measured.since.get_or_insert(now);
        let passed = now.duration_since(since).as_secs_f64();
        if passed >= 0.25 {
            self.achieved = self.measured.simulated / passed;
            self.measured = Measured { since: Some(now), simulated: 0.0 };
        }
    }
}

impl Bench {
    pub fn play(&mut self, direction: Direction, speed: f64) {
        let Some(running) = &self.running else { return };
        let now = running.sim.time();
        let backward = direction == Direction::Backward;
        let speed = if speed.is_finite() { speed.clamp(SLOWEST, 1.0) } else { 1.0 };
        let turned = backward != self.transport.backward || !self.transport.playing;
        if turned {
            self.sound.jump_to(now);
        }
        if turned && let Some(running) = &mut self.running {
            running.averages.clear();
        }
        let ticked = if self.transport.playing { self.transport.ticked } else { None };
        self.transport = Transport {
            playing: true,
            backward,
            speed,
            achieved: speed,
            goal: now,
            ticked,
            ..Transport::default()
        };
        self.sound.set_transport(true, speed);
        self.clear_problem();
    }

    pub fn pause(&mut self) {
        self.halt();
    }

    pub(crate) fn halt(&mut self) {
        // Standing still, everything shows what it is at this very moment.
        if let Some(running) = &mut self.running {
            running.averages.clear();
        }
        self.transport.playing = false;
        self.transport.achieved = 0.0;
        self.transport.ticked = None;
        self.sound.set_transport(false, self.transport.speed);
        self.sound.stop_listening();
    }

    pub fn seek(&mut self, time: f64) -> Result<(), EngineError> {
        let Some(running) = &mut self.running else { return Ok(()) };
        if time.is_nan() {
            return Ok(());
        }
        running.go_back_to(time)?;
        self.moved();
        Ok(())
    }

    /// Moves once and stops there.
    pub fn step(&mut self, direction: Direction, unit: StepUnit) -> Result<(), EngineError> {
        self.halt();
        let backward = direction == Direction::Backward;
        if !backward {
            self.take_over()?;
        }
        let unit = match unit {
            StepUnit::Mark { spacing } => StepUnit::Duration {
                seconds: self
                    .running
                    .as_ref()
                    .map_or(0.0, |r| to_mark(r.sim.time(), spacing, backward)),
            },
            other => other,
        };
        let result = match (unit, backward) {
            (StepUnit::Solver, false) => self.step_forward(),
            (StepUnit::Solver, true) => self.with_running(|r| {
                r.rewound = true;
                r.sim.step_back().map(drop)
            }),
            (StepUnit::Duration { seconds }, false) => self.step_duration(seconds),
            (StepUnit::Duration { seconds }, true) => {
                self.with_running(|r| r.go_back_to(r.sim.time() - seconds.max(0.0)))
            }
            (StepUnit::Mark { .. }, _) => unreachable!("replaced by a duration above"),
            (StepUnit::Event, false) => self.next_event(),
            (StepUnit::Event, true) => self.with_running(Running::previous_event),
        };
        self.moved();
        result
    }

    fn with_running(
        &mut self,
        f: impl FnOnce(&mut Running) -> Result<(), EngineError>,
    ) -> Result<(), EngineError> {
        self.running.as_mut().map_or(Ok(()), f)
    }

    fn moved(&mut self) {
        let Some(running) = &mut self.running else { return };
        running.averages.clear();
        let now = running.sim.time();
        self.transport.jumped(now);
        self.sound.jump_to(now);
        self.clear_problem();
    }

    fn step_forward(&mut self) -> Result<(), EngineError> {
        let Some(running) = &mut self.running else { return Ok(()) };
        let until = running.sim.time() + 2.0 * LIVE_STEP;
        self.sound.feed(&mut running.sim, until, 0.0);
        running.sim.step_forward().map(drop)
    }

    fn step_duration(&mut self, seconds: f64) -> Result<(), EngineError> {
        let Some(running) = &mut self.running else { return Ok(()) };
        running.match_step(seconds)?;
        let end = running.sim.time() + seconds.max(0.0);
        while running.sim.time() < end {
            let until = end.min(running.sim.time() + 0.01);
            self.sound.feed(&mut running.sim, until + LIVE_STEP, 0.0);
            running.sim.advance_until(until, u64::MAX)?;
        }
        Ok(())
    }

    fn next_event(&mut self) -> Result<(), EngineError> {
        const PIECE: f64 = 1e-3;
        let Some(running) = &mut self.running else { return Ok(()) };
        let started = Instant::now();
        while started.elapsed() < SEARCH {
            let until = running.sim.time() + PIECE;
            self.sound.feed(&mut running.sim, until + LIVE_STEP, 0.0);
            if running.sim.step_to_event(PIECE)?.events.any() {
                break;
            }
        }
        Ok(())
    }

    /// Lets time pass as the clock demands. Returns how long to rest, or `None` while time stands
    /// still.
    pub fn tick(&mut self, now: Instant) -> Option<Duration> {
        if !self.transport.playing {
            return None;
        }
        let passed = self
            .transport
            .ticked
            .replace(now)
            .map_or(0.0, |t| now.saturating_duration_since(t).as_secs_f64());
        match self.advance(now, passed) {
            Ok(behind) => Some(if behind { Duration::ZERO } else { REST }),
            Err(error) => {
                self.fail(error);
                None
            }
        }
    }

    /// Returns whether there is more to compute already.
    fn advance(&mut self, now: Instant, passed: f64) -> Result<bool, EngineError> {
        if !self.transport.backward {
            self.take_over()?;
        }
        let Some(running) = &mut self.running else {
            self.transport.playing = false;
            return Ok(false);
        };
        let transport = &mut self.transport;
        let (speed, backward) = (transport.speed, transport.backward);
        if !backward {
            running.match_step(speed / DISPLAY_RATE)?;
        }
        let start = running.sim.time();
        let paced_by_speaker = self.sound.goal(speed, backward, start);
        let goal = paced_by_speaker.unwrap_or_else(|| {
            let distance = passed * speed;
            // A step can overshoot the goal, so it is kept apart from the simulated time.
            if backward { transport.goal.min(start) - distance } else { transport.goal + distance }
        });
        let history_start = running.sim.history().0;
        let deadline = now + SLICE;
        let mut behind = false;

        let distance = |time: f64| if backward { time - goal } else { goal - time };
        while distance(running.sim.time()) > 0.0 {
            let from = running.sim.time();
            let stride = transport.stride();
            let reach = stride as f64 * running.sim.max_step();
            if backward {
                // Going back in few, larger pieces is much cheaper than step by step.
                let piece = reach.max((start - goal) / 48.0);
                running.go_back_to((from - piece).max(goal))?;
            } else {
                self.sound.feed(&mut running.sim, goal.min(from + reach) + LIVE_STEP, speed);
                running.sim.advance_until(goal, stride)?;
            }
            let moved = (running.sim.time() - from).abs();
            running.averages.add(&mut running.view, &running.sim, moved, speed);
            if backward && running.sim.time() <= history_start {
                break;
            }
            if Instant::now() >= deadline {
                behind = distance(running.sim.time()) > 0.0;
                break;
            }
        }

        let end = running.sim.time();
        let spent = now.elapsed().as_secs_f64();
        let moved = (end - start).abs();
        if !backward && moved > 0.0 && spent > 0.0 {
            let cost = spent / moved;
            let known = &mut self.probes.cost;
            *known = if *known == 0.0 { cost } else { *known + 0.1 * (cost - *known) };
        }
        // Time that could not be computed is late, not lost, but it is not caught up in a rush.
        transport.goal = if behind { end } else { goal };
        transport.measure(now, moved);
        if paced_by_speaker.is_some() {
            self.sound.play(&running.sim, backward);
        }
        if backward && end <= history_start {
            self.halt();
            return Ok(false);
        }
        Ok(behind)
    }
}

/// How far it is from `time` to the next mark. A time that is on a mark, give or take rounding,
/// goes on to the one after it.
fn to_mark(time: f64, spacing: f64, backward: bool) -> f64 {
    if !(spacing > 0.0 && spacing.is_finite()) {
        return 0.0;
    }
    const ROUNDING: f64 = 1e-3;
    let marks = time / spacing;
    let next =
        if backward { (marks - ROUNDING).ceil() - 1.0 } else { (marks + ROUNDING).floor() + 1.0 };
    (next * spacing - time).abs()
}

impl Running {
    fn go_back_to(&mut self, time: f64) -> Result<(), EngineError> {
        self.rewound |= time < self.sim.time();
        self.sim.seek(time)
    }

    /// Makes solver steps short enough to see something when time runs slowly. Inside history the
    /// steps are already made.
    fn match_step(&mut self, span: f64) -> Result<(), EngineError> {
        let halvings = (LIVE_STEP / span.max(FINEST_STEP)).log2().ceil().clamp(0.0, 22.0);
        let wanted = LIVE_STEP * 0.5f64.powi(halvings as i32);
        let current = self.sim.max_step();
        let near_head = self.sim.time() > self.sim.history().1 - current;
        if near_head && (wanted / current - 1.0).abs() > 1e-6 {
            self.sim.set_max_step(wanted)?;
        }
        Ok(())
    }

    /// Goes to the newest event before now, or to the start of history.
    fn previous_event(&mut self) -> Result<(), EngineError> {
        let now = self.sim.time();
        let begin = self.sim.history().0;
        let started = Instant::now();
        let mut end = now;
        let mut span = 1e-3;
        while end > begin && started.elapsed() < SEARCH {
            let from = (end - span).max(begin);
            self.go_back_to(from)?;
            let mut found = None;
            while self.sim.time() < end {
                let events = self.sim.step_to_event(end - self.sim.time())?.events;
                if events.any() && self.sim.time() < end {
                    found = Some(self.sim.time());
                }
            }
            if let Some(time) = found {
                return self.go_back_to(time);
            }
            end = from;
            span *= 2.0;
        }
        self.go_back_to(end)
    }
}
